import asyncio
from dataclasses import dataclass
import os
from pathlib import Path
import random
import chess
import chess.engine


def resolve_stockfish_path() -> Path:
    env_path = os.getenv("STOCKFISH_PATH", "").strip()
    if env_path:
        return Path(env_path)

    # По умолчанию ищем в папке bin/ рядом с проектом
    project_root = Path(__file__).resolve().parents[2]
    win_bin = project_root / "bin" / "stockfish.exe"
    linux_bin = project_root / "bin" / "stockfish"

    if os.name == "nt" and win_bin.exists():
        return win_bin
    if linux_bin.exists():
        return linux_bin
    return win_bin


@dataclass(frozen=True)
class EngineEvaluation:
    score_cp: int | None
    mate_in: int | None
    best_move_uci: str | None
    best_move_san: str | None


@dataclass(frozen=True)
class BotMoveResult:
    move_uci: str | None
    was_blunder: bool = False
    blunder_note: str | None = None


def _score_from_bot_perspective(ev: EngineEvaluation, bot_turn: chess.Color) -> float | None:
    """
    Возвращает оценку в пешках со стороны бота:
    положительное значение = хорошо боту, отрицательное = плохо боту.
    """
    if ev.mate_in is not None:
        # mate_in > 0 — мат за белых, < 0 — мат за чёрных
        white_mate_val = 100.0 if ev.mate_in > 0 else -100.0
        return white_mate_val if bot_turn == chess.WHITE else -white_mate_val

    if ev.score_cp is not None:
        pawns = ev.score_cp / 100.0
        return pawns if bot_turn == chess.WHITE else -pawns

    return None


def _pick_feeder_move(
    board: chess.Board,
    legal_moves: list[chess.Move],
    best_move_uci: str | None,
) -> chess.Move:
    """
    Для «совсем новичка»: подбирает не лучший ход и старается поставить фигуру/пешку
    под бой соперника, чтобы игрок мог заметить и забрать материал.
    """
    non_best = [m for m in legal_moves if m.uci() != best_move_uci] or legal_moves
    hanging_moves: list[chess.Move] = []

    for move in non_best:
        board.push(move)
        # После хода board.turn — это уже сторона соперника
        is_attacked = board.is_attacked_by(board.turn, move.to_square)
        board.pop()
        if is_attacked:
            hanging_moves.append(move)

    if hanging_moves and random.random() < 0.7:
        return random.choice(hanging_moves)
    return random.choice(non_best)


class StockfishService:
    """Обёртка над UCI-движком Stockfish с безопасными вызовами для Windows/FastAPI."""

    def __init__(self, engine_path: Path, depth: int = 12) -> None:
        self.engine_path = engine_path
        self.depth = depth
        self._engine: chess.engine.SimpleEngine | None = None
        self._lock = asyncio.Lock()

    async def start(self) -> None:
        if not self.engine_path.exists():
            raise FileNotFoundError(f"Бинарник Stockfish не найден: {self.engine_path}")
        async with self._lock:
            if self._engine is None:
                self._engine = await asyncio.to_thread(
                    chess.engine.SimpleEngine.popen_uci,
                    str(self.engine_path),
                )

    async def stop(self) -> None:
        async with self._lock:
            if self._engine is not None:
                engine = self._engine
                self._engine = None
                await asyncio.to_thread(engine.quit)

    def _evaluate_sync(self, fen: str, depth: int) -> EngineEvaluation:
        if self._engine is None:
            raise RuntimeError("Движок Stockfish не запущен. Вызови start().")

        board = chess.Board(fen)
        if board.is_game_over():
            return EngineEvaluation(
                score_cp=0,
                mate_in=None,
                best_move_uci=None,
                best_move_san=None,
            )

        info = self._engine.analyse(board, limit=chess.engine.Limit(depth=depth))
        pov_score = info.get("score")
        pv = info.get("pv") or []

        best_move_uci = pv[0].uci() if pv else None
        best_move_san = board.san(pv[0]) if pv else None

        score_cp: int | None = None
        mate_in: int | None = None

        if pov_score is not None:
            white_score = pov_score.white()
            if white_score.is_mate():
                mate_in = white_score.mate()
            else:
                score_cp = white_score.score()

        return EngineEvaluation(
            score_cp=score_cp,
            mate_in=mate_in,
            best_move_uci=best_move_uci,
            best_move_san=best_move_san,
        )

    async def evaluate_fen(self, fen: str, depth: int | None = None) -> EngineEvaluation:
        async with self._lock:
            return await asyncio.to_thread(self._evaluate_sync, fen, depth or self.depth)

    def _choose_move_sync(self, fen: str, skill_level: int, movetime_sec: float) -> str | None:
        if self._engine is None:
            raise RuntimeError("Движок Stockfish не запущен. Вызови start().")

        board = chess.Board(fen)
        if board.is_game_over():
            return None

        clamped_skill = max(0, min(20, skill_level))
        self._engine.configure({"Skill Level": clamped_skill})

        result = self._engine.play(board, chess.engine.Limit(time=movetime_sec))
        return result.move.uci() if result.move else None

    async def choose_move(
        self,
        fen: str,
        skill_level: int = 5,
        movetime_sec: float = 0.25,
    ) -> str | None:
        async with self._lock:
            return await asyncio.to_thread(
                self._choose_move_sync,
                fen,
                skill_level,
                movetime_sec,
            )

    def _choose_learning_move_sync(
        self,
        fen: str,
        skill_level: int,
        movetime_sec: float,
    ) -> BotMoveResult:
        if self._engine is None:
            raise RuntimeError("Движок Stockfish не запущен. Вызови start().")

        board = chess.Board(fen)
        if board.is_game_over():
            return BotMoveResult(move_uci=None)

        legal_moves = list(board.legal_moves)
        if not legal_moves:
            return BotMoveResult(move_uci=None)

        bot_turn = board.turn

        if skill_level <= 0:
            blunder_chance = 0.72
            blunder_threshold = 1.0
        elif skill_level <= 2:
            blunder_chance = 0.22
            blunder_threshold = 1.6
        else:
            move_uci = self._choose_move_sync(fen, skill_level, movetime_sec)
            return BotMoveResult(move_uci=move_uci)

        eval_before = self._evaluate_sync(fen, depth=min(self.depth, 8))
        score_before = _score_from_bot_perspective(eval_before, bot_turn)

        if len(legal_moves) > 1 and random.random() < blunder_chance:
            if skill_level <= 0:
                chosen_move = _pick_feeder_move(board, legal_moves, eval_before.best_move_uci)
            else:
                candidates = [m for m in legal_moves if m.uci() != eval_before.best_move_uci] or legal_moves
                chosen_move = random.choice(candidates)
            chosen_uci = chosen_move.uci()
        else:
            chosen_uci = self._choose_move_sync(fen, skill_level, movetime_sec)
            if not chosen_uci:
                return BotMoveResult(move_uci=None)
            chosen_move = chess.Move.from_uci(chosen_uci)

        board.push(chosen_move)
        eval_after = self._evaluate_sync(board.fen(), depth=min(self.depth, 8))
        score_after = _score_from_bot_perspective(eval_after, bot_turn)

        was_blunder = False
        blunder_note: str | None = None

        if score_before is not None and score_after is not None:
            drop = score_before - score_after
            if drop >= blunder_threshold:
                was_blunder = True
                if skill_level <= 0:
                    blunder_note = "Упс, я зевнул и подставился — присмотрись, какую фигуру или пешку можно забрать!"
                else:
                    blunder_note = "Упс, я зевнул неточность — посмотри, есть ли выгодный ход!"

        return BotMoveResult(
            move_uci=chosen_uci,
            was_blunder=was_blunder,
            blunder_note=blunder_note,
        )

    async def choose_learning_move(
        self,
        fen: str,
        skill_level: int = 2,
        movetime_sec: float = 0.25,
    ) -> BotMoveResult:
        async with self._lock:
            return await asyncio.to_thread(
                self._choose_learning_move_sync,
                fen,
                skill_level,
                movetime_sec,
            )
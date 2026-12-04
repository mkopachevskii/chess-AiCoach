import asyncio
from dataclasses import dataclass
from pathlib import Path
import chess
import chess.engine
import os
from pathlib import Path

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
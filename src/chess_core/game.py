from dataclasses import dataclass
from enum import Enum
import chess


class GameStatus(str, Enum):
    IN_PROGRESS = "in_progress"
    CHECKMATE = "checkmate"
    STALEMATE = "stalemate"
    INSUFFICIENT_MATERIAL = "insufficient_material"
    DRAW = "draw"


@dataclass(frozen=True)
class MoveResult:
    ok: bool
    message: str
    san: str | None = None
    uci: str | None = None


class ChessGame:
    """Инкапсулирует состояние шахматной партии и проверку правил."""

    def __init__(self, fen: str | None = None) -> None:
        self.board = chess.Board(fen) if fen else chess.Board()
        self.san_history: list[str] = []
        self.last_move_uci: str | None = (
            self.board.peek().uci() if self.board.move_stack else None
        )

    @property
    def turn_name(self) -> str:
        return "Белые" if self.board.turn == chess.WHITE else "Чёрные"

    @property
    def turn_code(self) -> str:
        return "w" if self.board.turn == chess.WHITE else "b"

    @property
    def fen(self) -> str:
        return self.board.fen()

    def legal_moves_uci(self) -> list[str]:
        return [move.uci() for move in self.board.legal_moves]

    def status(self) -> GameStatus:
        if self.board.is_checkmate():
            return GameStatus.CHECKMATE
        if self.board.is_stalemate():
            return GameStatus.STALEMATE
        if self.board.is_insufficient_material():
            return GameStatus.INSUFFICIENT_MATERIAL
        if (
            self.board.can_claim_draw()
            or self.board.is_seventyfive_moves()
            or self.board.is_fivefold_repetition()
        ):
            return GameStatus.DRAW
        return GameStatus.IN_PROGRESS

    def is_game_over(self) -> bool:
        return self.status() != GameStatus.IN_PROGRESS

    def make_move(self, raw_move: str) -> MoveResult:
        move_str = raw_move.strip()
        if not move_str:
            return MoveResult(ok=False, message="Пустой ввод.")

        move = self._parse_move(move_str)
        if move is None or move not in self.board.legal_moves:
            return MoveResult(ok=False, message=f"Нелегальный ход: '{move_str}'.")

        san = self.board.san(move)
        uci = move.uci()
        self.board.push(move)
        self.san_history.append(san)
        self.last_move_uci = uci
        return MoveResult(ok=True, message=f"Сделан ход: {san}", san=san, uci=uci)

    def undo_move(self) -> bool:
        if not self.board.move_stack:
            return False
        self.board.pop()
        if self.san_history:
            self.san_history.pop()
        self.last_move_uci = (
            self.board.peek().uci() if self.board.move_stack else None
        )
        return True

    def reset(self) -> None:
        self.board.reset()
        self.san_history.clear()
        self.last_move_uci = None

    def _parse_move(self, move_str: str) -> chess.Move | None:
        try:
            move = chess.Move.from_uci(move_str.lower())
            if move in self.board.legal_moves:
                return move
        except ValueError:
            pass

        try:
            return self.board.parse_san(move_str)
        except ValueError:
            return None
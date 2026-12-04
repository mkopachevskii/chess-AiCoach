import asyncio
from contextlib import asynccontextmanager
from dataclasses import dataclass, field
import os
from pathlib import Path
import time
import uuid

from fastapi import FastAPI, Header, HTTPException, Query
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from chess_core.coach import ChessCoach
from chess_core.engine import StockfishService
from chess_core.game import ChessGame

BASE_DIR = Path(__file__).resolve().parents[2]
STATIC_DIR = BASE_DIR / "static"

ENGINE_TIMEOUT_SEC = 8.0
COACH_TIMEOUT_SEC = 15.0


def resolve_engine_path() -> Path:
    env_path = os.getenv("STOCKFISH_PATH", "").strip()
    if env_path:
        return Path(env_path)

    candidates = [
        BASE_DIR / "bin" / "stockfish",
        BASE_DIR / "bin" / "stockfish" / "stockfish",
        BASE_DIR / "bin" / "stockfish" / "stockfish-windows-x86-64-universal.exe",
        Path("/opt/chess_ai_trainer/bin/stockfish"),
        Path("/usr/games/stockfish"),
        Path("/usr/bin/stockfish"),
    ]
    for candidate in candidates:
        if candidate.is_file():
            return candidate
    return candidates[0]


ENGINE_PATH = resolve_engine_path()

engine_service = StockfishService(engine_path=ENGINE_PATH, depth=12)
coach = ChessCoach()


@dataclass
class GameSession:
    game: ChessGame = field(default_factory=ChessGame)
    was_blunder: bool = False
    blunder_note: str | None = None
    updated_at: float = field(default_factory=time.monotonic)


SESSION_TTL_SEC = 60 * 60 * 12  # 12 часов неактивности
MAX_SESSIONS = 100
_sessions: dict[str, GameSession] = {}


def _cleanup_sessions() -> None:
    now = time.monotonic()
    expired = [sid for sid, s in _sessions.items() if now - s.updated_at > SESSION_TTL_SEC]
    for sid in expired:
        _sessions.pop(sid, None)

    if len(_sessions) > MAX_SESSIONS:
        oldest = sorted(_sessions.items(), key=lambda item: item[1].updated_at)
        for sid, _ in oldest[: len(_sessions) - MAX_SESSIONS]:
            _sessions.pop(sid, None)


def get_session(x_session_id: str | None) -> GameSession:
    _cleanup_sessions()
    sid = (x_session_id or "default").strip() or "default"
    if len(sid) > 64:
        sid = uuid.uuid4().hex
    session = _sessions.get(sid)
    if session is None:
        session = GameSession()
        _sessions[sid] = session
    session.updated_at = time.monotonic()
    return session


@asynccontextmanager
async def lifespan(app: FastAPI):
    if ENGINE_PATH.exists():
        await engine_service.start()
    try:
        yield
    finally:
        await engine_service.stop()


app = FastAPI(title="Chess AI Trainer API", version="0.4.0", lifespan=lifespan)
app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")


class MoveRequest(BaseModel):
    move: str


class BotMoveRequest(BaseModel):
    skill_level: int = 2
    movetime_sec: float = 0.25


class GameStateResponse(BaseModel):
    fen: str
    turn: str
    turn_name: str
    status: str
    is_check: bool
    is_game_over: bool
    legal_moves: list[str]
    history: list[str]
    last_message: str = ""
    last_move_uci: str | None = None
    was_blunder: bool = False
    blunder_note: str | None = None


class EvaluationResponse(BaseModel):
    score_cp: int | None
    score_pawns: float | None
    mate_in: int | None
    best_move_uci: str | None
    best_move_san: str | None


class CoachResponse(BaseModel):
    explanation: str
    model: str
    used_fallback: bool


def build_state(session: GameSession, message: str = "") -> GameStateResponse:
    game = session.game
    return GameStateResponse(
        fen=game.fen,
        turn=game.turn_code,
        turn_name=game.turn_name,
        status=game.status().value,
        is_check=game.board.is_check(),
        is_game_over=game.is_game_over(),
        legal_moves=game.legal_moves_uci(),
        history=game.san_history,
        last_message=message,
        last_move_uci=game.last_move_uci,
        was_blunder=session.was_blunder,
        blunder_note=session.blunder_note,
    )


@app.get("/")
async def index() -> FileResponse:
    return FileResponse(STATIC_DIR / "index.html")


@app.get("/api/game", response_model=GameStateResponse)
async def get_game_state(
    x_session_id: str | None = Header(default=None, alias="X-Session-Id"),
) -> GameStateResponse:
    session = get_session(x_session_id)
    return build_state(session)


@app.post("/api/game/move", response_model=GameStateResponse)
async def make_move(
    payload: MoveRequest,
    x_session_id: str | None = Header(default=None, alias="X-Session-Id"),
) -> GameStateResponse:
    session = get_session(x_session_id)
    result = session.game.make_move(payload.move)
    if not result.ok:
        raise HTTPException(status_code=400, detail=result.message)
    session.was_blunder = False
    session.blunder_note = None
    return build_state(session, result.message)


@app.post("/api/game/undo", response_model=GameStateResponse)
async def undo_move(
    steps: int = Query(default=1, ge=1, le=2),
    x_session_id: str | None = Header(default=None, alias="X-Session-Id"),
) -> GameStateResponse:
    session = get_session(x_session_id)
    undone = 0
    for _ in range(steps):
        if not session.game.undo_move():
            break
        undone += 1

    if undone == 0:
        raise HTTPException(status_code=400, detail="История ходов пуста")

    session.was_blunder = False
    session.blunder_note = None
    msg = "Отменены ваш ход и ответ бота" if undone == 2 else "Последний ход отменён"
    return build_state(session, msg)


@app.post("/api/game/reset", response_model=GameStateResponse)
async def reset_game(
    x_session_id: str | None = Header(default=None, alias="X-Session-Id"),
) -> GameStateResponse:
    session = get_session(x_session_id)
    session.game.reset()
    session.was_blunder = False
    session.blunder_note = None
    return build_state(session, "Начата новая партия")


@app.get("/api/game/evaluate", response_model=EvaluationResponse)
async def evaluate_game(
    x_session_id: str | None = Header(default=None, alias="X-Session-Id"),
) -> EvaluationResponse:
    session = get_session(x_session_id)
    try:
        ev = await asyncio.wait_for(
            engine_service.evaluate_fen(session.game.fen),
            timeout=ENGINE_TIMEOUT_SEC,
        )
    except TimeoutError:
        raise HTTPException(status_code=504, detail="Stockfish слишком долго оценивает позицию")

    score_pawns = round(ev.score_cp / 100.0, 2) if ev.score_cp is not None else None
    return EvaluationResponse(
        score_cp=ev.score_cp,
        score_pawns=score_pawns,
        mate_in=ev.mate_in,
        best_move_uci=ev.best_move_uci,
        best_move_san=ev.best_move_san,
    )


@app.post("/api/game/bot-move", response_model=GameStateResponse)
async def make_bot_move(
    payload: BotMoveRequest,
    x_session_id: str | None = Header(default=None, alias="X-Session-Id"),
) -> GameStateResponse:
    session = get_session(x_session_id)
    if session.game.is_game_over():
        raise HTTPException(status_code=400, detail="Партия уже завершена")

    try:
        bot_result = await asyncio.wait_for(
            engine_service.choose_learning_move(
                fen=session.game.fen,
                skill_level=payload.skill_level,
                movetime_sec=min(max(payload.movetime_sec, 0.05), 2.0),
            ),
            timeout=ENGINE_TIMEOUT_SEC,
        )
    except TimeoutError:
        raise HTTPException(status_code=504, detail="Stockfish слишком долго выбирает ход")

    if not bot_result.move_uci:
        raise HTTPException(status_code=400, detail="Движок не смог выбрать ход")

    result = session.game.make_move(bot_result.move_uci)
    if not result.ok:
        raise HTTPException(status_code=400, detail=result.message)

    session.was_blunder = bool(bot_result.was_blunder)
    session.blunder_note = bot_result.blunder_note
    return build_state(session, f"Бот сыграл: {result.san}")


@app.post("/api/game/coach-explain", response_model=CoachResponse)
async def explain_current_position(
    x_session_id: str | None = Header(default=None, alias="X-Session-Id"),
) -> CoachResponse:
    session = get_session(x_session_id)
    try:
        ev = await asyncio.wait_for(
            engine_service.evaluate_fen(session.game.fen),
            timeout=ENGINE_TIMEOUT_SEC,
        )
    except TimeoutError:
        raise HTTPException(status_code=504, detail="Stockfish слишком долго оценивает позицию")

    score_pawns = round(ev.score_cp / 100.0, 2) if ev.score_cp is not None else None

    try:
        result = await asyncio.wait_for(
            coach.explain_position(
                fen=session.game.fen,
                turn_name=session.game.turn_name,
                history=session.game.san_history,
                score_pawns=score_pawns,
                mate_in=ev.mate_in,
                best_move_san=ev.best_move_san,
            ),
            timeout=COACH_TIMEOUT_SEC,
        )
    except TimeoutError:
        raise HTTPException(status_code=504, detail="Тренер слишком долго формирует ответ")

    return CoachResponse(
        explanation=result.explanation,
        model=result.model,
        used_fallback=result.used_fallback,
    )
from contextlib import asynccontextmanager
from pathlib import Path
from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel
from chess_core.coach import ChessCoach

from chess_core.engine import StockfishService
from chess_core.game import ChessGame

BASE_DIR = Path(__file__).resolve().parents[2]
STATIC_DIR = BASE_DIR / "static"
ENGINE_PATH = BASE_DIR / "bin" / "stockfish" / "stockfish-windows-x86-64-universal.exe"

engine_service = StockfishService(engine_path=ENGINE_PATH, depth=12)
coach = ChessCoach()


@asynccontextmanager
async def lifespan(app: FastAPI):
    if ENGINE_PATH.exists():
        await engine_service.start()
    try:
        yield
    finally:
        await engine_service.stop()


app = FastAPI(title="Chess AI Trainer API", version="0.2.0", lifespan=lifespan)
app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")

# Временное хранилище одной активной партии в памяти (позже заменим на сессии/БД)
current_game = ChessGame()


class MoveRequest(BaseModel):
    move: str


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


def build_state(message: str = "") -> GameStateResponse:
    return GameStateResponse(
        fen=current_game.fen,
        turn=current_game.turn_code,
        turn_name=current_game.turn_name,
        status=current_game.status().value,
        is_check=current_game.board.is_check(),
        is_game_over=current_game.is_game_over(),
        legal_moves=current_game.legal_moves_uci(),
        history=current_game.san_history,
        last_message=message,
    )


@app.get("/")
async def index() -> FileResponse:
    return FileResponse(STATIC_DIR / "index.html")


@app.get("/api/game", response_model=GameStateResponse)
async def get_game_state() -> GameStateResponse:
    return build_state()


@app.post("/api/game/move", response_model=GameStateResponse)
async def make_move(payload: MoveRequest) -> GameStateResponse:
    result = current_game.make_move(payload.move)
    if not result.ok:
        raise HTTPException(status_code=400, detail=result.message)
    return build_state(result.message)


@app.post("/api/game/undo", response_model=GameStateResponse)
async def undo_move() -> GameStateResponse:
    if not current_game.undo_move():
        raise HTTPException(status_code=400, detail="История ходов пуста")
    return build_state("Последний ход отменён")


@app.post("/api/game/reset", response_model=GameStateResponse)
async def reset_game() -> GameStateResponse:
    current_game.reset()
    return build_state("Начата новая партия")

class BotMoveRequest(BaseModel):
    skill_level: int = 5
    movetime_sec: float = 0.25


class EvaluationResponse(BaseModel):
    score_cp: int | None
    score_pawns: float | None
    mate_in: int | None
    best_move_uci: str | None
    best_move_san: str | None


@app.get("/api/game/evaluate", response_model=EvaluationResponse)
async def evaluate_game() -> EvaluationResponse:
    ev = await engine_service.evaluate_fen(current_game.fen)
    score_pawns = round(ev.score_cp / 100.0, 2) if ev.score_cp is not None else None
    return EvaluationResponse(
        score_cp=ev.score_cp,
        score_pawns=score_pawns,
        mate_in=ev.mate_in,
        best_move_uci=ev.best_move_uci,
        best_move_san=ev.best_move_san,
    )


@app.post("/api/game/bot-move", response_model=GameStateResponse)
async def make_bot_move(payload: BotMoveRequest) -> GameStateResponse:
    if current_game.is_game_over():
        raise HTTPException(status_code=400, detail="Партия уже завершена")

    bot_uci = await engine_service.choose_move(
        fen=current_game.fen,
        skill_level=payload.skill_level,
        movetime_sec=payload.movetime_sec,
    )
    if not bot_uci:
        raise HTTPException(status_code=400, detail="Движок не смог выбрать ход")

    result = current_game.make_move(bot_uci)
    if not result.ok:
        raise HTTPException(status_code=400, detail=result.message)

    return build_state(f"Бот сыграл: {result.san}")

class CoachResponse(BaseModel):
    explanation: str
    model: str
    used_fallback: bool


@app.post("/api/game/coach-explain", response_model=CoachResponse)
async def explain_current_position() -> CoachResponse:
    ev = await engine_service.evaluate_fen(current_game.fen)
    score_pawns = round(ev.score_cp / 100.0, 2) if ev.score_cp is not None else None

    result = await coach.explain_position(
        fen=current_game.fen,
        turn_name=current_game.turn_name,
        history=current_game.san_history,
        score_pawns=score_pawns,
        mate_in=ev.mate_in,
        best_move_san=ev.best_move_san,
    )
    return CoachResponse(
        explanation=result.explanation,
        model=result.model,
        used_fallback=result.used_fallback,
    )
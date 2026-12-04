import asyncio
from dataclasses import dataclass
import os
from google import genai
from google.genai import types


@dataclass(frozen=True)
class CoachExplanation:
    explanation: str
    model: str
    used_fallback: bool = False


class ChessCoach:
    """ИИ-тренер на базе Gemini API, опирающийся на состояние игры и оценку Stockfish."""

    def __init__(self, model: str | None = None) -> None:
        self.model = model or os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite")
        self._api_key = os.getenv("GEMINI_API_KEY", "").strip()
        self._client: genai.Client | None = genai.Client(api_key=self._api_key) if self._api_key else None
        self._cache: dict[tuple, CoachExplanation] = {}

        if self._api_key:
            self._client = genai.Client(api_key=self._api_key)

    @property
    def is_configured(self) -> bool:
        return self._client is not None

    def _build_fallback(
        self,
        turn_name: str,
        score_pawns: float | None,
        mate_in: int | None,
        best_move_san: str | None,
        reason: str = "",
    ) -> CoachExplanation:
        if mate_in is not None:
            eval_part = (
                f"вынужденный мат белым через {mate_in} ход(а)"
                if mate_in > 0
                else f"вынужденный мат чёрным через {abs(mate_in)} ход(а)"
            )
        elif score_pawns is not None:
            if abs(score_pawns) < 0.3:
                eval_part = f"примерное равенство ({score_pawns:+.2f})"
            elif score_pawns > 0:
                eval_part = f"перевес белых ({score_pawns:+.2f} пешки)"
            else:
                eval_part = f"перевес чёрных ({score_pawns:+.2f} пешки)"
        else:
            eval_part = "оценка недоступна"

        move_part = f" Рекомендуемый ход движка: {best_move_san}." if best_move_san else ""
        prefix = f"[{reason}] " if reason else ""
        text = f"{prefix}Сейчас ходят {turn_name}. Позиция: {eval_part}.{move_part}"
        return CoachExplanation(explanation=text, model=self.model, used_fallback=True)

    def _generate_sync(
        self,
        fen: str,
        turn_name: str,
        history: list[str],
        score_pawns: float | None,
        mate_in: int | None,
        best_move_san: str | None,
    ) -> str:
        assert self._client is not None

        moves_str = " ".join(
            f"{i // 2 + 1}. {history[i]}" + (f" {history[i + 1]}" if i + 1 < len(history) else "")
            for i in range(0, len(history), 2)
        ) or "партия только началась"

        if mate_in is not None:
            eval_text = f"Mat in {mate_in} (positive = White mates, negative = Black mates)"
        elif score_pawns is not None:
            eval_text = f"{score_pawns:+.2f} pawns (positive = White advantage, negative = Black advantage)"
        else:
            eval_text = "unknown"

        prompt = (
            "Ты — дружелюбный шахматный тренер. Объясни текущую позицию и план игры на русском языке "
            "кратко и понятно (3–5 предложений, без воды и громоздких списков).\n\n"
            "Не используй Markdown-разметку вроде звёздочек.\n\n"
            f"FEN: {fen}\n"
            f"Ход стороны: {turn_name}\n"
            f"История ходов (SAN): {moves_str}\n"
            f"Оценка Stockfish: {eval_text}\n"
            f"Лучший ход по Stockfish: {best_move_san or 'нет данных'}\n\n"
            "Объясни: 1) кто сейчас стоит лучше и почему, 2) какая главная идея/угроза в позиции, "
            "3) почему хорош рекомендуемый ход."
        )

        response = self._client.models.generate_content(
            model=self.model,
            contents=prompt,
            config=types.GenerateContentConfig(
                temperature=0.5,
                max_output_tokens=300,
            ),
        )
        return (response.text or "").strip()
    
    async def explain_position(
        self,
        fen: str,
        turn_name: str,
        history: list[str],
        score_pawns: float | None,
        mate_in: int | None,
        best_move_san: str | None,
    ) -> CoachExplanation:
        if not self.is_configured:
            return self._build_fallback(
                turn_name=turn_name,
                score_pawns=score_pawns,
                mate_in=mate_in,
                best_move_san=best_move_san,
                reason="GEMINI_API_KEY не задан",
            )

        cache_key = (fen, turn_name, score_pawns, mate_in, best_move_san)
        if cache_key in self._cache:
            return self._cache[cache_key]

        try:
            text = await asyncio.to_thread(
                self._generate_sync,
                fen,
                turn_name,
                history,
                score_pawns,
                mate_in,
                best_move_san,
            )
            if not text:
                return self._build_fallback(
                    turn_name=turn_name,
                    score_pawns=score_pawns,
                    mate_in=mate_in,
                    best_move_san=best_move_san,
                    reason="Пустой ответ от Gemini",
                )

            result = CoachExplanation(explanation=text, model=self.model, used_fallback=False)
            self._cache[cache_key] = result
            return result
        except Exception as exc:
            return self._build_fallback(
                turn_name=turn_name,
                score_pawns=score_pawns,
                mate_in=mate_in,
                best_move_san=best_move_san,
                reason=f"Ошибка Gemini: {exc}",
            )
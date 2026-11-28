import logging
import os
import time
from dotenv import load_dotenv
from google.genai import errors, types

load_dotenv()

from app.rag.gemini_client import get_genai_client
from .base import BaseGenerator

logger = logging.getLogger(__name__)


DEFAULT_MODEL = "gemini-3.5-flash-lite"
# Dùng lần lượt khi model chính quá tải, hết quota hoặc bị ngừng. Đổi bằng biến GEMINI_FALLBACK_MODELS.
DEFAULT_FALLBACK_MODELS = "gemini-3.5-flash,gemini-3.6-flash"

TRANSIENT_CODES = {429, 503}
MAX_ROUNDS = 2
ROUND_WAIT_SECONDS = 3


def _normalize_model(name: str) -> str:
    name = name.strip().removeprefix("models/")
    if "gemini-1.5" in name or "gemini-2.5" in name:
        return DEFAULT_MODEL
    return name


class GeminiGenerator(BaseGenerator):
    def __init__(self, model_name: str | None = None, max_output_tokens: int = 3000):
        api_key = os.environ.get("GEMINI_API_KEY")
        if not api_key:
            raise RuntimeError("Chưa đặt biến môi trường GEMINI_API_KEY. Vui lòng cấu hình trong file .env.")
        self.client = get_genai_client(api_key)
        primary = model_name or os.environ.get("GEMINI_MODEL") or DEFAULT_MODEL
        fallbacks = os.environ.get("GEMINI_FALLBACK_MODELS", DEFAULT_FALLBACK_MODELS)
        names = [_normalize_model(name) for name in [primary, *fallbacks.split(",")] if name.strip()]
        self.models = list(dict.fromkeys(names))  # bỏ trùng, giữ thứ tự ưu tiên
        self.model_name = self.models[0]
        self.max_output_tokens = max_output_tokens

    def _generate_with(self, model: str, system_prompt: str, user_message: str) -> str:
        response = self.client.models.generate_content(
            model=model,
            contents=user_message,
            config=types.GenerateContentConfig(
                system_instruction=system_prompt,
                max_output_tokens=self.max_output_tokens,
            ),
        )
        return response.text or "(Model không trả về nội dung, có thể bị chặn bởi bộ lọc an toàn.)"

    def generate(self, system_prompt: str, user_message: str) -> str:
        """
        Thử model chính rồi lần lượt các model dự phòng. Nếu tất cả đều lỗi tạm thời,
        chờ vài giây rồi thử thêm một vòng. Lỗi khác (key sai, câu hỏi không hợp lệ...) ném ra ngay.
        """
        candidates = list(self.models)
        last_error: errors.APIError | None = None
        for round_index in range(MAX_ROUNDS):
            if round_index > 0:
                time.sleep(ROUND_WAIT_SECONDS)
            for model in list(candidates):
                try:
                    answer = self._generate_with(model, system_prompt, user_message)
                except errors.APIError as err:
                    if err.code == 404:
                        candidates.remove(model)  # model đã ngừng, thử lại cũng vô ích
                    elif err.code not in TRANSIENT_CODES:
                        raise
                    logger.warning("Gemini model %s lỗi %s %s", model, err.code, err.status)
                    # Lỗi tạm thời nói đúng tình trạng hơn 404 của một model dự phòng
                    if last_error is None or err.code != 404:
                        last_error = err
                else:
                    if model != self.model_name:
                        logger.warning("Đã dùng model dự phòng %s thay cho %s", model, self.model_name)
                    return answer
            if not candidates:
                break

        raise last_error

    def generate_stream(self, system_prompt: str, user_message: str):
        response_stream = self.client.models.generate_content_stream(
            model=self.model_name,
            contents=user_message,
            config=types.GenerateContentConfig(
                system_instruction=system_prompt,
                max_output_tokens=self.max_output_tokens,
            ),
        )
        for chunk in response_stream:
            if chunk.text:
                yield chunk.text
import logging
import os
import time
from dotenv import load_dotenv
from google import genai
from google.genai import types

load_dotenv()

from .base import BaseGenerator

logger = logging.getLogger(__name__)


class GeminiGenerator(BaseGenerator):
    def __init__(self, model_name: str | None = None, max_output_tokens: int = 3000):
        api_key = os.environ.get("GEMINI_API_KEY")
        if not api_key:
            raise RuntimeError("Chưa đặt biến môi trường GEMINI_API_KEY. Vui lòng cấu hình trong file .env.")
        self.client = genai.Client(api_key=api_key)
        raw_model = model_name or os.environ.get("GEMINI_MODEL", "gemini-3.5-flash-lite")
        if raw_model.startswith("models/"):
            raw_model = raw_model.replace("models/", "")
        if "gemini-1.5" in raw_model or "gemini-2.5" in raw_model:
            raw_model = "gemini-3.5-flash-lite"
        self.model_name = raw_model
        self.max_output_tokens = max_output_tokens

    def generate(self, system_prompt: str, user_message: str) -> str:
        max_retries = 3
        for attempt in range(max_retries):
            try:
                response = self.client.models.generate_content(
                    model=self.model_name,
                    contents=user_message,
                    config=types.GenerateContentConfig(
                        system_instruction=system_prompt,
                        max_output_tokens=self.max_output_tokens,
                    ),
                )
                return response.text or "(Model không trả về nội dung, có thể bị chặn bởi bộ lọc an toàn.)"
            except Exception as err:
                err_msg = str(err)
                is_transient = any(code in err_msg for code in ["429", "RESOURCE_EXHAUSTED", "503", "UNAVAILABLE"])
                if is_transient and attempt < max_retries - 1:
                    wait_seconds = (attempt + 1) * 3
                    logger.warning("Gemini API gặp lỗi tạm thời (%s). Đang chờ %d giây để thử lại...", err_msg[:50], wait_seconds)
                    time.sleep(wait_seconds)
                else:
                    raise err

        return "(Không thể sinh câu trả lời do vượt hạn ngạch API.)"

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
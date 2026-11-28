import logging
import os
import time

from google.genai import errors

from app.rag.gemini_client import get_genai_client
from .base import BaseEmbedder

logger = logging.getLogger(__name__)

# Gemini cho phép tới 100 đoạn mỗi request; mặc định 50 để chừa biên cho giới hạn token/phút.
DEFAULT_BATCH_SIZE = 50
MAX_RETRIES = 5
BASE_BACKOFF_SECONDS = 2.0
MAX_BACKOFF_SECONDS = 30.0
TRANSIENT_CODES = {429, 503}


def _int_env(name: str, default: int) -> int:
    try:
        return max(1, int(os.environ.get(name, default)))
    except ValueError:
        return default


class GeminiEmbedder(BaseEmbedder):
    def __init__(self, model_name: str = "gemini-embedding-001"):
        api_key = os.environ.get("GEMINI_API_KEY")
        if not api_key:
            raise RuntimeError("Chưa đặt biến môi trường GEMINI_API_KEY. Vui lòng cấu hình trong file .env.")
        self.client = get_genai_client(api_key)
        raw_model = os.environ.get("GEMINI_EMBEDDING_MODEL") or model_name
        if raw_model.startswith("models/"):
            raw_model = raw_model.replace("models/", "")
        if "text-embedding" in raw_model:
            raw_model = "gemini-embedding-001"
        self.model_name = raw_model
        self.batch_size = _int_env("GEMINI_EMBED_BATCH_SIZE", DEFAULT_BATCH_SIZE)

    def _embed_batch(self, batch: list[str]) -> list[list[float]]:
        """Gọi Gemini cho một batch; lỗi quá tải/hết quota thì chờ tăng dần rồi thử lại."""
        for attempt in range(MAX_RETRIES):
            try:
                response = self.client.models.embed_content(
                    model=self.model_name,
                    contents=batch,
                )
                return [list(emb.values) for emb in response.embeddings]
            except errors.APIError as err:
                if err.code not in TRANSIENT_CODES or attempt == MAX_RETRIES - 1:
                    raise
                wait_seconds = min(BASE_BACKOFF_SECONDS * 2**attempt, MAX_BACKOFF_SECONDS)
                logger.warning(
                    "Gemini embedding lỗi %s, chờ %.0f giây rồi thử lại (lần %d/%d)",
                    err.code, wait_seconds, attempt + 1, MAX_RETRIES,
                )
                time.sleep(wait_seconds)
        raise RuntimeError("unreachable")  # vòng lặp luôn return hoặc raise

    def embed(self, texts: list[str], input_type: str = "document") -> list[list[float]]:
        if not texts:
            return []

        valid_texts = [t.strip() for t in texts if t and t.strip()]
        embeddings: list[list[float]] = []
        for i in range(0, len(valid_texts), self.batch_size):
            embeddings.extend(self._embed_batch(valid_texts[i : i + self.batch_size]))
        return embeddings

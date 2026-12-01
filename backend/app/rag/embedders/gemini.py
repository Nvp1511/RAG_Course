import logging
import os
import re
import time

from google.genai import errors, types

from app.rag.gemini_client import get_genai_client
from .base import BaseEmbedder

logger = logging.getLogger(__name__)

# Gemini Free Tier giới hạn 30.000 TPM (token/phút) cho gemini-embedding-001.
# Đặt tối đa 20 đoạn và trần ~40.000 ký tự (~15k–18k token) mỗi batch để 1 request không bao giờ vượt 30k TPM.
DEFAULT_BATCH_SIZE = 20
MAX_BATCH_CHARS = 40_000
MAX_RETRIES = 6
BASE_BACKOFF_SECONDS = 2.0
MAX_BACKOFF_SECONDS = 65.0
TRANSIENT_CODES = {429, 503}


def _int_env(name: str, default: int) -> int:
    try:
        return max(1, int(os.environ.get(name, default)))
    except ValueError:
        return default


def _parse_retry_delay(err: errors.APIError) -> float | None:
    """Đọc thời gian chờ do Google trả về trong RetryInfo / thông báo lỗi 429 (ví dụ '42s' hoặc 'retry in 42.5s')."""
    text = f"{err} {getattr(err, 'details', '')}"
    match = re.search(r"(?:retryDelay['\"]?\s*:\s*['\"]|retry in\s+)(\d+(?:\.\d+)?)s", text, re.IGNORECASE)
    if match:
        return min(max(1.0, float(match.group(1)) + 1.0), MAX_BACKOFF_SECONDS)
    return None


def _build_batches(texts: list[str], max_items: int, max_chars: int = MAX_BATCH_CHARS) -> list[list[str]]:
    """Gom batch vừa không quá `max_items` đoạn, vừa không vượt `max_chars` ký tự (tránh chạm trần 30k TPM/request)."""
    batches: list[list[str]] = []
    current: list[str] = []
    current_chars = 0
    for text in texts:
        t_len = len(text)
        if current and (len(current) >= max_items or current_chars + t_len > max_chars):
            batches.append(current)
            current = []
            current_chars = 0
        current.append(text)
        current_chars += t_len
    if current:
        batches.append(current)
    return batches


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
        self.embed_id = f"gemini:{self.model_name}"
        self.batch_size = _int_env("GEMINI_EMBED_BATCH_SIZE", DEFAULT_BATCH_SIZE)

    def _compute_wait(self, err: errors.APIError, attempt: int) -> float:
        hinted = _parse_retry_delay(err)
        if hinted is not None:
            return hinted
        # Với lỗi hết quota phút (RESOURCE_EXHAUSTED), cửa sổ TPM của Gemini cần tới ~60s để hồi phục
        if err.code == 429 and "RESOURCE_EXHAUSTED" in str(getattr(err, "status", "") or err):
            return min(15.0 * (attempt + 1), MAX_BACKOFF_SECONDS)
        return min(BASE_BACKOFF_SECONDS * (2**attempt), 32.0)

    def _call_embed(self, batch: list[str], config: types.EmbedContentConfig):
        try:
            return self.client.models.embed_content(
                model=self.model_name,
                contents=batch,
                config=config,
            )
        except TypeError:
            return self.client.models.embed_content(
                model=self.model_name,
                contents=batch,
            )

    def _embed_batch(self, batch: list[str], task_type: str) -> list[list[float]]:
        """Gọi Gemini cho một batch; nếu vượt TPM thì chờ đủ chu kỳ hồi quota (hoặc tách nhỏ batch)."""
        config = types.EmbedContentConfig(task_type=task_type)
        for attempt in range(MAX_RETRIES):
            try:
                response = self._call_embed(batch, config)
                return [list(emb.values) for emb in response.embeddings]
            except errors.APIError as err:
                if err.code not in TRANSIENT_CODES or attempt == MAX_RETRIES - 1:
                    raise
                # Nếu 1 batch vẫn quá lớn so với trần TPM hiện tại sau lần thử đầu, tách đôi batch
                if err.code == 429 and len(batch) > 6 and attempt >= 1:
                    mid = len(batch) // 2
                    wait_seconds = self._compute_wait(err, attempt)
                    logger.warning(
                        "Batch %d đoạn chạm giới hạn TPM (429), chờ %.0fs rồi tách nhỏ (%d + %d)...",
                        len(batch), wait_seconds, mid, len(batch) - mid,
                    )
                    time.sleep(wait_seconds)
                    return self._embed_batch(batch[:mid], task_type) + self._embed_batch(batch[mid:], task_type)

                wait_seconds = self._compute_wait(err, attempt)
                logger.warning(
                    "Gemini embedding lỗi %s, chờ %.0f giây rồi thử lại (lần %d/%d)",
                    err.code, wait_seconds, attempt + 1, MAX_RETRIES,
                )
                time.sleep(wait_seconds)
        raise RuntimeError("unreachable")

    def embed(self, texts: list[str], input_type: str = "document") -> list[list[float]]:
        if not texts:
            return []

        valid_texts = [t.strip() for t in texts if t and t.strip()]
        if not valid_texts:
            return []

        task_type = "RETRIEVAL_QUERY" if input_type == "query" else "RETRIEVAL_DOCUMENT"
        batches = _build_batches(valid_texts, self.batch_size, MAX_BATCH_CHARS)
        embeddings: list[list[float]] = []
        for batch in batches:
            embeddings.extend(self._embed_batch(batch, task_type))
        return embeddings

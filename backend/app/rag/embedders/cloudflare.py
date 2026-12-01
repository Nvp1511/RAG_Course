from concurrent.futures import ThreadPoolExecutor
import logging
import os
import time
from functools import lru_cache

import httpx

from .base import BaseEmbedder

logger = logging.getLogger(__name__)

DEFAULT_CF_MODEL = "@cf/baai/bge-m3"
DEFAULT_CF_BASE_URL = "https://api.cloudflare.com/client/v4"
EMBEDDING_DIMENSION = 1024
# Workers AI cho phép tối đa 100 đoạn văn mỗi mảng `text`; 64 đoạn/request cân bằng tốc độ và độ trễ.
DEFAULT_BATCH_SIZE = 64
DEFAULT_CONCURRENCY = 4
MAX_CONCURRENCY = 8
MAX_BATCH_CHARS = 60_000
MAX_RETRIES = 5
BASE_BACKOFF_SECONDS = 2.0
MAX_BACKOFF_SECONDS = 30.0
TRANSIENT_CODES = {429, 500, 502, 503, 504}


def _int_env(name: str, default: int) -> int:
    try:
        return max(1, int(os.environ.get(name, default)))
    except ValueError:
        return default


def _build_batches(texts: list[str], max_items: int, max_chars: int = MAX_BATCH_CHARS) -> list[list[str]]:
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


@lru_cache(maxsize=2)
def get_cf_http_client(base_url: str) -> httpx.Client:
    """Dùng chung kết nối HTTP keep-alive tới Cloudflare Workers AI cho toàn tiến trình."""
    return httpx.Client(
        base_url=base_url,
        timeout=60.0,
        limits=httpx.Limits(max_connections=20, max_keepalive_connections=10),
    )


class CloudflareEmbedder(BaseEmbedder):
    dimension: int = EMBEDDING_DIMENSION

    def __init__(
        self,
        model_name: str | None = None,
        api_token: str | None = None,
        account_id: str | None = None,
    ):
        resolved_token = (api_token or os.environ.get("CF_API_TOKEN") or "").strip()
        if not resolved_token:
            raise RuntimeError(
                "Chưa đặt biến môi trường CF_API_TOKEN. Vui lòng cấu hình trong file .env."
            )
        resolved_account = (
            account_id
            or os.environ.get("CF_ACCOUNT_ID")
            or os.environ.get("R2_ACCOUNT_ID")
            or ""
        ).strip()
        if not resolved_account:
            raise RuntimeError(
                "Chưa đặt biến môi trường CF_ACCOUNT_ID (hoặc R2_ACCOUNT_ID). Vui lòng cấu hình trong file .env."
            )

        self._api_token = resolved_token
        self.account_id = resolved_account
        self.model_name = (
            model_name or os.environ.get("CF_EMBEDDING_MODEL") or DEFAULT_CF_MODEL
        ).strip()
        self.dimension = EMBEDDING_DIMENSION
        self.embed_id = f"cloudflare:{self.model_name}"
        self.batch_size = min(100, _int_env("CF_EMBED_BATCH_SIZE", DEFAULT_BATCH_SIZE))
        self.concurrency = min(MAX_CONCURRENCY, _int_env("CF_EMBED_CONCURRENCY", DEFAULT_CONCURRENCY))
        base_url = os.environ.get("CF_AI_BASE_URL", DEFAULT_CF_BASE_URL).rstrip("/")
        self.client = get_cf_http_client(base_url)

    def _retry_delay(self, response: httpx.Response | None, attempt: int) -> float:
        if response is not None:
            retry_after = response.headers.get("retry-after")
            if retry_after:
                try:
                    return min(max(1.0, float(retry_after)), MAX_BACKOFF_SECONDS)
                except ValueError:
                    pass
        return min(BASE_BACKOFF_SECONDS * (2**attempt), MAX_BACKOFF_SECONDS)

    def _embed_batch(self, batch: list[str]) -> list[list[float]]:
        endpoint = f"/accounts/{self.account_id}/ai/run/{self.model_name}"
        payload = {
            "text": batch,
            "truncate_inputs": True,
        }
        headers = {
            "Authorization": f"Bearer {self._api_token}",
            "Content-Type": "application/json",
        }

        for attempt in range(MAX_RETRIES):
            try:
                response = self.client.post(endpoint, json=payload, headers=headers)
            except httpx.TransportError as err:
                if attempt == MAX_RETRIES - 1:
                    raise RuntimeError(f"Không thể kết nối tới Cloudflare Workers AI: {err}") from err
                wait_seconds = self._retry_delay(None, attempt)
                logger.warning(
                    "Lỗi mạng khi gọi Cloudflare AI (%s), chờ %.0fs thử lại (%d/%d)",
                    err, wait_seconds, attempt + 1, MAX_RETRIES,
                )
                time.sleep(wait_seconds)
                continue

            if response.status_code == 200:
                body = response.json()
                if not body.get("success", True):
                    raise RuntimeError(f"Cloudflare Workers AI trả lỗi: {body.get('errors')}")
                data = (body.get("result") or {}).get("data")
                if not isinstance(data, list) or len(data) != len(batch):
                    raise RuntimeError("Dữ liệu embedding trả về từ Cloudflare AI không hợp lệ.")
                return [list(vec) for vec in data]

            if response.status_code in (401, 403):
                raise RuntimeError(
                    "CF_API_TOKEN hoặc CF_ACCOUNT_ID không hợp lệ hoặc chưa được cấp quyền Workers AI Read/Edit."
                )

            # Nếu payload quá lớn so với giới hạn ngữ cảnh của 1 batch, tự tách đôi batch
            if response.status_code in (400, 413) and len(batch) > 1:
                mid = len(batch) // 2
                logger.warning(
                    "Batch %d đoạn vượt giới hạn payload Cloudflare AI (%s), tự tách nhỏ (%d + %d)...",
                    len(batch), response.status_code, mid, len(batch) - mid,
                )
                return self._embed_batch(batch[:mid]) + self._embed_batch(batch[mid:])

            if response.status_code not in TRANSIENT_CODES or attempt == MAX_RETRIES - 1:
                raise RuntimeError(
                    f"Cloudflare Workers AI lỗi {response.status_code}: {response.text[:300]}"
                )

            wait_seconds = self._retry_delay(response, attempt)
            logger.warning(
                "Cloudflare embedding lỗi %s, chờ %.0f giây rồi thử lại (lần %d/%d)",
                response.status_code, wait_seconds, attempt + 1, MAX_RETRIES,
            )
            time.sleep(wait_seconds)

        raise RuntimeError("unreachable")

    def embed(self, texts: list[str], input_type: str = "document") -> list[list[float]]:
        if not texts:
            return []

        valid_texts = [t.strip() for t in texts if t and t.strip()]
        if not valid_texts:
            return []

        batches = _build_batches(valid_texts, self.batch_size, MAX_BATCH_CHARS)
        if len(batches) == 1 or self.concurrency <= 1:
            embeddings: list[list[float]] = []
            for batch in batches:
                embeddings.extend(self._embed_batch(batch))
            return embeddings

        workers = min(self.concurrency, len(batches))
        with ThreadPoolExecutor(max_workers=workers) as pool:
            batch_results = list(pool.map(self._embed_batch, batches))
        return [vec for batch_vecs in batch_results for vec in batch_vecs]


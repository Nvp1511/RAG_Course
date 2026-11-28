import logging
import os
import threading
import torch
from sentence_transformers import SentenceTransformer
from .base import BaseEmbedder

logger = logging.getLogger(__name__)

DEFAULT_LOCAL_MODEL = "Qwen/Qwen3-Embedding-0.6B"


def _detect_device() -> str:
    if torch.backends.mps.is_available():
        return "mps"
    if torch.cuda.is_available():
        return "cuda"
    return "cpu"


def _int_env(name: str, default: int) -> int:
    try:
        return max(1, int(os.environ.get(name, default)))
    except ValueError:
        return default


class LocalEmbedder(BaseEmbedder):
    def __init__(self, model_name: str | None = None):
        self.model_name = model_name or os.environ.get("LOCAL_EMBEDDING_MODEL") or DEFAULT_LOCAL_MODEL
        self.device = os.environ.get("LOCAL_EMBEDDING_DEVICE") or _detect_device()
        self.batch_size = _int_env("LOCAL_EMBEDDING_BATCH_SIZE", 8)
        self._lock = threading.Lock()

        # Dùng float16 trên MPS/CUDA để giảm 50% RAM (~1.2GB thay vì ~2.4GB cho Qwen3-0.6B)
        model_kwargs: dict = {}
        if self.device in ("mps", "cuda"):
            model_kwargs["torch_dtype"] = torch.float16

        logger.info("Đang nạp mô hình embedding %s trên thiết bị %s...", self.model_name, self.device)
        self.model = SentenceTransformer(
            self.model_name,
            device=self.device,
            model_kwargs=model_kwargs,
        )
        # Giới hạn max_seq_length=1024 (chunk 500 từ ~ 800 token) để tránh tràn RAM trên máy 8GB
        self.model.max_seq_length = _int_env("LOCAL_EMBEDDING_MAX_LENGTH", 1024)

    def embed(self, texts: list[str], input_type: str = "document") -> list[list[float]]:
        if not texts:
            return []

        valid_texts = [t.strip() for t in texts if t and t.strip()]
        if not valid_texts:
            return []

        encode_kwargs: dict = {
            "batch_size": self.batch_size,
            "show_progress_bar": False,
            "normalize_embeddings": True,
        }
        # Qwen3-Embedding dùng prompt "query" cho câu hỏi để tối ưu chất lượng truy hồi
        if input_type == "query" and "qwen3" in self.model_name.lower():
            prompts = getattr(self.model, "prompts", None) or {}
            if "query" in prompts:
                encode_kwargs["prompt_name"] = "query"

        with self._lock:
            vectors = self.model.encode(valid_texts, **encode_kwargs)
            if self.device == "mps":
                torch.mps.empty_cache()

        return vectors.tolist() if hasattr(vectors, "tolist") else [list(v) for v in vectors]

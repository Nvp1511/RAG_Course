from .base import BaseEmbedder
from .cloudflare import CloudflareEmbedder
from .gemini import GeminiEmbedder

__all__ = ["BaseEmbedder", "CloudflareEmbedder", "GeminiEmbedder"]


def __getattr__(name: str):
    # Chỉ nạp LocalEmbedder (kéo theo torch & sentence-transformers nặng RAM) khi thật sự được gọi
    if name == "LocalEmbedder":
        from .local import LocalEmbedder
        return LocalEmbedder
    raise AttributeError(f"module {__name__!r} has no attribute {name!r}")

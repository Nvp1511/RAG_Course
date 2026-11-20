from .base import BaseEmbedder
from .gemini import GeminiEmbedder

try:
    from .local import LocalEmbedder
    __all__ = ["BaseEmbedder", "GeminiEmbedder", "LocalEmbedder"]
except ImportError:
    __all__ = ["BaseEmbedder", "GeminiEmbedder"]
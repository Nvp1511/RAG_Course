from sentence_transformers import SentenceTransformer
from .base import BaseEmbedder

class LocalEmbedder(BaseEmbedder):
    def __init__(self, model_name: str = "paraphrase-multilingual-MiniLM-L12-v2"):
        self.model = SentenceTransformer(model_name)

    def embed(self, texts: list[str], input_type: str = "document") -> list[list[float]]:
        return self.model.encode(texts, show_progress_bar=True).tolist()
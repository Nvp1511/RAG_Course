from sentence_transformers import CrossEncoder
from .base import BaseReranker


class CrossEncoderReranker(BaseReranker):
    def __init__(self, model_name: str = "cross-encoder/ms-marco-MiniLM-L-6-v2"):
        self.model = CrossEncoder(model_name)

    def rerank(self, question: str, candidates: list[tuple[str, dict]], top_k: int) -> list[tuple[str, dict]]:
        pairs = [[question, chunk] for chunk, _ in candidates]
        scores = self.model.predict(pairs)
        ranked = sorted(zip(candidates, scores), key=lambda x: x[1], reverse=True)
        return [item for item, _ in ranked[:top_k]]
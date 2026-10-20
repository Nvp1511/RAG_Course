from .base import BaseRetriever


class RerankedRetriever(BaseRetriever):
    def __init__(self, base_retriever, reranker, fetch_k: int = 20):
        self.base_retriever = base_retriever
        self.reranker = reranker
        self.fetch_k = fetch_k

    def retrieve(self, question: str, top_k: int) -> list[tuple[str, dict]]:
        candidates = self.base_retriever.retrieve(question, self.fetch_k)
        return self.reranker.rerank(question, candidates, top_k)
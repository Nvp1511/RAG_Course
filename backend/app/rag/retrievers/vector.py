from .base import BaseRetriever


class VectorRetriever(BaseRetriever):
    def __init__(self, embedder, store):
        self.embedder = embedder
        self.store = store

    def retrieve(self, question: str, top_k: int) -> list[tuple[str, dict]]:
        query_embedding = self.embedder.embed([question], input_type="query")[0]
        return self.store.query(query_embedding, top_k)
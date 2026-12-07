from .base import BaseRetriever


class VectorRetriever(BaseRetriever):
    def __init__(self, embedder, store, query_embedding: list[float] | None = None):
        self.embedder = embedder
        self.store = store
        self.query_embedding = query_embedding

    def retrieve(
        self,
        question: str,
        top_k: int,
        document_ids: set[int] | None = None,
    ) -> list[tuple[str, dict]]:
        query_embedding = self.query_embedding
        if query_embedding is None:
            query_embedding = self.embedder.embed([question], input_type="query")[0]
        if document_ids is not None:
            return self.store.query(query_embedding, top_k, document_ids=document_ids)
        return self.store.query(query_embedding, top_k)

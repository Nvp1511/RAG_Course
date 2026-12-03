from .base import BaseRetriever


def _chunk_identity(chunk: str, meta: dict) -> tuple:
    doc_id = (meta or {}).get("document_id")
    chunk_idx = (meta or {}).get("chunk_index")
    if doc_id is not None and chunk_idx is not None:
        return (doc_id, chunk_idx)
    return ((meta or {}).get("full_path", ""), chunk)


class HybridRetriever(BaseRetriever):
    def __init__(self, vector_retriever, bm25_store, rrf_k: int = 60):
        self.vector_retriever = vector_retriever
        self.bm25_store = bm25_store
        self.rrf_k = rrf_k

    def retrieve(
        self,
        question: str,
        top_k: int,
        document_ids: set[int] | None = None,
    ) -> list[tuple[str, dict]]:
        fetch_k = max(top_k * 3, 20)
        vector_results = self.vector_retriever.retrieve(question, fetch_k, document_ids=document_ids)
        bm25_results = self.bm25_store.query(question, fetch_k, document_ids=document_ids)

        scores = {}
        chunk_lookup = {}

        for rank, (chunk, meta) in enumerate(vector_results):
            key = _chunk_identity(chunk, meta)
            scores[key] = scores.get(key, 0) + 1 / (self.rrf_k + rank + 1)
            chunk_lookup[key] = (chunk, meta)

        for rank, (chunk, meta) in enumerate(bm25_results):
            key = _chunk_identity(chunk, meta)
            scores[key] = scores.get(key, 0) + 1 / (self.rrf_k + rank + 1)
            chunk_lookup[key] = (chunk, meta)

        ranked_keys = sorted(scores.keys(), key=lambda k: scores[k], reverse=True)
        return [chunk_lookup[k] for k in ranked_keys[:top_k]]
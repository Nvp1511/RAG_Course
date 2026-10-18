import chromadb
from .base import BaseVectorStore


class ChromaVectorStore(BaseVectorStore):
    def __init__(self, db_dir: str, collection_name: str, reset: bool = False):
        self.client = chromadb.PersistentClient(path=db_dir)
        if reset:
            try:
                self.client.delete_collection(collection_name)
            except Exception:
                pass
            self.collection = self.client.create_collection(
                collection_name,
                metadata={"hnsw:space": "cosine"},
            )
        else:
            self.collection = self.client.get_or_create_collection(
                collection_name,
                metadata={"hnsw:space": "cosine"},
            )

    def add(self, ids: list[str], embeddings: list[list[float]], documents: list[str], metadatas: list[dict]) -> None:
        self.collection.add(ids=ids, embeddings=embeddings, documents=documents, metadatas=metadatas)

    def query(self, query_embedding: list[float], top_k: int) -> list[tuple[str, dict]]:
        count = self.collection.count()
        if count == 0:
            return []
        effective_k = min(top_k, count)
        results = self.collection.query(query_embeddings=[query_embedding], n_results=effective_k)
        if not results.get("documents") or not results["documents"][0]:
            return []
        chunks = results["documents"][0]
        metadatas = results["metadatas"][0] if results.get("metadatas") else [{}] * len(chunks)
        return list(zip(chunks, metadatas))
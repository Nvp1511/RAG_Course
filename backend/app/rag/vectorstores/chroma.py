import chromadb
from .base import BaseVectorStore

class ChromaVectorStore(BaseVectorStore):
    def __init__(self,db_dir, collection_name, reset: bool = False):
        self.client = chromadb.PersistentClient(path=db_dir)
        if reset:
            try:
                self.client.delete_collection(collection_name)
            except Exception:
                pass
            self.collection = self.client.create_collection(collection_name,metadata={"hnsw:space": "cosine"},)
        else:
            self.collection = self.client.get_or_create_collection(collection_name,metadata={"hnsw:space": "cosine"},)

    def add(self, ids, embeddings, documents, metadatas) -> None:
            self.collection.add(ids=ids, embeddings=embeddings, documents=documents, metadatas=metadatas)

    def query(self, query_embedding: list[float], top_k: int) -> list[tuple[str, dict]]:
        results = self.collection.query(query_embeddings=[query_embedding], n_results=top_k)
        chunks = results["documents"][0]
        metadatas = results["metadatas"][0]
        return list(zip(chunks, metadatas))
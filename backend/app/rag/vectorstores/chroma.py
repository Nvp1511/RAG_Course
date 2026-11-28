import threading
from pathlib import Path

import chromadb
from chromadb.errors import NotFoundError

from .base import BaseVectorStore

_clients: dict[str, object] = {}
_clients_lock = threading.Lock()


def get_chroma_client(db_dir: str | Path):
    """
    Trả về Chroma client dùng chung cho cả tiến trình.
    Khởi tạo PersistentClient không an toàn đa luồng, nên mỗi thư mục chỉ tạo đúng một lần.
    """
    key = str(Path(db_dir).resolve())
    with _clients_lock:
        if key not in _clients:
            _clients[key] = chromadb.PersistentClient(path=key)
        return _clients[key]


class ChromaVectorStore(BaseVectorStore):
    def __init__(self, db_dir: str | Path, collection_name: str, create: bool = False):
        """
        create=True: tạo collection mới.
        create=False: mở collection đã có, ném NotFoundError nếu không tồn tại.
        """
        self.client = get_chroma_client(db_dir)
        if create:
            self.collection = self.client.create_collection(
                collection_name,
                metadata={"hnsw:space": "cosine"},
            )
        else:
            self.collection = self.client.get_collection(collection_name)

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

    def delete_documents(self, document_ids: set[int]) -> None:
        """Xóa mọi đoạn thuộc các tài liệu đã cho; Chroma tự lọc theo metadata document_id."""
        ids = sorted(document_ids)
        if ids:
            self.collection.delete(where={"document_id": {"$in": ids}})

    def delete_where(self, predicate) -> None:
        """Xóa các đoạn có metadata thỏa điều kiện."""
        data = self.collection.get(include=["metadatas"])
        ids = [
            chunk_id
            for chunk_id, meta in zip(data["ids"], data["metadatas"] or [])
            if predicate(meta or {})
        ]
        if ids:
            self.collection.delete(ids=ids)


def delete_collection(db_dir: str | Path, collection_name: str) -> None:
    try:
        get_chroma_client(db_dir).delete_collection(collection_name)
    except NotFoundError:
        pass


def list_collection_names(db_dir: str | Path) -> list[str]:
    return [collection.name for collection in get_chroma_client(db_dir).list_collections()]

import heapq
import os
import pickle
import threading
from pathlib import Path
from uuid import uuid4

from rank_bm25 import BM25Okapi

# Trên Windows không thể thay/xóa file đang được luồng khác mở, nên mọi thao tác file dùng chung khóa này.
_file_lock = threading.Lock()


def simple_tokenize(text: str) -> list[str]:
    return text.lower().split()


class BM25Store:
    def __init__(self):
        self.bm25 = None
        self.ids: list[str] = []
        self.documents: list[str] = []
        self.metadatas: list[dict] = []
        # Collection Chroma và định danh model embedding đi cùng chỉ mục BM25 này
        self.collection_name: str | None = None
        self.embed_model: str | None = None

    def build(self, ids: list[str], documents: list[str], metadatas: list[dict]):
        self.ids = ids
        self.documents = documents
        self.metadatas = metadatas
        if not documents:
            self.bm25 = None
            return
        tokenized = [simple_tokenize(doc) for doc in documents]
        self.bm25 = BM25Okapi(tokenized)

    def query(self, question: str, top_k: int) -> list[tuple[str, dict]]:
        if self.bm25 is None or not self.documents:
            return []
        tokens = simple_tokenize(question)
        if not tokens:
            return []
        scores = self.bm25.get_scores(tokens)
        top_k = min(top_k, len(scores))
        top_indices = heapq.nlargest(top_k, range(len(scores)), key=scores.__getitem__)
        return [(self.documents[i], self.metadatas[i]) for i in top_indices]

    def save(self, path: str | Path):
        """Ghi ra file tạm rồi thay thế, để luồng khác không bao giờ đọc phải file dở dang."""
        file_path = Path(path)
        file_path.parent.mkdir(parents=True, exist_ok=True)
        payload = pickle.dumps({
            "ids": self.ids,
            "documents": self.documents,
            "metadatas": self.metadatas,
            "collection": self.collection_name,
            "embed_model": self.embed_model,
        })
        temp_path = file_path.with_name(f"{file_path.name}.{uuid4().hex}.tmp")
        try:
            temp_path.write_bytes(payload)
            with _file_lock:
                os.replace(temp_path, file_path)
        finally:
            temp_path.unlink(missing_ok=True)

    def load(self, path: str | Path) -> bool:
        try:
            with _file_lock:
                payload = Path(path).read_bytes()
        except FileNotFoundError:
            return False
        data = pickle.loads(payload)
        self.collection_name = data.get("collection")
        self.embed_model = data.get("embed_model")
        self.build(data.get("ids", []), data.get("documents", []), data.get("metadatas", []))
        return True

    @staticmethod
    def remove(path: str | Path) -> None:
        with _file_lock:
            Path(path).unlink(missing_ok=True)

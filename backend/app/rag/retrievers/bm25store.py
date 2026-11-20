import pickle
from pathlib import Path
from rank_bm25 import BM25Okapi


def simple_tokenize(text: str) -> list[str]:
    return text.lower().split()


class BM25Store:
    def __init__(self):
        self.bm25 = None
        self.ids: list[str] = []
        self.documents: list[str] = []
        self.metadatas: list[dict] = []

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
        top_indices = sorted(range(len(scores)), key=lambda i: scores[i], reverse=True)[:top_k]
        return [(self.documents[i], self.metadatas[i]) for i in top_indices]

    def save(self, path: str | Path):
        file_path = Path(path)
        file_path.parent.mkdir(parents=True, exist_ok=True)
        with open(file_path, "wb") as f:
            pickle.dump({"ids": self.ids, "documents": self.documents, "metadatas": self.metadatas}, f)

    def load(self, path: str | Path) -> bool:
        file_path = Path(path)
        if not file_path.exists():
            return False
        with open(file_path, "rb") as f:
            data = pickle.load(f)
        self.build(data.get("ids", []), data.get("documents", []), data.get("metadatas", []))
        return True
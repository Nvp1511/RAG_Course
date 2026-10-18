# bm25store.py
import pickle
from pathlib import Path
from rank_bm25 import BM25Okapi


def simple_tokenize(text: str) -> list[str]:
    return text.lower().split()


class BM25Store:
    def __init__(self):
        self.bm25 = None
        self.ids = []
        self.documents = []
        self.metadatas = []

    def build(self, ids: list[str], documents: list[str], metadatas: list[dict]):
        self.ids = ids
        self.documents = documents
        self.metadatas = metadatas
        tokenized = [simple_tokenize(doc) for doc in documents]
        self.bm25 = BM25Okapi(tokenized)

    def query(self, question: str, top_k: int) -> list[tuple[str, dict]]:
        tokens = simple_tokenize(question)
        scores = self.bm25.get_scores(tokens)
        top_indices = sorted(range(len(scores)), key=lambda i: scores[i], reverse=True)[:top_k]
        return [(self.documents[i], self.metadatas[i]) for i in top_indices]

    def save(self, path: str):
        with open(path, "wb") as f:
            pickle.dump({"ids": self.ids, "documents": self.documents, "metadatas": self.metadatas}, f)

    def load(self, path: str):
        with open(path, "rb") as f:
            data = pickle.load(f)
        self.build(data["ids"], data["documents"], data["metadatas"])
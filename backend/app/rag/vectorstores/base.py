from abc import ABC, abstractmethod

class BaseVectorStore(ABC):

    @abstractmethod
    def add(self, ids: list[str], embeddings: list[list[float]],
            documents: list[str], metadatas: list[dict]) -> None:
        pass

    @abstractmethod
    def query(self, query_embedding: list[float], top_k: int) -> list[tuple[str, dict]]:
        pass
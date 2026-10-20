
from abc import ABC, abstractmethod


class BaseReranker(ABC):
    @abstractmethod
    def rerank(self, question: str, candidates: list[tuple[str, dict]], top_k: int) -> list[tuple[str, dict]]:
        pass
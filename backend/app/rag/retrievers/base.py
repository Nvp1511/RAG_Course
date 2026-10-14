from abc import ABC, abstractmethod


class BaseRetriever(ABC):
    @abstractmethod
    def retrieve(self, question: str, top_k: int) -> list[tuple[str, dict]]:
        """Trả về list (chunk_text, metadata), sắp xếp theo độ liên quan giảm dần."""
        pass
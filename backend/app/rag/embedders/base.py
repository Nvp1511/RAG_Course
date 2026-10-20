from abc import ABC, abstractmethod

class BaseEmbedder(ABC):
    @abstractmethod
    def embed(self, texts: list[str], input_type: str = "document") -> list[list[float]]:
        pass
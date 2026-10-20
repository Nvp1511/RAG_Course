from abc import ABC, abstractmethod


class BaseGenerator(ABC):
    @abstractmethod
    def generate(self, system_prompt: str, user_message: str) -> str:
        """Gửi prompt cho LLM, trả về câu trả lời dạng text."""
        pass
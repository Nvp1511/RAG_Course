import os

from google import genai
from google.genai import types
from dotenv import load_dotenv

load_dotenv()

from .base import BaseGenerator

class GeminiGenerator(BaseGenerator):
    def __init__(self, model_name="gemini-3.5-flash-lite", max_output_tokens = 3000):
        api_key = os.environ.get("GEMINI_API_KEY")
        if not api_key:
            raise RuntimeError("Chưa đặt biến môi trường GEMINI_API_KEY.")
        self.client = genai.Client(api_key=api_key)
        self.model_name = model_name
        self.max_output_tokens = max_output_tokens

    def generate(self, system_prompt: str , user_message: str) -> str:
        response = self.client.models.generate_content(
            model=self.model_name,
            contents=user_message,
            config=types.GenerateContentConfig(
                system_instruction=system_prompt,
                max_output_tokens=self.max_output_tokens,
            ),
        )
        return response.text or "(Model không trả về nội dung, có thể bị chặn bởi bộ lọc an toàn.)"

    def generate_stream(self, system_prompt: str, user_message: str):
        response_stream = self.client.models.generate_content_stream(
        model=self.model_name,
        contents=user_message,
        config=types.GenerateContentConfig(
            system_instruction=system_prompt,
            max_output_tokens=self.max_output_tokens,
        ),
    )

        for chunk in response_stream:
            if chunk.text:
                yield chunk.text
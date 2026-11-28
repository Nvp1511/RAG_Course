from functools import lru_cache

from google import genai


@lru_cache(maxsize=4)
def get_genai_client(api_key: str) -> genai.Client:
    """Dùng chung một client (và connection pool) cho mỗi API key thay vì tạo mới mỗi request."""
    return genai.Client(api_key=api_key)


import logging
import os
import time
from google import genai
from .base import BaseEmbedder

logger = logging.getLogger(__name__)


class GeminiEmbedder(BaseEmbedder):
    def __init__(self, model_name: str = "gemini-embedding-001"):
        api_key = os.environ.get("GEMINI_API_KEY")
        if not api_key:
            raise RuntimeError("Chưa đặt biến môi trường GEMINI_API_KEY. Vui lòng cấu hình trong file .env.")
        self.client = genai.Client(api_key=api_key)
        raw_model = os.environ.get("GEMINI_EMBEDDING_MODEL") or model_name
        if raw_model.startswith("models/"):
            raw_model = raw_model.replace("models/", "")
        if "text-embedding" in raw_model:
            raw_model = "gemini-embedding-001"
        self.model_name = raw_model

    def embed(self, texts: list[str], input_type: str = "document") -> list[list[float]]:
        if not texts:
            return []
        
        valid_texts = [t.strip() for t in texts if t and t.strip()]
        if not valid_texts:
            return []

        embeddings: list[list[float]] = []
        # Batching 10 đoạn mỗi request để không vượt quá giới hạn TPM (Tokens Per Minute)
        batch_size = 10
        for i in range(0, len(valid_texts), batch_size):
            batch = valid_texts[i : i + batch_size]
            
            # Cơ chế tự động thử lại khi gặp 429 RESOURCE_EXHAUSTED
            max_retries = 5
            for attempt in range(max_retries):
                try:
                    response = self.client.models.embed_content(
                        model=self.model_name,
                        contents=batch,
                    )
                    for emb in response.embeddings:
                        embeddings.append(list(emb.values))
                    break
                except Exception as err:
                    err_msg = str(err)
                    if ("429" in err_msg or "RESOURCE_EXHAUSTED" in err_msg) and attempt < max_retries - 1:
                        wait_seconds = 15
                        logger.warning(
                            "Gemini API vượt hạn ngạch TPM/RPM (429). Tự động chờ %d giây để hồi phục quota (lần %d/%d)...",
                            wait_seconds,
                            attempt + 1,
                            max_retries,
                        )
                        time.sleep(wait_seconds)
                    else:
                        raise err

            # Nghỉ 1 giây giữa các batch để bảo vệ RPM
            if i + batch_size < len(valid_texts):
                time.sleep(1.0)

        return embeddings

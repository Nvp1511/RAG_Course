from pathlib import Path
from tempfile import TemporaryDirectory
from typing import Any
import os

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.rag.embedders import BaseEmbedder, GeminiEmbedder
from app.rag.generators import GeminiGenerator
from app.rag.loader import Loader
from app.rag.prompt import Prompt, SYSTEM_PROMPT
from app.rag.retrievers import HybridRetriever, VectorRetriever
from app.rag.retrievers.bm25store import BM25Store
from app.rag.splitter import Splitter
from app.rag.vectorstores import ChromaVectorStore
from app.models.document import Document
from app.storage import download_from_r2, is_r2_configured

# Kiểm tra nếu có LocalEmbedder
try:
    from app.rag.embedders.local import LocalEmbedder
    HAS_LOCAL_EMBEDDER = True
except ImportError:
    HAS_LOCAL_EMBEDDER = False

CHROMA_DIR = Path("chroma_db")
BM25_DIR = Path("bm25_data")
UPLOAD_DIR = Path("uploads")


def get_default_embedder() -> BaseEmbedder:
    """
    Ưu tiên dùng GeminiEmbedder nếu có GEMINI_API_KEY.
    Nếu không có key và có thư viện local, fallback sang LocalEmbedder.
    """
    if os.environ.get("GEMINI_API_KEY"):
        return GeminiEmbedder()
    if HAS_LOCAL_EMBEDDER:
        return LocalEmbedder()
    raise RuntimeError(
        "Không thể khởi tạo Embedder: Vui lòng cấu hình GEMINI_API_KEY trong file .env "
        "hoặc cài đặt sentence-transformers để dùng LocalEmbedder."
    )


class CourseRAG:
    """
    Điều phối toàn bộ luồng RAG:
    - Index tài liệu của từng khóa học vào ChromaDB + BM25Store
    - Truy vấn Hybrid Search và sinh câu trả lời qua Gemini
    """

    def __init__(self, embedder: BaseEmbedder | None = None):
        self._embedder = embedder

    @property
    def embedder(self) -> BaseEmbedder:
        if self._embedder is None:
            self._embedder = get_default_embedder()
        return self._embedder

    def _load_course_documents(
        self,
        course_id: int,
        db: Session | None = None,
    ) -> list[dict[str, str]]:
        if is_r2_configured() and db is not None:
            documents = db.scalars(
                select(Document).where(Document.course_id == course_id)
            ).all()

            with TemporaryDirectory(prefix=f"rag-course-{course_id}-") as temp_dir:
                temp_path = Path(temp_dir)
                for document in documents:
                    if not document.filepath.startswith("courses/"):
                        continue
                    stored_name = Path(document.filepath).name
                    file_path = temp_path / stored_name
                    file_path.write_bytes(download_from_r2(document.filepath))

                return Loader(temp_path).load_documents()

        course_dir = UPLOAD_DIR / "courses" / str(course_id)
        return Loader(course_dir).load_documents()

    def index_course(
        self,
        course_id: int,
        db: Session | None = None,
    ) -> dict[str, Any]:
        """
        Đọc tài liệu từ R2 hoặc thư mục local, chia nhỏ chunk
        và index vào ChromaDB và BM25Store.
        """
        docs = self._load_course_documents(course_id=course_id, db=db)

        if not docs:
            return {
                "course_id": course_id,
                "total_documents": 0,
                "total_chunks": 0,
                "message": "Khóa học chưa có tài liệu nào hoặc chưa có file hợp lệ.",
            }

        splitter = Splitter(chunk_size=500, chunk_overlap=50)
        all_chunks: list[str] = []
        all_ids: list[str] = []
        all_metadatas: list[dict] = []

        for doc in docs:
            raw_text = doc.get("content", "")
            source_path = doc.get("source", "")
            raw_filename = Path(source_path).name
            if "_" in raw_filename and len(raw_filename.split("_")[0]) == 36:
                filename = raw_filename.split("_", 1)[1]
            else:
                filename = raw_filename

            chunks = splitter.chunk_text(raw_text)
            for idx, chunk in enumerate(chunks):
                chunk_str = chunk.strip()
                if not chunk_str:
                    continue
                chunk_id = f"course_{course_id}_{filename}_{idx}"
                all_chunks.append(chunk_str)
                all_ids.append(chunk_id)
                all_metadatas.append({
                    "source": filename,
                    "full_path": source_path,
                    "course_id": course_id,
                    "chunk_index": idx,
                })

        if not all_chunks:
            return {
                "course_id": course_id,
                "total_documents": len(docs),
                "total_chunks": 0,
                "message": "Không trích xuất được đoạn văn bản nào từ tài liệu.",
            }

        # 1. Tạo Embeddings và lưu vào ChromaVectorStore
        embeddings = self.embedder.embed(all_chunks, input_type="document")
        collection_name = f"course_{course_id}"
        chroma_store = ChromaVectorStore(
            db_dir=str(CHROMA_DIR),
            collection_name=collection_name,
            reset=True,
        )
        chroma_store.add(
            ids=all_ids,
            embeddings=embeddings,
            documents=all_chunks,
            metadatas=all_metadatas,
        )

        # 2. Xây dựng và lưu chỉ mục BM25
        bm25_store = BM25Store()
        bm25_store.build(ids=all_ids, documents=all_chunks, metadatas=all_metadatas)
        bm25_path = BM25_DIR / f"course_{course_id}.pkl"
        bm25_store.save(bm25_path)

        return {
            "course_id": course_id,
            "total_documents": len(docs),
            "total_chunks": len(all_chunks),
            "message": "Index tài liệu khóa học thành công.",
        }

    def ask(self, course_id: int, question: str, top_k: int = 4) -> dict[str, Any]:
        """
        Nhận câu hỏi của người học, tìm kiếm tài liệu liên quan bằng Hybrid Search,
        tạo ngữ cảnh và gửi tới LLM Gemini để sinh câu trả lời.
        """
        collection_name = f"course_{course_id}"
        chroma_store = ChromaVectorStore(
            db_dir=str(CHROMA_DIR),
            collection_name=collection_name,
            reset=False,
        )
        vector_retriever = VectorRetriever(embedder=self.embedder, store=chroma_store)

        bm25_store = BM25Store()
        bm25_path = BM25_DIR / f"course_{course_id}.pkl"
        has_bm25 = bm25_store.load(bm25_path)

        if has_bm25:
            retriever = HybridRetriever(vector_retriever=vector_retriever, bm25_store=bm25_store)
            retrieved = retriever.retrieve(question, top_k=top_k)
        else:
            retrieved = vector_retriever.retrieve(question, top_k=top_k)

        prompt_builder = Prompt(system_prompt=SYSTEM_PROMPT)

        if not retrieved:
            # Chưa index hoặc không tìm thấy tài liệu phù hợp
            answer = (
                "Chưa tìm thấy thông tin phù hợp trong tài liệu của khóa học này. "
                "Vui lòng đảm bảo bạn đã tải lên tài liệu và thực hiện index tài liệu trước khi đặt câu hỏi."
            )
            return {
                "question": question,
                "answer": answer,
            }

        user_message = prompt_builder.build_user_message(question, retrieved)
        generator = GeminiGenerator()
        answer = generator.generate(
            system_prompt=prompt_builder.system_prompt,
            user_message=user_message,
        )

        return {
            "question": question,
            "answer": answer,
        }

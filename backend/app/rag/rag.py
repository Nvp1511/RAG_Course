import logging
import os
import re
from functools import lru_cache
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import Any
from uuid import uuid4

from chromadb.errors import InvalidArgumentError, InvalidDimensionException, NotFoundError
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.rag import index_store
from app.rag.embedders import BaseEmbedder, CloudflareEmbedder, GeminiEmbedder
from app.rag.generators import GeminiGenerator
from app.rag.loader import Loader
from app.rag.prompt import Prompt, SYSTEM_PROMPT
from app.rag.retrievers import HybridRetriever, VectorRetriever
from app.rag.retrievers.bm25store import BM25Store
from app.rag.splitter import Splitter
from app.rag.vectorstores.chroma import ChromaVectorStore, delete_collection
from app.models.document import Document
from app.storage import clear_r2_cache, download_from_r2, get_r2_cache_path, is_r2_configured

logger = logging.getLogger(__name__)

# Câu hỏi ngắn hoặc chứa từ tham chiếu thì mới cần nhờ LLM viết lại thành câu độc lập
SHORT_QUESTION_WORDS = 12
REFERENCE_MARKERS = (
    "nó", "này", "đó", "kia", "ấy", "đấy", "trên", "còn", "trước", "tiếp theo",
    "sau đó", "vừa rồi", "it", "this", "that", "they", "them", "these", "those",
)


def needs_reformulation(question: str) -> bool:
    """Câu hỏi dài và không có từ tham chiếu thường đã đủ ngữ cảnh: bỏ qua một lượt gọi LLM."""
    words = re.findall(r"\w+", question.lower())
    if len(words) <= SHORT_QUESTION_WORDS:
        return True
    padded = f" {' '.join(words)} "
    return any(f" {marker} " in padded for marker in REFERENCE_MARKERS)


@lru_cache(maxsize=2)
def _cloudflare_embedder(api_token: str, account_id: str, model: str | None) -> BaseEmbedder:
    return CloudflareEmbedder(model_name=model, api_token=api_token, account_id=account_id)


@lru_cache(maxsize=2)
def _gemini_embedder(api_key: str, model: str | None) -> BaseEmbedder:
    return GeminiEmbedder()


@lru_cache(maxsize=1)
def _local_embedder(model: str | None) -> BaseEmbedder:
    # Chỉ import torch & sentence-transformers khi người dùng chủ động đặt EMBEDDING_PROVIDER=local
    from app.rag.embedders.local import LocalEmbedder
    return LocalEmbedder(model)


def _embedder_id(embedder: BaseEmbedder) -> str:
    return getattr(embedder, "embed_id", None) or type(embedder).__name__


def get_default_embedder() -> BaseEmbedder:
    """
    Mặc định dùng CloudflareEmbedder (@cf/baai/bge-m3, vector size=1024).
    Có thể đặt EMBEDDING_PROVIDER=gemini hoặc EMBEDDING_PROVIDER=local nếu muốn chuyển đổi.
    """
    provider = os.environ.get("EMBEDDING_PROVIDER", "cloudflare").strip().lower()
    cf_token = os.environ.get("CF_API_TOKEN", "").strip()
    cf_account = (
        os.environ.get("CF_ACCOUNT_ID") or os.environ.get("R2_ACCOUNT_ID") or ""
    ).strip()
    gemini_key = os.environ.get("GEMINI_API_KEY", "").strip()

    if provider == "local":
        return _local_embedder(os.environ.get("LOCAL_EMBEDDING_MODEL"))

    if provider == "gemini":
        if gemini_key:
            return _gemini_embedder(gemini_key, os.environ.get("GEMINI_EMBEDDING_MODEL"))
        if cf_token and cf_account:
            return _cloudflare_embedder(cf_token, cf_account, os.environ.get("CF_EMBEDDING_MODEL"))
    else:
        if cf_token and cf_account:
            return _cloudflare_embedder(cf_token, cf_account, os.environ.get("CF_EMBEDDING_MODEL"))
        if gemini_key:
            return _gemini_embedder(gemini_key, os.environ.get("GEMINI_EMBEDDING_MODEL"))

    raise RuntimeError(
        "Không thể khởi tạo Embedder: Vui lòng cấu hình CF_API_TOKEN + CF_ACCOUNT_ID "
        "(hoặc GEMINI_API_KEY) trong file .env."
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

    def _read_document(self, loader: Loader, filepath: str) -> str:
        """Đọc nội dung một tài liệu. Trả về chuỗi rỗng nếu file thiếu, hỏng hoặc không có chữ."""
        if filepath.startswith("courses/"):
            if not is_r2_configured():
                # Lỗi cấu hình server, không phải file hỏng: dừng lại, giữ nguyên chỉ mục và trạng thái
                raise RuntimeError("Tài liệu được lưu trên R2 nhưng server chưa cấu hình R2.")
            cached_path = get_r2_cache_path(filepath)
            if cached_path is not None:
                return self._parse_file(loader, cached_path)
            try:
                content = download_from_r2(filepath)
            except FileNotFoundError:
                logger.warning("Không tìm thấy %s trên R2", filepath)
                return ""
            with TemporaryDirectory(prefix="rag-course-") as temp_dir:
                temp_path = Path(temp_dir) / f"document{Path(filepath).suffix}"
                temp_path.write_bytes(content)
                return self._parse_file(loader, temp_path)
        return self._parse_file(loader, Path(filepath))

    @staticmethod
    def _parse_file(loader: Loader, path: Path) -> str:
        # Một file hỏng không được làm hỏng lượt index của cả khóa học
        try:
            return loader.load_file(path)
        except Exception as err:
            logger.warning("Không đọc được tài liệu %s: %s", path, err)
            return ""

    def index_course(self, course_id: int, db: Session) -> dict[str, Any]:
        """
        Đọc tài liệu từ R2 hoặc thư mục local, chia nhỏ chunk, index vào ChromaDB và BM25Store,
        rồi cập nhật trạng thái từng tài liệu.

        Chỉ mục cũ vẫn phục vụ hỏi đáp cho tới khi chỉ mục mới sẵn sàng, và được giữ nguyên
        nếu lượt index thất bại. Không giữ kết nối DB trong lúc đọc file và gọi Gemini.
        """
        db.close()
        with index_store.index_lock(course_id):
            return self._index_course(course_id, db)

    def _load_reusable_chunks(
        self, course_id: int, current_embed_id: str
    ) -> dict[int, list[tuple[str, str, dict, list[float]]]]:
        """
        Tái sử dụng các chunk & vector của những tài liệu đã index trước đó nếu cùng mô hình embedding,
        giúp khi upload thêm file mới không phải gửi lại toàn bộ các file cũ lên Gemini (tránh chạm trần 30K TPM).
        """
        bm25 = index_store.load_bm25(course_id)
        if bm25 is None or bm25.embed_model != current_embed_id:
            return {}
        try:
            old_store = index_store.open_vector_store(course_id, bm25)
            ids, embeddings, documents, metadatas = old_store.get_all_with_embeddings()
        except Exception:
            return {}
        if not ids or len(embeddings) != len(ids):
            return {}

        by_doc: dict[int, list[tuple[str, str, dict, list[float]]]] = {}
        for cid, emb, doc, meta in zip(ids, embeddings, documents, metadatas):
            doc_id = meta.get("document_id")
            if doc_id is None:
                return {}
            by_doc.setdefault(int(doc_id), []).append((cid, doc, meta, emb))
        return by_doc

    def _index_course(self, course_id: int, db: Session) -> dict[str, Any]:
        rows = db.execute(
            select(Document.document_id, Document.filename, Document.filepath, Document.status)
            .where(Document.course_id == course_id)
            .order_by(Document.document_id)
        ).all()
        db.close()
        filepath_by_doc = {doc_id: fp for doc_id, _, fp, _ in rows}

        current_embed_id = _embedder_id(self.embedder) if rows else ""
        has_pending_docs = any(status != "indexed" for _, _, _, status in rows)
        reusable_by_doc = (
            self._load_reusable_chunks(course_id, current_embed_id) if has_pending_docs else {}
        )

        loader = Loader()
        splitter = Splitter(chunk_size=500, chunk_overlap=50)
        all_chunks: list[str] = []
        all_ids: list[str] = []
        all_metadatas: list[dict] = []
        all_embeddings: list[list[float] | None] = []
        new_chunk_indices: list[int] = []
        readable_ids: list[int] = []
        failed: dict[int, str] = {}

        for document_id, filename, filepath, status in rows:
            cached_entries = reusable_by_doc.get(document_id) if status == "indexed" else None
            if cached_entries:
                readable_ids.append(document_id)
                for cid, chunk, meta, emb in cached_entries:
                    all_ids.append(cid)
                    all_chunks.append(chunk)
                    all_metadatas.append(meta)
                    all_embeddings.append(emb)
                continue

            text = self._read_document(loader, filepath)
            chunks = [c.strip() for c in splitter.chunk_text(text) if c.strip()] if text else []
            if not chunks:
                failed[document_id] = filename
                continue
            readable_ids.append(document_id)
            for idx, chunk in enumerate(chunks):
                new_chunk_indices.append(len(all_chunks))
                all_chunks.append(chunk)
                # Theo document_id, vì một khóa học có thể có nhiều file trùng tên
                all_ids.append(f"course_{course_id}_doc_{document_id}_{idx}")
                all_metadatas.append({
                    "source": filename,
                    "full_path": filepath,
                    "course_id": course_id,
                    "document_id": document_id,
                    "chunk_index": idx,
                })
                all_embeddings.append(None)

        new_store: ChromaVectorStore | None = None
        collection_name = f"course_{course_id}_{uuid4().hex[:12]}"
        try:
            if all_chunks:
                if new_chunk_indices:
                    new_texts = [all_chunks[i] for i in new_chunk_indices]
                    new_embeddings = self.embedder.embed(new_texts, input_type="document")
                    if len(new_embeddings) != len(new_texts):
                        raise RuntimeError("Số embedding trả về không khớp số đoạn văn bản")
                    for pos, emb in zip(new_chunk_indices, new_embeddings):
                        all_embeddings[pos] = emb

                embeddings: list[list[float]] = [emb for emb in all_embeddings if emb is not None]
                expected_dim = getattr(self.embedder, "dimension", None) or len(embeddings[0])
                if len(embeddings[0]) != expected_dim:
                    raise RuntimeError(
                        f"Kích thước vector ({len(embeddings[0])}) không khớp cấu hình ({expected_dim})"
                    )
                new_store = ChromaVectorStore(
                    index_store.CHROMA_DIR,
                    collection_name,
                    create=True,
                    dimension=expected_dim,
                )
                new_store.add(
                    ids=all_ids,
                    embeddings=embeddings,
                    documents=all_chunks,
                    metadatas=all_metadatas,
                )

            with index_store.publish_lock(course_id):
                # Tài liệu (hoặc cả khóa học) có thể đã bị xóa trong lúc đang index
                existing = set(
                    db.scalars(
                        select(Document.document_id).where(Document.course_id == course_id)
                    )
                )
                removed = set(readable_ids) - existing
                if new_store is not None and removed:
                    new_store.delete_documents(removed)

                kept = [i for i, m in enumerate(all_metadatas) if m["document_id"] in existing]
                readable_ids = [d for d in readable_ids if d in existing]
                failed = {d: name for d, name in failed.items() if d in existing}

                for ids, status in ((readable_ids, "indexed"), (list(failed), "failed")):
                    if ids:
                        db.execute(
                            update(Document)
                            .where(Document.document_id.in_(ids))
                            .values(status=status)
                        )

                if kept:
                    bm25_store = BM25Store()
                    bm25_store.build(
                        ids=[all_ids[i] for i in kept],
                        documents=[all_chunks[i] for i in kept],
                        metadatas=[all_metadatas[i] for i in kept],
                    )
                    bm25_store.collection_name = collection_name
                    bm25_store.embed_model = current_embed_id
                    index_store.publish(course_id, bm25_store)
                else:
                    index_store.drop_index(course_id)
                new_store = None  # đã được công bố hoặc đã dọn
                db.commit()

            for doc_id in (*readable_ids, *failed):
                fp = filepath_by_doc.get(doc_id, "")
                if fp.startswith("courses/"):
                    clear_r2_cache(fp)
        except Exception:
            db.rollback()
            if new_store is not None:
                delete_collection(index_store.CHROMA_DIR, collection_name)
            raise

        if kept:
            message = "Index tài liệu khóa học thành công."
        elif failed:
            message = "Không trích xuất được đoạn văn bản nào từ tài liệu."
        else:
            message = "Khóa học chưa có tài liệu nào hoặc chưa có file hợp lệ."
        return {
            "course_id": course_id,
            "total_documents": len(readable_ids),
            "total_chunks": len(kept),
            "failed_files": list(failed.values()),
            "message": message,
        }

    def reformulate_query(
        self, question: str, chat_history: list[Any] | None = None
    ) -> str:
        """
        Dựa vào lịch sử hội thoại gần nhất, chuyển câu hỏi có thể chứa đại từ (nó, cái này...)
        thành câu hỏi độc lập (standalone query) để tìm kiếm chính xác trong vector store & BM25.
        """
        if not chat_history or not needs_reformulation(question):
            return question

        history_lines = []
        for msg in chat_history[-6:]:
            if isinstance(msg, dict):
                role_val = msg.get("role", "user")
                content_val = msg.get("content", "")
            else:
                role_val = getattr(msg, "role", "user")
                content_val = getattr(msg, "content", "")

            content_val = (content_val or "").strip()
            if not content_val:
                continue
            role_label = "Học viên" if role_val == "user" else "Trợ lý"
            if role_label == "Trợ lý" and len(content_val) > 250:
                content_val = content_val[:250] + "..."
            history_lines.append(f"{role_label}: {content_val}")

        if not history_lines:
            return question

        history_text = "\n".join(history_lines)
        prompt = (
            "Dựa vào lịch sử cuộc trò chuyện và câu hỏi mới nhất của học viên, "
            "hãy viết lại câu hỏi đó thành một câu hỏi độc lập, đầy đủ chủ ngữ và ngữ cảnh rõ ràng để tìm kiếm tài liệu môn học.\n\n"
            f"Lịch sử trò chuyện gần đây:\n{history_text}\n\n"
            f"Câu hỏi của học viên: {question}\n\n"
            "QUY TẮC:\n"
            "1. Chỉ trả về DUY NHẤT câu hỏi đã viết lại, không thêm bất kỳ lời dẫn hay giải thích nào.\n"
            "2. Nếu câu hỏi đã đầy đủ ngữ cảnh hoặc là câu chào hỏi, giữ nguyên câu hỏi.\n"
            "3. Tuyệt đối không trả lời câu hỏi, chỉ viết lại câu hỏi."
        )

        try:
            generator = GeminiGenerator()
            rewritten = generator.generate(
                system_prompt="Bạn là chuyên gia tinh chỉnh câu truy vấn tìm kiếm cho hệ thống RAG.",
                user_message=prompt,
            )
            rewritten = rewritten.strip().strip('"').strip("'")
            if rewritten and len(rewritten) > 2 and not rewritten.startswith("("):
                logger.info("Đã viết lại query từ '%s' -> '%s'", question, rewritten)
                return rewritten
        except Exception as err:
            logger.warning("Không thể viết lại truy vấn, sử dụng câu hỏi gốc: %s", err)

        return question

    def _retrieve(self, course_id: int, query: str, top_k: int) -> list[tuple[str, dict]]:
        current_embed_id = _embedder_id(self.embedder)
        # Gọi API embedding trước khi mở chỉ mục, để khoảng thời gian dùng chỉ mục là ngắn nhất
        query_embedding = self.embedder.embed([query], input_type="query")[0]

        bm25_store: BM25Store | None = None
        for _ in range(5):
            bm25_store = index_store.load_bm25(course_id)
            if (
                bm25_store is not None
                and bm25_store.embed_model is not None
                and bm25_store.embed_model != current_embed_id
            ):
                logger.warning(
                    "Khóa học %s được index bằng %s (hiện tại là %s); tạm dùng BM25 (vui lòng bấm Index lại).",
                    course_id, bm25_store.embed_model, current_embed_id,
                )
                return bm25_store.query(query, top_k)
            try:
                chroma_store = index_store.open_vector_store(course_id, bm25_store)
                retriever = VectorRetriever(self.embedder, chroma_store, query_embedding)
                if bm25_store is not None:
                    retriever = HybridRetriever(vector_retriever=retriever, bm25_store=bm25_store)
                return retriever.retrieve(query, top_k=top_k)
            except NotFoundError:
                continue  # chỉ mục vừa được thay bằng bản mới: đọc lại
            except (InvalidDimensionException, InvalidArgumentError):
                logger.warning(
                    "Khóa học %s có số chiều vector cũ không khớp với mô hình embedding hiện tại; "
                    "tạm dùng BM25 (vui lòng bấm Index lại khóa học).",
                    course_id,
                )
                break

        if bm25_store is None:
            return []  # khóa học chưa được index
        logger.warning("Khóa học %s thiếu collection Chroma, chỉ dùng BM25", course_id)
        return bm25_store.query(query, top_k)

    def ask(
        self,
        course_id: int,
        question: str,
        chat_history: list[Any] | None = None,
        top_k: int = 4,
    ) -> dict[str, Any]:
        """
        Nhận câu hỏi của người học, tìm kiếm tài liệu liên quan bằng Hybrid Search,
        tạo ngữ cảnh và gửi tới LLM Gemini để sinh câu trả lời.
        """
        search_query = self.reformulate_query(question, chat_history)

        retrieved = self._retrieve(course_id, search_query, top_k)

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

        user_message = prompt_builder.build_user_message(
            question=question,
            retrieved=retrieved,
            chat_history=chat_history,
        )
        generator = GeminiGenerator()
        answer = generator.generate(
            system_prompt=prompt_builder.system_prompt,
            user_message=user_message,
        )

        return {
            "question": question,
            "answer": answer,
        }

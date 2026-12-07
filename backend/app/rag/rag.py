import logging
import os
import re
import unicodedata
from collections.abc import Callable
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
from app.rag.retrievers.hybrid import _chunk_identity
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
GENERIC_SINGLE_STEMS = {
    "tailieu", "baigiang", "giaotrinh", "baitap", "chuong",
    "document", "documents", "lecture", "notes", "readme", "slides",
}
STRUCTURAL_STEM_RE = re.compile(
    r"^(chương|chuong|bài|bai|phần|phan|mục|muc|slide|tuần|tuan|buổi|buoi)\s+\d+$"
)
FILE_CUE_PREFIXES = ("file", "tệp", "tep", "tài liệu", "tai lieu", "nguồn", "nguon")


def has_reference_marker(question: str) -> bool:
    words = re.findall(r"\w+", unicodedata.normalize("NFC", question).lower())
    if not words:
        return False
    padded = f" {' '.join(words)} "
    return any(f" {marker} " in padded for marker in REFERENCE_MARKERS)


def needs_reformulation(question: str) -> bool:
    """Câu hỏi dài và không có từ tham chiếu thường đã đủ ngữ cảnh: bỏ qua một lượt gọi LLM."""
    words = re.findall(r"\w+", unicodedata.normalize("NFC", question).lower())
    if len(words) <= SHORT_QUESTION_WORDS:
        return True
    return has_reference_marker(question)


def find_mentioned_documents(
    question: str, metadatas: list[dict]
) -> tuple[set[int], set[int]]:
    """
    Đối chiếu câu hỏi với tên các tài liệu đã index trong khóa học (chuẩn hóa Unicode NFC/NFD).
    Trả về (strong_doc_ids, soft_doc_ids):
    - strong_doc_ids: người dùng nêu đích danh tên file (kèm đuôi .pdf/.docx, kèm từ 'file'/'tệp', hoặc tên riêng đặc trưng).
    - soft_doc_ids: tên file trùng nhãn cấu trúc chung (ví dụ 'Chương 1.docx' khi hỏi 'chương 1') -> ưu tiên lên đầu nhưng vẫn giữ ngữ cảnh chung.
    """
    if not question or not metadatas:
        return set(), set()

    q_nfc = unicodedata.normalize("NFC", question).lower()
    q_words = re.findall(r"[^\W_]+", q_nfc)
    if not q_words:
        return set(), set()
    q_tokens = f" {' '.join(q_words)} "

    seen_docs: dict[int, str] = {}
    for meta in metadatas:
        if not meta:
            continue
        doc_id = meta.get("document_id")
        source = meta.get("source")
        if doc_id is not None and source and int(doc_id) not in seen_docs:
            seen_docs[int(doc_id)] = str(source)

    strong: set[int] = set()
    soft: set[int] = set()

    for doc_id, raw_source in seen_docs.items():
        src_nfc = unicodedata.normalize("NFC", raw_source).strip().lower()
        stem_nfc = Path(src_nfc).stem.strip()
        ext_nfc = Path(src_nfc).suffix.lstrip(".").strip()
        stem_words = re.findall(r"[^\W_]+", stem_nfc)
        if not stem_words:
            continue
        stem_phrase = " ".join(stem_words)

        # 1. Nêu cả tên kèm phần mở rộng (ví dụ "CHƯƠNG-1.docx", "chương 1.docx", "a.txt")
        if ext_nfc and (
            re.search(rf"(?<![^\W_]){re.escape(src_nfc)}(?![^\W_])", q_nfc)
            or f" {stem_phrase} {ext_nfc} " in q_tokens
        ):
            strong.add(doc_id)
            continue

        # 2. Có từ chỉ định trực tiếp trước tên (ví dụ "file chương 1", "tệp project1")
        if len(stem_phrase) >= 2 and any(
            f" {prefix} {stem_phrase} " in q_tokens for prefix in FILE_CUE_PREFIXES
        ):
            strong.add(doc_id)
            continue

        # 3. Nhãn cấu trúc chung như "Chương 1", "Bài 2": ưu tiên mềm để không che khuất sách khác
        if STRUCTURAL_STEM_RE.match(stem_phrase):
            if f" {stem_phrase} " in q_tokens:
                soft.add(doc_id)
            continue

        # 4. Tên riêng đặc trưng không cần gõ đuôi file (ví dụ "THÀNH VIÊN 1", "PROJECT1")
        if len(stem_words) >= 2 and len(stem_phrase) >= 6:
            if f" {stem_phrase} " in q_tokens:
                strong.add(doc_id)
            continue

        if len(stem_words) == 1 and stem_phrase not in GENERIC_SINGLE_STEMS:
            has_letter_and_digit = any(ch.isalpha() for ch in stem_phrase) and any(
                ch.isdigit() for ch in stem_phrase
            )
            if ((len(stem_phrase) >= 5 and has_letter_and_digit) or len(stem_phrase) >= 8) and (
                f" {stem_phrase} " in q_tokens
            ):
                strong.add(doc_id)

    soft -= strong
    return strong, soft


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

    @staticmethod
    def _retrieve_with_priority(
        top_k: int,
        bm25_store: BM25Store | None,
        match_text: str,
        run_search: Callable[[int, set[int] | None], list[tuple[str, dict]]],
    ) -> list[tuple[str, dict]]:
        if bm25_store is None or not bm25_store.metadatas:
            return run_search(top_k, None)

        strong_ids, soft_ids = find_mentioned_documents(match_text, bm25_store.metadatas)

        def fetch_for_docs(doc_ids: set[int], limit: int) -> list[tuple[str, dict]]:
            if len(doc_ids) == 1:
                return run_search(limit, doc_ids)
            buckets = [run_search(limit, {did}) for did in sorted(doc_ids)]
            interleaved: list[tuple[str, dict]] = []
            seen: set[tuple] = set()
            round_idx = 0
            while len(interleaved) < limit:
                progressed = False
                for bucket in buckets:
                    if round_idx < len(bucket):
                        progressed = True
                        item = bucket[round_idx]
                        key = _chunk_identity(item[0], item[1])
                        if key not in seen:
                            seen.add(key)
                            interleaved.append(item)
                            if len(interleaved) >= limit:
                                break
                if not progressed:
                    break
                round_idx += 1
            return interleaved

        if strong_ids:
            focused = fetch_for_docs(strong_ids, top_k)
            if focused:
                return focused

        if soft_ids:
            priority_k = max(2, (top_k + 1) // 2)
            prioritized = fetch_for_docs(soft_ids, priority_k)
            general = run_search(top_k, None)
            merged: list[tuple[str, dict]] = []
            seen_keys: set[tuple] = set()
            for item in (*prioritized, *general):
                key = _chunk_identity(item[0], item[1])
                if key not in seen_keys:
                    seen_keys.add(key)
                    merged.append(item)
                    if len(merged) >= top_k:
                        break
            return merged

        return run_search(top_k, None)

    def _retrieve(
        self,
        course_id: int,
        query: str,
        top_k: int,
        original_question: str | None = None,
    ) -> list[tuple[str, dict]]:
        current_embed_id = _embedder_id(self.embedder)
        match_text = (
            query
            if not original_question or original_question == query
            else f"{original_question}\n{query}"
        )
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
                return self._retrieve_with_priority(
                    top_k,
                    bm25_store,
                    match_text,
                    lambda limit, doc_ids: bm25_store.query(query, limit, document_ids=doc_ids),
                )
            try:
                chroma_store = index_store.open_vector_store(course_id, bm25_store)
                vector_retriever = VectorRetriever(self.embedder, chroma_store, query_embedding)
                if bm25_store is not None:
                    hybrid = HybridRetriever(vector_retriever=vector_retriever, bm25_store=bm25_store)
                    return self._retrieve_with_priority(
                        top_k,
                        bm25_store,
                        match_text,
                        lambda limit, doc_ids: hybrid.retrieve(query, top_k=limit, document_ids=doc_ids),
                    )
                return vector_retriever.retrieve(query, top_k=top_k)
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
        return self._retrieve_with_priority(
            top_k,
            bm25_store,
            match_text,
            lambda limit, doc_ids: bm25_store.query(query, limit, document_ids=doc_ids),
        )

    def ask(
        self,
        course_id: int,
        question: str,
        chat_history: list[Any] | None = None,
        top_k: int = 6,
    ) -> dict[str, Any]:
        """
        Nhận câu hỏi của người học, tìm kiếm tài liệu liên quan bằng Hybrid Search,
        tạo ngữ cảnh và gửi tới LLM Gemini để sinh câu trả lời.
        """
        should_reformulate = bool(chat_history)
        if should_reformulate and not has_reference_marker(question):
            bm25_preview = index_store.load_bm25(course_id)
            if bm25_preview is not None:
                strong_ids, _ = find_mentioned_documents(question, bm25_preview.metadatas)
                if strong_ids:
                    # Người dùng đã nêu đích danh tên tệp mới, không để lịch sử chat cũ viết đè chủ đề
                    should_reformulate = False

        search_query = (
            self.reformulate_query(question, chat_history)
            if should_reformulate
            else question
        )

        retrieved = self._retrieve(
            course_id,
            search_query,
            top_k,
            original_question=question,
        )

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

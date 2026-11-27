"""
Quản lý chỉ mục tìm kiếm của từng khóa học.

Mỗi lần index tạo một collection Chroma mới; file BM25 ghi lại tên collection đang dùng.
Thay file BM25 (một thao tác nguyên tử) là lúc chuyển sang chỉ mục mới, nên người đang hỏi
luôn thấy trọn vẹn bản cũ hoặc bản mới.

Các khóa bên dưới chỉ có tác dụng trong một tiến trình.
"""
import logging
import re
import threading
from pathlib import Path

from chromadb.errors import NotFoundError

from app.rag.retrievers.bm25store import BM25Store
from app.rag.vectorstores.chroma import (
    ChromaVectorStore,
    delete_collection,
    list_collection_names,
)

logger = logging.getLogger(__name__)

CHROMA_DIR = Path("chroma_db")
BM25_DIR = Path("bm25_data")

_index_locks: dict[int, threading.Lock] = {}
_publish_locks: dict[int, threading.Lock] = {}


def index_lock(course_id: int) -> threading.Lock:
    """Giữ suốt một lượt index: mỗi khóa học chỉ index một lượt tại một thời điểm."""
    return _index_locks.setdefault(course_id, threading.Lock())


def publish_lock(course_id: int) -> threading.Lock:
    """
    Giữ trong thời gian ngắn khi chuyển chỉ mục hoặc xóa tài liệu/khóa học, để lượt index
    đang chạy không đưa nội dung vừa xóa trở lại. Phải trả kết nối DB trước khi chờ khóa này.
    """
    return _publish_locks.setdefault(course_id, threading.Lock())


def bm25_path(course_id: int) -> Path:
    return BM25_DIR / f"course_{course_id}.pkl"


def stored_name(path: str) -> str:
    """Tên file lưu trữ (uuid_tên gốc) từ đường dẫn kiểu POSIX hoặc Windows."""
    return re.split(r"[\\/]", path)[-1]


def load_bm25(course_id: int) -> BM25Store | None:
    store = BM25Store()
    return store if store.load(bm25_path(course_id)) else None


def active_collection(course_id: int, bm25: BM25Store | None) -> str:
    if bm25 is not None and bm25.collection_name:
        return bm25.collection_name
    return f"course_{course_id}"  # tên cố định của phiên bản cũ


def open_vector_store(course_id: int, bm25: BM25Store | None) -> ChromaVectorStore:
    return ChromaVectorStore(CHROMA_DIR, active_collection(course_id, bm25))


def publish(course_id: int, bm25: BM25Store) -> None:
    """Chuyển khóa học sang chỉ mục mới và dọn collection cũ. Gọi khi đang giữ publish_lock."""
    previous = active_collection(course_id, load_bm25(course_id))
    bm25.save(bm25_path(course_id))
    if previous != bm25.collection_name:
        try:
            delete_collection(CHROMA_DIR, previous)
        except Exception:
            # Chỉ mục mới đã có hiệu lực; bản cũ sót lại chỉ tốn dung lượng
            logger.exception("Không dọn được collection cũ %s", previous)


def drop_index(course_id: int) -> None:
    """Xóa toàn bộ chỉ mục của khóa học. Gọi khi đang giữ publish_lock."""
    BM25Store.remove(bm25_path(course_id))
    legacy_name = f"course_{course_id}"
    for name in list_collection_names(CHROMA_DIR):
        if name == legacy_name or name.startswith(f"{legacy_name}_"):
            delete_collection(CHROMA_DIR, name)


def remove_document(course_id: int, document_id: int, filepath: str) -> None:
    """
    Gỡ các đoạn của một tài liệu khỏi chỉ mục, không cần gọi Gemini.
    Gọi khi đang giữ publish_lock. Chạy lại nhiều lần vẫn an toàn.
    """
    name = stored_name(filepath)

    def belongs(meta: dict) -> bool:
        if "document_id" in meta:
            return meta["document_id"] == document_id
        # Chỉ mục của phiên bản cũ chưa có document_id
        return stored_name(meta.get("full_path", "")) == name

    bm25 = load_bm25(course_id)
    try:
        open_vector_store(course_id, bm25).delete_where(belongs)
    except NotFoundError:
        pass

    if bm25 is None:
        return
    kept = [i for i, meta in enumerate(bm25.metadatas) if not belongs(meta)]
    if not kept:
        drop_index(course_id)
        return
    bm25.build(
        ids=[bm25.ids[i] for i in kept],
        documents=[bm25.documents[i] for i in kept],
        metadatas=[bm25.metadatas[i] for i in kept],
    )
    bm25.save(bm25_path(course_id))

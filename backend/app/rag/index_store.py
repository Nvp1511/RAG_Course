"""
Quản lý chỉ mục tìm kiếm của từng khóa học.

Mỗi lần index tạo một collection Chroma mới; file BM25 ghi lại tên collection đang dùng.
Thay file BM25 (một thao tác nguyên tử) là lúc chuyển sang chỉ mục mới, nên người đang hỏi
luôn thấy trọn vẹn bản cũ hoặc bản mới.

Các khóa bên dưới dùng được giữa các luồng lẫn giữa các tiến trình (file lock trong
BM25_DIR/locks), nên chạy nhiều worker vẫn an toàn khi dùng chung thư mục dữ liệu.
"""
import logging
import re
import threading
import weakref
from collections import OrderedDict
from pathlib import Path

from chromadb.errors import NotFoundError
from filelock import FileLock

from app.rag.retrievers.bm25store import BM25Store
from app.rag.vectorstores.chroma import (
    ChromaVectorStore,
    delete_collection,
    list_collection_names,
)

logger = logging.getLogger(__name__)

CHROMA_DIR = Path("chroma_db")
BM25_DIR = Path("bm25_data")

BM25_CACHE_SIZE = 32


class CourseLock:
    """Khóa loại trừ lẫn nhau giữa các luồng (threading.Lock) và các tiến trình (FileLock)."""

    def __init__(self, path: Path):
        self._thread_lock = threading.Lock()
        self._file_lock = FileLock(str(path))

    def __enter__(self) -> "CourseLock":
        self._thread_lock.acquire()
        try:
            self._file_lock.acquire()
        except BaseException:
            self._thread_lock.release()
            raise
        return self

    def __exit__(self, *exc_info) -> None:
        try:
            self._file_lock.release()
        finally:
            self._thread_lock.release()


# Chỉ giữ tham chiếu yếu: khóa không còn ai dùng sẽ tự được giải phóng, dict không phình mãi.
_locks: "weakref.WeakValueDictionary[tuple, CourseLock]" = weakref.WeakValueDictionary()
_locks_guard = threading.Lock()


def _course_lock(kind: str, course_id: int) -> CourseLock:
    key = (kind, course_id, str(BM25_DIR))
    with _locks_guard:
        lock = _locks.get(key)
        if lock is None:
            lock_dir = BM25_DIR / "locks"
            lock_dir.mkdir(parents=True, exist_ok=True)
            lock = CourseLock(lock_dir / f"course_{course_id}.{kind}.lock")
            _locks[key] = lock
        return lock


def index_lock(course_id: int) -> CourseLock:
    """Giữ suốt một lượt index: mỗi khóa học chỉ index một lượt tại một thời điểm."""
    return _course_lock("index", course_id)


def publish_lock(course_id: int) -> CourseLock:
    """
    Giữ trong thời gian ngắn khi chuyển chỉ mục hoặc xóa tài liệu/khóa học, để lượt index
    đang chạy không đưa nội dung vừa xóa trở lại. Phải trả kết nối DB trước khi chờ khóa này.
    """
    return _course_lock("publish", course_id)


def bm25_path(course_id: int) -> Path:
    return BM25_DIR / f"course_{course_id}.pkl"


def stored_name(path: str) -> str:
    """Tên file lưu trữ (uuid_tên gốc) từ đường dẫn kiểu POSIX hoặc Windows."""
    return re.split(r"[\\/]", path)[-1]


# Cache BM25 theo dấu vết của file: file được thay mới (os.replace) thì inode/mtime đổi
# và bản cache tự bị bỏ. Đối tượng trong cache chỉ được đọc, không được sửa.
_bm25_cache: "OrderedDict[Path, tuple[tuple, BM25Store]]" = OrderedDict()
_bm25_cache_guard = threading.Lock()


def _evict_bm25(path: Path) -> None:
    with _bm25_cache_guard:
        _bm25_cache.pop(path, None)


def load_bm25(course_id: int, use_cache: bool = True) -> BM25Store | None:
    """
    Đọc chỉ mục BM25 của khóa học. Với use_cache=True, kết quả có thể dùng chung giữa các
    request nên chỉ được đọc; ai cần sửa rồi ghi lại phải gọi với use_cache=False.
    """
    path = bm25_path(course_id)
    try:
        stat = path.stat()
    except FileNotFoundError:
        _evict_bm25(path)
        return None
    stamp = (stat.st_ino, stat.st_mtime_ns, stat.st_size)

    if use_cache:
        with _bm25_cache_guard:
            entry = _bm25_cache.get(path)
            if entry is not None and entry[0] == stamp:
                _bm25_cache.move_to_end(path)
                return entry[1]

    store = BM25Store()
    if not store.load(path):
        _evict_bm25(path)
        return None

    if use_cache:
        with _bm25_cache_guard:
            _bm25_cache[path] = (stamp, store)
            _bm25_cache.move_to_end(path)
            while len(_bm25_cache) > BM25_CACHE_SIZE:
                _bm25_cache.popitem(last=False)
    return store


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
    _evict_bm25(bm25_path(course_id))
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

    # Không dùng cache: phần dưới sửa đối tượng này rồi ghi lại
    bm25 = load_bm25(course_id, use_cache=False)
    try:
        store = open_vector_store(course_id, bm25)
        if bm25 is not None and all("document_id" in meta for meta in bm25.metadatas):
            store.delete_documents({document_id})  # Chroma tự lọc, không phải tải mọi metadata
        else:
            store.delete_where(belongs)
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

from collections import OrderedDict
import logging
import threading

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, status
from sqlalchemy import select, update
from sqlalchemy.orm import Session, sessionmaker

from app.api.auth import get_current_user
from app.api.courses import get_owned_course
from app.database import SessionLocal, get_db
from app.models.document import Document
from app.models.user import User
from app.rag.rag import CourseRAG
from app.schemas.qa import AskRequest, AskResponse, IndexResponse

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/courses", tags=["qa"])

_MAX_TRACKED_DOC_ERRORS = 512
_jobs_guard = threading.Lock()
_running_courses: set[int] = set()
_rerun_courses: set[int] = set()
_doc_index_errors: "OrderedDict[int, str]" = OrderedDict()


def get_doc_index_error(document_id: int) -> str | None:
    with _jobs_guard:
        return _doc_index_errors.get(document_id)


def clear_doc_index_errors(document_ids: list[int] | set[int]) -> None:
    if not document_ids:
        return
    with _jobs_guard:
        for doc_id in document_ids:
            _doc_index_errors.pop(doc_id, None)


def _record_doc_index_errors(document_ids: list[int], error_text: str) -> None:
    if not document_ids:
        return
    with _jobs_guard:
        for doc_id in document_ids:
            _doc_index_errors[doc_id] = error_text
            _doc_index_errors.move_to_end(doc_id)
        while len(_doc_index_errors) > _MAX_TRACKED_DOC_ERRORS:
            _doc_index_errors.popitem(last=False)


def reset_stuck_indexing_documents(session_factory: sessionmaker = SessionLocal) -> int:
    """Đưa các tài liệu bị kẹt ở trạng thái 'indexing' (do server khởi động lại) về 'uploaded'."""
    with session_factory() as db:
        result = db.execute(
            update(Document)
            .where(Document.status == "indexing")
            .values(status="uploaded")
        )
        db.commit()
        return int(result.rowcount or 0)


def _run_course_index_job(course_id: int, session_factory: sessionmaker) -> None:
    """
    Chạy index khóa học ở nền bằng session riêng.
    Nếu trong lúc đang chạy có thêm yêu cầu index mới cho cùng khóa học, tự chạy bồi thêm một lượt.
    Nếu gặp ngoại lệ (thiếu cấu hình, hết hạn mức AI...), chuyển các tài liệu đang 'indexing' sang 'failed'
    để giao diện dừng chờ và cho phép người dùng bấm chuẩn bị lại.
    """
    try:
        while True:
            with _jobs_guard:
                _rerun_courses.discard(course_id)

            try:
                with session_factory() as job_db:
                    result = CourseRAG().index_course(course_id=course_id, db=job_db)
                logger.info(
                    "Index nền khóa học %s hoàn tất (%s tài liệu, %s đoạn).",
                    course_id,
                    result.get("total_documents", 0),
                    result.get("total_chunks", 0),
                )
            except Exception as err:
                logger.exception("Lỗi khi index nền khóa học %s: %s", course_id, err)
                try:
                    with session_factory() as err_db:
                        stuck_ids = list(
                            err_db.scalars(
                                select(Document.document_id).where(
                                    Document.course_id == course_id,
                                    Document.status == "indexing",
                                )
                            )
                        )
                        if stuck_ids:
                            err_db.execute(
                                update(Document)
                                .where(Document.document_id.in_(stuck_ids))
                                .values(status="failed")
                            )
                            err_db.commit()
                            _record_doc_index_errors(stuck_ids, f"Lỗi khi index tài liệu: {err}")
                except Exception:
                    logger.exception(
                        "Không thể cập nhật trạng thái failed sau lỗi index cho khóa học %s",
                        course_id,
                    )

            with _jobs_guard:
                if course_id in _rerun_courses:
                    continue
                _running_courses.discard(course_id)
                break
    finally:
        with _jobs_guard:
            _running_courses.discard(course_id)
            _rerun_courses.discard(course_id)


@router.post("/{course_id}/ask", response_model=AskResponse)
def ask_question(
    course_id: int,
    data: AskRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Đặt câu hỏi về nội dung tài liệu của khóa học.
    Hệ thống sử dụng Hybrid Search (ChromaDB + BM25) để trích xuất ngữ cảnh và Gemini để trả lời.
    """
    # 1. Kiểm tra quyền sở hữu khóa học
    get_owned_course(course_id, current_user.id, db)

    # 2. Chuẩn bị lịch sử trò chuyện nếu có
    history = None
    if data.chat_history:
        history = [item.model_dump() for item in data.chat_history]

    # 3. Thực hiện truy vấn RAG (trả kết nối DB trước, vì chờ Gemini có thể rất lâu)
    db.close()
    rag = CourseRAG()
    try:
        result = rag.ask(
            course_id=course_id,
            question=data.question,
            chat_history=history,
            top_k=data.top_k,
        )
        return result
    except RuntimeError as err:
        logger.error("Lỗi cấu hình RAG: %s", err)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(err),
        ) from err
    except Exception as err:
        logger.exception("Lỗi không mong muốn khi sinh câu trả lời RAG: %s", err)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Lỗi khi xử lý câu hỏi: {err}",
        ) from err


@router.post(
    "/{course_id}/index",
    response_model=IndexResponse,
    status_code=status.HTTP_202_ACCEPTED,
)
def index_course_documents(
    course_id: int,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Kích hoạt quá trình nạp và đánh chỉ mục (indexing) tài liệu của khóa học ở nền.
    Trả về 202 ngay để không bị cổng kết nối (Cloudflare / reverse proxy) cắt kết nối với file lớn;
    giao diện theo dõi tiến trình qua trạng thái từng tài liệu.
    """
    get_owned_course(course_id, current_user.id, db)

    pending_ids = list(
        db.scalars(
            select(Document.document_id).where(
                Document.course_id == course_id,
                Document.status != "indexed",
            )
        )
    )
    if pending_ids:
        db.execute(
            update(Document)
            .where(Document.document_id.in_(pending_ids))
            .values(status="indexing")
        )
        db.commit()
        clear_doc_index_errors(pending_ids)

    bind = db.get_bind()
    session_factory = (
        SessionLocal
        if bind is SessionLocal.kw.get("bind")
        else sessionmaker(bind=bind, autoflush=False, autocommit=False)
    )

    should_spawn = False
    with _jobs_guard:
        if course_id in _running_courses:
            _rerun_courses.add(course_id)
        else:
            _running_courses.add(course_id)
            should_spawn = True

    if should_spawn:
        background_tasks.add_task(_run_course_index_job, course_id, session_factory)

    return IndexResponse(
        status="indexing",
        course_id=course_id,
        message="Đang chuẩn bị tài liệu khóa học.",
    )

import logging
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.api.auth import get_current_user
from app.api.courses import get_owned_course
from app.database import get_db
from app.models.user import User
from app.rag.rag import CourseRAG
from app.schemas.qa import AskRequest, AskResponse, IndexResponse

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/courses", tags=["qa"])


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


@router.post("/{course_id}/index", response_model=IndexResponse)
def index_course_documents(
    course_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Kích hoạt quá trình nạp và đánh chỉ mục (indexing) toàn bộ tài liệu của khóa học.
    Dữ liệu sẽ được lưu vào ChromaDB và BM25Store để phục vụ việc hỏi đáp.
    """
    get_owned_course(course_id, current_user.id, db)

    rag = CourseRAG()
    try:
        return rag.index_course(course_id=course_id, db=db)
    except RuntimeError as err:
        logger.error("Lỗi cấu hình Embedder: %s", err)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(err),
        ) from err
    except Exception as err:
        logger.exception("Lỗi khi index tài liệu khóa học: %s", err)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Lỗi khi index tài liệu: {err}",
        ) from err

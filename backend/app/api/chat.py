import logging
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from sqlalchemy.orm.exc import StaleDataError

from app.api.auth import get_current_user
from app.api.courses import get_owned_course
from app.database import get_db
from app.models.chat import ChatMessage, ChatSession
from app.models.course import Course
from app.models.user import User
from app.rag.rag import CourseRAG
from app.schemas.chat import (
    ChatMessageResponse,
    ChatSessionCreate,
    ChatSessionResponse,
    SendMessageRequest,
    SendMessageResponse,
)

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/courses", tags=["chat"])


def get_owned_chat(
    chat_id: int,
    course_id: int,
    user_id: int,
    db: Session,
) -> ChatSession:
    chat = db.scalar(
        select(ChatSession)
        .join(Course, ChatSession.course_id == Course.course_id)
        .where(
            ChatSession.id == chat_id,
            ChatSession.course_id == course_id,
            ChatSession.user_id == user_id,
            Course.user_id == user_id,
        )
    )
    if chat is None:
        raise HTTPException(status_code=404, detail="Chat session not found")
    return chat


@router.post(
    "/{course_id}/chats",
    response_model=ChatSessionResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_chat_session(
    course_id: int,
    data: ChatSessionCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    get_owned_course(course_id, current_user.id, db)

    chat = ChatSession(
        user_id=current_user.id,
        course_id=course_id,
        title=data.title or "Cuộc trò chuyện mới",
    )
    db.add(chat)
    db.commit()
    db.refresh(chat)
    return chat


@router.get(
    "/{course_id}/chats",
    response_model=list[ChatSessionResponse],
)
def list_chat_sessions(
    course_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    get_owned_course(course_id, current_user.id, db)
    return db.scalars(
        select(ChatSession)
        .where(
            ChatSession.course_id == course_id,
            ChatSession.user_id == current_user.id,
        )
        .order_by(ChatSession.updated_at.desc())
    ).all()


@router.get(
    "/{course_id}/chats/{chat_id}/messages",
    response_model=list[ChatMessageResponse],
)
def list_chat_messages(
    course_id: int,
    chat_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    chat = get_owned_chat(chat_id, course_id, current_user.id, db)
    return db.scalars(
        select(ChatMessage)
        .where(ChatMessage.session_id == chat.id)
        .order_by(ChatMessage.created_at.asc(), ChatMessage.id.asc())
    ).all()


@router.post(
    "/{course_id}/chats/{chat_id}/messages",
    response_model=SendMessageResponse,
)
def send_chat_message(
    course_id: int,
    chat_id: int,
    data: SendMessageRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    user_id = current_user.id
    chat = get_owned_chat(chat_id, course_id, user_id, db)

    # Lấy lịch sử hội thoại gần nhất trước câu hỏi này (tối đa 6 tin nhắn gần nhất)
    recent_messages = db.scalars(
        select(ChatMessage)
        .where(ChatMessage.session_id == chat.id)
        .order_by(ChatMessage.created_at.desc(), ChatMessage.id.desc())
        .limit(6)
    ).all()
    chat_history = [
        {"role": msg.role, "content": msg.content}
        for msg in reversed(recent_messages)
    ]

    user_message = ChatMessage(
        session_id=chat.id,
        role="user",
        content=data.question,
    )
    db.add(user_message)
    db.commit()
    user_message_response = ChatMessageResponse.model_validate(user_message)

    # Trả kết nối DB trước khi chờ Gemini, nếu không vài người hỏi cùng lúc sẽ làm cạn pool
    db.close()

    try:
        result = CourseRAG().ask(
            course_id=course_id,
            question=data.question,
            chat_history=chat_history,
            top_k=data.top_k,
        )
        answer = result.get("answer")
        if not answer:
            raise RuntimeError("RAG không trả về câu trả lời")
    except RuntimeError as err:
        logger.error("Lỗi cấu hình hoặc xử lý RAG: %s", err)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Dịch vụ hỏi đáp hiện chưa sẵn sàng",
        ) from err
    except Exception as err:
        logger.exception("Lỗi khi xử lý tin nhắn chat: %s", err)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Không thể xử lý câu hỏi lúc này",
        ) from err

    # Cuộc trò chuyện có thể đã bị xóa trong lúc chờ câu trả lời
    chat = get_owned_chat(chat_id, course_id, user_id, db)
    assistant_message = ChatMessage(
        session_id=chat.id,
        role="assistant",
        content=answer,
    )
    if chat.title == "Cuộc trò chuyện mới":
        clean_title = data.question.strip().replace("\n", " ")
        chat.title = clean_title[:40] + ("..." if len(clean_title) > 40 else "")
    chat.updated_at = datetime.now(timezone.utc)
    db.add(assistant_message)
    try:
        db.commit()
    except (IntegrityError, StaleDataError) as err:
        db.rollback()
        raise HTTPException(status_code=404, detail="Chat session not found") from err
    db.refresh(assistant_message)

    return SendMessageResponse(
        user_message=user_message_response,
        assistant_message=assistant_message,
    )


@router.delete("/{course_id}/chats/{chat_id}")
def delete_chat_session(
    course_id: int,
    chat_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    chat = get_owned_chat(chat_id, course_id, current_user.id, db)
    db.delete(chat)
    db.commit()
    return {"message": "Chat deleted"}
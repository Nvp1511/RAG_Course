from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.auth import get_current_user
from app.database import get_db
from app.models.chat import ChatSession
from app.models.course import Course
from app.models.document import Document
from app.models.user import User
from app.schemas.course import CourseCreate, CourseResponse, CourseUpdate
from app.rag.rag import CHROMA_DIR, BM25_DIR
from app.rag.vectorstores.chroma import ChromaVectorStore
from app.storage import delete_from_r2, is_r2_configured

router = APIRouter(prefix="/courses", tags=["courses"])


@router.post("", response_model=CourseResponse)
def create_course(
    data: CourseCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    course = Course(**data.model_dump(), user_id=current_user.id)
    db.add(course)
    db.commit()
    db.refresh(course)
    return course


@router.get("", response_model=list[CourseResponse])
def list_courses(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return db.scalars(select(Course).where(Course.user_id == current_user.id)).all()


def get_owned_course(course_id: int, user_id: int, db: Session) -> Course:
    course = db.scalar(
        select(Course).where(
            Course.course_id == course_id,
            Course.user_id == user_id,
        )
    )
    if course is None:
        raise HTTPException(status_code=404, detail="Course not found")
    return course


@router.get("/{course_id}", response_model=CourseResponse)
def get_course(
    course_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return get_owned_course(course_id, current_user.id, db)


@router.put("/{course_id}", response_model=CourseResponse)
def update_course(
    course_id: int,
    data: CourseUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    course = get_owned_course(course_id, current_user.id, db)

    for key, value in data.model_dump(exclude_unset=True).items():
        setattr(course, key, value)

    db.commit()
    db.refresh(course)
    return course


@router.delete("/{course_id}")
def delete_course(
    course_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    course = get_owned_course(course_id, current_user.id, db)

    documents = db.scalars(
        select(Document).where(Document.course_id == course_id)
    ).all()
    for document in documents:
        if is_r2_configured() and document.filepath.startswith("courses/"):
            delete_from_r2(document.filepath)
        else:
            path = Path(document.filepath)
            if path.exists():
                path.unlink()

    # Xóa chat sessions (và cascade xóa chat messages) trước khi xóa course
    chat_sessions = db.scalars(
        select(ChatSession).where(ChatSession.course_id == course_id)
    ).all()
    for session in chat_sessions:
        db.delete(session)

    db.delete(course)
    db.commit()

    try:
        store = ChromaVectorStore(
            db_dir=str(CHROMA_DIR),
            collection_name=f"course_{course_id}",
        )
        store.client.delete_collection(f"course_{course_id}")
    except Exception:
        pass
    bm25_file = BM25_DIR / f"course_{course_id}.pkl"
    if bm25_file.exists():
        bm25_file.unlink()

    return {"message": "Course deleted"}

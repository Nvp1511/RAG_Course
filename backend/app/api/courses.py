from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.auth import get_current_user
from app.database import get_db
from app.models.course import Course
from app.models.user import User
from app.schemas.course import CourseCreate, CourseResponse, CourseUpdate
from app.rag import index_store
from app.storage import delete_stored_file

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
    user_id = current_user.id
    get_owned_course(course_id, user_id, db)
    db.close()

    with index_store.publish_lock(course_id):
        course = get_owned_course(course_id, user_id, db)
        # Khóa hàng để không ai thêm chat/tài liệu vào khóa học đang bị xóa
        db.refresh(course, with_for_update=True)
        filepaths = [document.filepath for document in course.documents]
        index_store.drop_index(course_id)
        db.delete(course)  # xóa kèm tài liệu, phiên chat và tin nhắn
        db.commit()

    # Chỉ xóa file gốc sau khi DB đã xóa thành công
    for filepath in filepaths:
        delete_stored_file(filepath)

    return {"message": "Course deleted"}

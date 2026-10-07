from pathlib import Path
from uuid import uuid4

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.auth import get_current_user
from app.api.courses import get_owned_course
from app.database import get_db
from app.models.course import Course
from app.models.document import Document
from app.models.user import User
from app.schemas.document import DocumentResponse

router = APIRouter(prefix="/courses", tags=["documents"])

UPLOAD_DIR = Path("uploads")
ALLOWED_TYPES = {
    "application/pdf",
    "text/plain",
    "text/markdown",
}


def get_owned_document(file_id: int, user_id: int, db: Session) -> Document:
    document = db.scalar(
        select(Document)
        .join(Course, Document.course_id == Course.course_id)
        .where(
            Document.document_id == file_id,
            Course.user_id == user_id,
        )
    )
    if document is None:
        raise HTTPException(status_code=404, detail="File not found")
    return document


@router.post("/{course_id}/files", response_model=DocumentResponse)
def upload_file(
    course_id: int,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    course = get_owned_course(course_id, current_user.id, db)

    if file.content_type not in ALLOWED_TYPES:
        raise HTTPException(status_code=400, detail="Unsupported file type")

    course_dir = UPLOAD_DIR / "courses" / str(course_id)
    course_dir.mkdir(parents=True, exist_ok=True)

    stored_name = f"{uuid4()}_{file.filename}"
    file_path = course_dir / stored_name

    content = file.file.read()
    file_path.write_bytes(content)

    document = Document(
        course_id=course.course_id,
        filename=file.filename or stored_name,
        filepath=str(file_path),
        status="uploaded",
    )

    db.add(document)
    db.commit()
    db.refresh(document)
    return document


@router.get("/{course_id}/files", response_model=list[DocumentResponse])
def list_files(
    course_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    get_owned_course(course_id, current_user.id, db)
    files = db.scalars(select(Document).where(Document.course_id == course_id)).all()
    return files


@router.get("/files/{file_id}/download")
def download_file(
    file_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    document = get_owned_document(file_id, current_user.id, db)

    path = Path(document.filepath)
    if not path.exists():
        raise HTTPException(status_code=404, detail="File not found on disk")

    return FileResponse(path, filename=document.filename)


@router.delete("/files/{file_id}")
def delete_file(
    file_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    document = get_owned_document(file_id, current_user.id, db)

    path = Path(document.filepath)
    if path.exists():
        path.unlink()

    db.delete(document)
    db.commit()
    return {"message": "File deleted"}

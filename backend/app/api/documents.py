from io import BytesIO
from pathlib import Path
from uuid import uuid4

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from fastapi.responses import FileResponse, StreamingResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.auth import get_current_user
from app.api.courses import get_owned_course
from app.api.qa import clear_doc_index_errors, get_doc_index_error
from app.database import get_db
from app.models.course import Course
from app.models.document import Document
from app.models.user import User
from app.schemas.document import DocumentResponse

from app.rag import index_store
from app.storage import (
    delete_stored_file,
    download_from_r2,
    is_r2_configured,
    upload_to_r2,
    write_r2_cache,
)

router = APIRouter(prefix="/courses", tags=["documents"])

UPLOAD_DIR = Path("uploads")
MAX_FILE_SIZE = 10 * 1024 * 1024
READ_CHUNK_SIZE = 1024 * 1024
ALLOWED_EXTENSIONS = {
    ".pdf", ".txt", ".md", ".docx", ".pptx", ".xlsx", ".png", ".jpg", ".jpeg"
}


def _has_valid_file_signature(extension: str, content: bytes) -> bool:
    if extension == ".pdf":
        return content.startswith(b"%PDF-")
    if extension in {".docx", ".pptx", ".xlsx"}:
        return content.startswith(b"PK")
    if extension == ".png":
        return content.startswith(b"\x89PNG\r\n\x1a\n")
    if extension in {".jpg", ".jpeg"}:
        return content.startswith(b"\xff\xd8\xff")
    if extension in {".txt", ".md"}:
        if b"\x00" in content:
            return False
        try:
            content.decode("utf-8")
        except UnicodeDecodeError:
            return False
    return True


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

    original_name = Path(file.filename or "uploaded_file").name
    extension = Path(original_name).suffix.lower()

    if extension not in ALLOWED_EXTENSIONS:
        raise HTTPException(status_code=400, detail="Unsupported file type")

    content = bytearray()
    while chunk := file.file.read(READ_CHUNK_SIZE):
        content.extend(chunk)
        if len(content) > MAX_FILE_SIZE:
            raise HTTPException(
                status_code=413,
                detail="File quá lớn. Dung lượng tối đa là 10 MB",
            )

    content = bytes(content)
    if not _has_valid_file_signature(extension, content):
        raise HTTPException(status_code=400, detail="Invalid file content")

    stored_name = f"{uuid4()}_{original_name}"
    if is_r2_configured():
        object_key = f"courses/{course_id}/{stored_name}"
        upload_to_r2(
            object_key,
            content,
            file.content_type or "application/octet-stream",
        )
        write_r2_cache(object_key, content)
        filepath = object_key
    else:
        course_dir = UPLOAD_DIR / "courses" / str(course_id)
        course_dir.mkdir(parents=True, exist_ok=True)
        file_path = course_dir / stored_name
        file_path.write_bytes(content)
        filepath = str(file_path)

    document = Document(
        course_id=course.course_id,
        filename=original_name,
        filepath=filepath,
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
    files = db.scalars(
        select(Document)
        .where(Document.course_id == course_id)
        .order_by(Document.document_id)
    ).all()
    for doc in files:
        if doc.status == "failed":
            doc.error = get_doc_index_error(doc.document_id)
    return files


@router.get("/files/{file_id}/download")
def download_file(
    file_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    document = get_owned_document(file_id, current_user.id, db)

    if is_r2_configured() and document.filepath.startswith("courses/"):
        try:
            content = download_from_r2(document.filepath)
        except Exception as err:
            raise HTTPException(
                status_code=404,
                detail="File not found in R2",
            ) from err

        return StreamingResponse(
            BytesIO(content),
            media_type="application/octet-stream",
            headers={
                "Content-Disposition": f'attachment; filename="{document.filename}"'
            },
        )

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
    user_id = current_user.id
    course_id = get_owned_document(file_id, user_id, db).course_id
    db.close()

    # Gỡ khỏi chỉ mục trước khi xóa bản ghi: nếu gỡ lỗi thì chưa mất gì và có thể thử lại
    with index_store.publish_lock(course_id):
        document = get_owned_document(file_id, user_id, db)
        filepath = document.filepath
        index_store.remove_document(course_id, file_id, filepath)
        db.delete(document)
        db.commit()

    clear_doc_index_errors([file_id])
    delete_stored_file(filepath)
    return {"message": "File deleted and search index updated"}

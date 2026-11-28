from datetime import datetime

from pydantic import BaseModel, ConfigDict


class DocumentResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    document_id: int
    course_id: int
    filename: str
    filepath: str
    status: str
    upload_at: datetime
    error: str | None = None

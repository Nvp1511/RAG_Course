from pydantic import BaseModel, Field


class AskRequest(BaseModel):
    question: str = Field(..., min_length=1, description="Câu hỏi về nội dung khóa học")
    top_k: int = Field(default=4, ge=1, le=10, description="Số đoạn trích tài liệu tham chiếu tối đa")


class AskResponse(BaseModel):
    question: str
    answer: str


class IndexResponse(BaseModel):
    course_id: int
    total_documents: int
    total_chunks: int
    message: str

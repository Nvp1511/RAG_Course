from pydantic import BaseModel, Field


class ChatHistoryItem(BaseModel):
    role: str
    content: str


class AskRequest(BaseModel):
    question: str = Field(..., min_length=1, description="Câu hỏi về nội dung khóa học")
    top_k: int = Field(default=4, ge=1, le=10, description="Số đoạn trích tài liệu tham chiếu tối đa")
    chat_history: list[ChatHistoryItem] | None = Field(
        default=None, description="Lịch sử trò chuyện gần nhất"
    )


class AskResponse(BaseModel):
    question: str
    answer: str


class IndexResponse(BaseModel):
    course_id: int
    total_documents: int
    total_chunks: int
    failed_files: list[str] = Field(default_factory=list)
    message: str

from contextlib import asynccontextmanager
import logging

from dotenv import load_dotenv

load_dotenv()  # không ghi đè biến môi trường đã đặt sẵn bởi nền tảng deploy

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.auth import router as auth_router
from app.api.courses import router as courses_router
from app.api.documents import router as documents_router
from app.api.chat import router as chat_router
from app.api.qa import reset_stuck_indexing_documents, router as qa_router
from app.database import Base, engine, ensure_sqlite_user_columns
from app.models import Course, Document
from app.models.user import User

logger = logging.getLogger(__name__)

Base.metadata.create_all(bind=engine)
ensure_sqlite_user_columns()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    try:
        recovered = reset_stuck_indexing_documents()
        if recovered:
            logger.info("Đã đặt lại %d tài liệu kẹt trạng thái 'indexing' về 'uploaded'.", recovered)
    except Exception:
        logger.warning("Không đặt lại được trạng thái indexing khi khởi động.", exc_info=True)
    yield


app = FastAPI(
    title="RAG Course API",
    description="API quản lý khóa học, tài liệu và hỏi đáp thông minh với RAG",
    version="1.0.0",
    lifespan=lifespan,
)

# Cấu hình CORS cho phép Frontend kết nối
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth_router, prefix="/api")
app.include_router(courses_router, prefix="/api")
app.include_router(documents_router, prefix="/api")
app.include_router(qa_router, prefix="/api")
app.include_router(chat_router, prefix="/api")


@app.get("/")
@app.get("/api/health")
def health_check():
    return {"status": "ok"}

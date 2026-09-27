from fastapi import FastAPI

from app.api.courses import router as courses_router
from app.api.documents import router as documents_router
from app.database import Base, engine
from app.models import Course, Document

Base.metadata.create_all(bind=engine)

app = FastAPI(title="Course Management API")

app.include_router(courses_router, prefix="/api")
app.include_router(documents_router, prefix="/api")


@app.get("/")
def health_check():
    return {"status": "ok"}

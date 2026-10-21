# Backend

Backend FastAPI cho ung dung quan ly khoa hoc va tai lieu.

## Yeu cau

- Python 3.10 tro len
- PowerShell tren Windows (hoac terminal tuong duong)

## Cai dat

Mo terminal tai thu muc goc cua project:

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r requirements.txt
```

Neu PowerShell chan viec kich hoat moi truong ao, chay lenh sau mot lan trong PowerShell hien tai:

```powershell
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
```

## Cau hinh

Tao file `.env` trong thu muc `backend`:

```env
DATABASE_URL=sqlite:///./courses.db
UPLOAD_DIR=uploads
```

Hien tai backend dang dung gia tri mac dinh tu code cho hai bien nay. File `.env` duoc giu lai cho cau hinh ve sau va khong duoc commit.

Hien tai backend dang dung schema co ban cho `courses` va `documents` de test luong khoa hoc va tai lieu. Phan `users` va dang nhap se bo sung sau.

Schema hien tai:

- `course`: `course_id`, `name`, `description`, `created_at`, `updated_at`
- `documents`: `document_id`, `course_id`, `filename`, `filepath`, `status`, `upload_at`
- `chat_sessions`: các phiên chat theo user và course
- `chat_messages`: từng câu hỏi và câu trả lời trong phiên chat

## Tao course

Mo Swagger tai `http://127.0.0.1:8000/docs`, chon `POST /api/courses` va gui:

```json
{
  "name": "Python co ban",
  "description": "Khoa hoc thu"
}
```

Sau khi tao course, dung `course_id` duoc tra ve de upload tai lieu qua `POST /api/courses/{course_id}/files`.

Backend hien nhan file PDF, TXT, Markdown va DOCX. File duoc luu trong `uploads/courses/<course_id>/`.

## Hoi - Dap thong minh (RAG Q&A)

Sau khi upload tai lieu vao khoa hoc, thuc hien:

1. **Index tai lieu**:
   - `POST /api/courses/{course_id}/index`
   - Trich xuat text, tao vector embeddings va BM25 index.

2. **Dat cau hoi (Ask Question)**:
   - `POST /api/courses/{course_id}/ask`
   ```json
   {
     "question": "Nội dung chính của bài học là gì?",
     "top_k": 4
   }
   ```

   - Tra ve cau tra loi duoc tong hop tu tai lieu qua Gemini va danh sach trich dan nguon (`sources`).

## Lich su chat

Sau khi dang nhap, tao mot phien chat cho khoa hoc:

```http
POST /api/courses/{course_id}/chats
```

Gui cau hoi trong phien chat:

```http
POST /api/courses/{course_id}/chats/{chat_id}/messages
```

Body:

```json
{
  "question": "Overfitting la gi?",
  "top_k": 4
}
```

Lay danh sach phien chat:

```http
GET /api/courses/{course_id}/chats
```

Lay lai cac tin nhan:

```http
GET /api/courses/{course_id}/chats/{chat_id}/messages
```

Xoa mot phien chat va cac tin nhan ben trong:

```http
DELETE /api/courses/{course_id}/chats/{chat_id}
```

Tat ca endpoint chat deu yeu cau Bearer token va chi cho phep user truy cap lich su cua chinh minh.

## Chay server

Tu thu muc `backend`, sau khi kich hoat moi truong ao:

```powershell
uvicorn app.main:app --reload
```

Server mac dinh chay tai `http://127.0.0.1:8000`.

- Health check: `http://127.0.0.1:8000/`
- Swagger UI: `http://127.0.0.1:8000/docs`
- ReDoc: `http://127.0.0.1:8000/redoc`

## Chay test

Tu thu muc `backend`:

```powershell
pytest
```

Neu chua cai `pytest`, cai them bang lenh:

```powershell
pip install pytest
```

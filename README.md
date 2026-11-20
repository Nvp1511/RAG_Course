# RAG Course — Hệ thống Quản lý Khóa học & Hỏi đáp Thông minh với RAG

Dự án tích hợp toàn diện giữa **Backend FastAPI (Python)** và **Frontend React + TypeScript + Vite / Electron**.

---

## 1. Tổng quan Kiến trúc

```
RAG_Course/
├── backend/                  # FastAPI REST API + RAG Pipeline
│   ├── app/
│   │   ├── api/              # API Endpoints (auth, courses, documents, chat, qa)
│   │   ├── models/           # SQLAlchemy Models (User, Course, Document, ChatSession, ChatMessage)
│   │   ├── schemas/          # Pydantic Schemas
│   │   ├── rag/              # RAG Engine (ChromaDB + BM25 + Gemini Embedder + Gemini Generator)
│   │   └── database.py       # SQLite engine & session
│   └── tests/                # Pytest suite (30 test cases)
│
├── frontend/                 # Giao diện người dùng hiện đại (Vite + React + TS)
│   ├── src/
│   │   ├── app/App.tsx       # Root component, quản lý xác thực & phiên làm việc
│   │   ├── lib/api.ts        # Typed API Client kết nối Backend FastAPI
│   │   ├── features/
│   │   │   ├── auth/         # Đăng nhập, Đăng ký, OTP Email, Quên/Đổi mật khẩu
│   │   │   ├── courses/      # Quản lý khóa học (Thêm, Sửa, Xóa, Tìm kiếm, Lọc)
│   │   │   ├── documents/    # Tải lên tài liệu, Viewer PDF với PDF.js
│   │   │   └── chat/         # Hỏi đáp RAG thông minh, Trích dẫn (Citations), Lịch sử
│   └── electron/             # Đóng gói ứng dụng desktop Windows
│
└── start-all.bat             # Script khởi động đồng thời cả Backend và Frontend
```

---

## 2. Các tính năng đã nối giữa Backend và Frontend

| Tính năng | Backend Endpoint | Frontend Thành phần | Mô tả |
| :--- | :--- | :--- | :--- |
| **Đăng ký tài khoản** | `POST /api/auth/register` | `LoginPage.tsx` | Nhập username, email, mật khẩu; tạo user và sinh mã OTP |
| **Xác thực OTP Email** | `POST /api/auth/verify-email` | `LoginPage.tsx` | Xác thực mã OTP 6 chữ số gửi qua email |
| **Gửi lại mã OTP** | `POST /api/auth/resend-otp` | `LoginPage.tsx` | Gửi lại mã OTP mới khi hết hạn |
| **Đăng nhập** | `POST /api/auth/login` | `LoginPage.tsx` | Xác thực email/username + password, trả JWT access token |
| **Quên & Đặt lại mật khẩu** | `POST /api/auth/forgot-password`<br>`POST /api/auth/reset-password` | `LoginPage.tsx` | Nhận mã OTP khôi phục và đặt mật khẩu mới |
| **Thông tin tài khoản** | `GET /api/auth/me` | `App.tsx` | Tự động duy trì phiên đăng nhập bằng Bearer token |
| **Danh sách khóa học** | `GET /api/courses` | `CoursesPage.tsx` | Hiển thị các khóa học của người dùng đăng nhập |
| **Tạo khóa học** | `POST /api/courses` | `CoursesPage.tsx` | Tạo khóa học mới |
| **Sửa & Xóa khóa học** | `PUT /api/courses/{id}`<br>`DELETE /api/courses/{id}` | `CoursesPage.tsx` | Chỉnh sửa tên/mô tả hoặc xóa khóa học |
| **Tải lên tài liệu** | `POST /api/courses/{id}/files` | `SourceList.tsx` / `CourseWorkspacePage.tsx` | Upload tệp PDF, DOCX, TXT qua `FormData` |
| **Đánh chỉ mục RAG (Indexing)**| `POST /api/courses/{id}/index` | `CourseWorkspacePage.tsx` | Chia nhỏ chunk và đánh chỉ mục vào ChromaDB + BM25 |
| **Tải & Xem tài liệu PDF** | `GET /api/courses/files/{id}/download` | `DocumentViewer.tsx` | Tải blob và hiển thị trực tiếp bằng PDF.js canvas |
| **Xóa tài liệu** | `DELETE /api/courses/files/{id}` | `SourceList.tsx` | Xóa tài liệu khỏi database và ổ đĩa |
| **Hỏi đáp thông minh RAG** | `POST /api/courses/{id}/chats/{chat_id}/messages` | `ChatPanel.tsx` | Hybrid Search (ChromaDB + BM25) + LLM Gemini sinh câu trả lời |
| **Trích dẫn nguồn (Citations)**| Tự động trích xuất từ phản hồi RAG | `ChatPanel.tsx` / `DocumentViewer.tsx` | Bấm vào trích dẫn dưới câu trả lời để mở tài liệu đối chiếu |
| **Lịch sử trò chuyện** | `GET /api/courses/{id}/chats`<br>`GET /api/courses/{id}/chats/{id}/messages` | `CourseWorkspacePage.tsx` | Lưu trữ và khôi phục các phiên trò chuyện theo khóa học |

---

## 3. Cách chạy dự án

### Cách 1: Khởi động nhanh bằng một click
Chạy tệp `start-all.bat` tại thư mục gốc:
```cmd
start-all.bat
```

### Cách 2: Khởi động thủ công từng phần

**Khởi động Backend:**
```powershell
cd backend
.\.venv\Scripts\Activate.ps1
uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```
- Swagger API Docs: `http://127.0.0.1:8000/docs`
- Health check: `http://127.0.0.1:8000/api/health`

**Khởi động Frontend:**
```powershell
cd frontend
pnpm install
pnpm run dev
```
- Ứng dụng web mở tại: `http://127.0.0.1:5173`

---

## 4. Kiểm thử (Testing)

- **Backend tests** (30/30 passed):
  ```powershell
  cd backend
  .\.venv\Scripts\pytest
  ```

- **Frontend tests** (4/4 passed):
  ```powershell
  cd frontend
  pnpm test
  ```
"""
Test suite cho Course Management API.
Luồng auth mới: register → verify-email (OTP) → login
Email được mock nên không cần cấu hình SMTP thật.
"""
import os
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text
from sqlalchemy.orm import sessionmaker

from app.database import Base, get_db
from app.main import app

# ── Database test ────────────────────────────────────────────────────────────
TEST_DB_FILE = "./test_courses.db"
test_engine = create_engine(
    f"sqlite:///{TEST_DB_FILE}",
    connect_args={"check_same_thread": False},
)
TestingSessionLocal = sessionmaker(
    bind=test_engine,
    autoflush=False,
    autocommit=False,
)


def override_get_db():
    db = TestingSessionLocal()
    try:
        yield db
    finally:
        db.close()


app.dependency_overrides[get_db] = override_get_db


# ── Fixtures ─────────────────────────────────────────────────────────────────

@pytest.fixture(scope="module", autouse=True)
def setup_database():
    Base.metadata.create_all(bind=test_engine)
    with patch("app.api.documents.is_r2_configured", return_value=False), patch(
        "app.storage.is_r2_configured", return_value=False
    ):
        yield
    Base.metadata.drop_all(bind=test_engine)
    if os.path.exists(TEST_DB_FILE):
        try:
            os.remove(TEST_DB_FILE)
        except OSError:
            pass


@pytest.fixture
def client():
    return TestClient(app)


# ── Helpers ───────────────────────────────────────────────────────────────────

def _get_otp_from_db(email: str) -> str:
    """Lấy OTP trực tiếp từ DB test (bỏ qua email thật)."""
    with TestingSessionLocal() as db:
        row = db.execute(
            text("SELECT otp_code FROM users WHERE email = :email"),
            {"email": email},
        ).fetchone()
    assert row is not None and row[0] is not None, f"Không tìm thấy OTP cho {email}"
    return row[0]


def _register_and_verify(client: TestClient, username: str, email: str, password: str) -> None:
    """Đăng ký và xác thực email (mock send_otp_email)."""
    with patch("app.api.auth.send_otp_email"):
        reg_res = client.post(
            "/api/auth/register",
            json={"username": username, "email": email, "password": password},
        )
    assert reg_res.status_code == 201, f"Register failed: {reg_res.text}"

    otp = _get_otp_from_db(email)
    verify_res = client.post(
        "/api/auth/verify-email",
        json={"email": email, "otp_code": otp},
    )
    assert verify_res.status_code == 200, f"Verify failed: {verify_res.text}"
    assert verify_res.json()["is_verified"] is True


def _login(client: TestClient, username_or_email: str, password: str) -> str:
    """Đăng nhập và trả về access_token."""
    res = client.post(
        "/api/auth/login",
        json={"username_or_email": username_or_email, "password": password},
    )
    assert res.status_code == 200, f"Login failed: {res.text}"
    return res.json()["access_token"]


# ── Tests ─────────────────────────────────────────────────────────────────────

def test_health_check(client):
    response = client.get("/")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


class TestAuthFlow:
    """Kiểm tra luồng đăng ký → xác thực OTP → đăng nhập."""

    def test_register_returns_201_and_not_verified(self, client):
        with patch("app.api.auth.send_otp_email"):
            res = client.post(
                "/api/auth/register",
                json={"username": "alice", "email": "alice@example.com", "password": "Password123"},
            )
        assert res.status_code == 201
        data = res.json()
        assert data["username"] == "alice"
        assert data["is_verified"] is False

    def test_login_before_verify_returns_403(self, client):
        res = client.post(
            "/api/auth/login",
            json={"username_or_email": "alice", "password": "Password123"},
        )
        assert res.status_code == 403
        assert "chưa được xác thực" in res.json()["detail"]

    def test_verify_with_wrong_otp_returns_400(self, client):
        res = client.post(
            "/api/auth/verify-email",
            json={"email": "alice@example.com", "otp_code": "000000"},
        )
        assert res.status_code == 400
        assert "không hợp lệ" in res.json()["detail"]

    def test_verify_with_correct_otp_returns_is_verified(self, client):
        otp = _get_otp_from_db("alice@example.com")
        res = client.post(
            "/api/auth/verify-email",
            json={"email": "alice@example.com", "otp_code": otp},
        )
        assert res.status_code == 200
        assert res.json()["is_verified"] is True

    def test_verify_again_returns_400(self, client):
        res = client.post(
            "/api/auth/verify-email",
            json={"email": "alice@example.com", "otp_code": "123456"},
        )
        assert res.status_code == 400
        assert "đã được xác thực" in res.json()["detail"]

    def test_login_after_verify_succeeds(self, client):
        res = client.post(
            "/api/auth/login",
            json={"username_or_email": "alice", "password": "Password123"},
        )
        assert res.status_code == 200
        assert "access_token" in res.json()

    def test_resend_otp_on_verified_account_returns_400(self, client):
        with patch("app.api.auth.send_otp_email"):
            res = client.post(
                "/api/auth/resend-otp",
                json={"email": "alice@example.com"},
            )
        assert res.status_code == 400

    def test_resend_otp_for_unverified_account(self, client):
        with patch("app.api.auth.send_otp_email"):
            client.post(
                "/api/auth/register",
                json={"username": "bob_unverified", "email": "bob@example.com", "password": "Password123"},
            )
            res = client.post(
                "/api/auth/resend-otp",
                json={"email": "bob@example.com"},
            )
        assert res.status_code == 200
        assert "gửi đến email" in res.json()["message"]

    def test_resend_otp_unknown_email_returns_404(self, client):
        res = client.post(
            "/api/auth/resend-otp",
            json={"email": "ghost@example.com"},
        )
        assert res.status_code == 404

    def test_verify_unknown_email_returns_404(self, client):
        res = client.post(
            "/api/auth/verify-email",
            json={"email": "nobody@example.com", "otp_code": "123456"},
        )
        assert res.status_code == 404


class TestAuthValidation:
    """Kiểm tra validation và các trường hợp lỗi."""

    def test_duplicate_username_returns_400(self, client):
        with patch("app.api.auth.send_otp_email"):
            client.post(
                "/api/auth/register",
                json={"username": "dupuser", "email": "dup1@example.com", "password": "Password123"},
            )
            res = client.post(
                "/api/auth/register",
                json={"username": "dupuser", "email": "dup2@example.com", "password": "Password123"},
            )
        assert res.status_code == 400
        assert "already registered" in res.json()["detail"]

    def test_short_password_returns_422(self, client):
        res = client.post(
            "/api/auth/register",
            json={"username": "shortpw", "email": "shortpw@example.com", "password": "123"},
        )
        assert res.status_code == 422

    def test_invalid_otp_format_returns_422(self, client):
        res = client.post(
            "/api/auth/verify-email",
            json={"email": "alice@example.com", "otp_code": "12"},
        )
        assert res.status_code == 422

    def test_wrong_password_returns_401(self, client):
        res = client.post(
            "/api/auth/login",
            json={"username_or_email": "alice", "password": "WrongPassword"},
        )
        assert res.status_code == 401

    def test_nonexistent_user_returns_401(self, client):
        res = client.post(
            "/api/auth/login",
            json={"username_or_email": "ghost_user", "password": "Password123"},
        )
        assert res.status_code == 401


class TestPasswordReset:
    """Kiểm tra luồng quên và đặt lại mật khẩu."""

    def test_forgot_password_does_not_reveal_unknown_email(self, client):
        res = client.post(
            "/api/auth/forgot-password",
            json={"email": "unknown-reset@example.com"},
        )
        assert res.status_code == 200
        assert "Nếu email tồn tại" in res.json()["message"]

    def test_reset_password_changes_password_and_invalidates_old_token(self, client):
        _register_and_verify(
            client,
            "reset_user",
            "reset@example.com",
            "OldPassword123",
        )
        old_token = _login(client, "reset_user", "OldPassword123")

        with patch("app.api.auth.send_password_reset_email"):
            forgot_res = client.post(
                "/api/auth/forgot-password",
                json={"email": "reset@example.com"},
            )
        assert forgot_res.status_code == 200

        with TestingSessionLocal() as db:
            row = db.execute(
                text("SELECT password_reset_code FROM users WHERE email = :email"),
                {"email": "reset@example.com"},
            ).fetchone()
        assert row is not None and row[0] is not None

        reset_res = client.post(
            "/api/auth/reset-password",
            json={
                "email": "reset@example.com",
                "otp_code": row[0],
                "new_password": "NewPassword123",
            },
        )
        assert reset_res.status_code == 200

        old_login = client.post(
            "/api/auth/login",
            json={
                "username_or_email": "reset_user",
                "password": "OldPassword123",
            },
        )
        assert old_login.status_code == 401
        new_login = client.post(
            "/api/auth/login",
            json={
                "username_or_email": "reset_user",
                "password": "NewPassword123",
            },
        )
        assert new_login.status_code == 200

        old_me = client.get(
            "/api/auth/me",
            headers={"Authorization": f"Bearer {old_token}"},
        )
        assert old_me.status_code == 401

        reused_res = client.post(
            "/api/auth/reset-password",
            json={
                "email": "reset@example.com",
                "otp_code": row[0],
                "new_password": "AnotherPassword123",
            },
        )
        assert reused_res.status_code == 400

    def test_reset_password_rejects_wrong_code(self, client):
        _register_and_verify(
            client,
            "reset_wrong_code",
            "reset-wrong@example.com",
            "Password123",
        )
        with patch("app.api.auth.send_password_reset_email"):
            client.post(
                "/api/auth/forgot-password",
                json={"email": "reset-wrong@example.com"},
            )

        res = client.post(
            "/api/auth/reset-password",
            json={
                "email": "reset-wrong@example.com",
                "otp_code": "000000",
                "new_password": "NewPassword123",
            },
        )
        assert res.status_code == 400
        assert "không hợp lệ" in res.json()["detail"]


class TestCourseLifecycle:
    """Kiểm tra toàn bộ vòng đời course sau khi auth thành công."""

    def test_full_course_and_document_lifecycle(self, client):
        _register_and_verify(client, "lifecycle_user", "lifecycle@example.com", "Password123")
        token = _login(client, "lifecycle_user", "Password123")
        headers = {"Authorization": f"Bearer {token}"}

        # Tạo course
        course_res = client.post(
            "/api/courses",
            json={"name": "ML Fundamentals", "description": "Intro to ML"},
            headers=headers,
        )
        assert course_res.status_code == 200
        course_id = course_res.json()["course_id"]

        # Xem danh sách
        list_res = client.get("/api/courses", headers=headers)
        assert list_res.status_code == 200
        assert any(c["course_id"] == course_id for c in list_res.json())

        # Upload tài liệu
        file_content = b"# ML Introduction\nWelcome to Machine Learning."
        upload_res = client.post(
            f"/api/courses/{course_id}/files",
            files={"file": ("intro.md", file_content, "text/markdown")},
            headers=headers,
        )
        assert upload_res.status_code == 200
        file_id = upload_res.json()["document_id"]

        # Download
        dl_res = client.get(f"/api/courses/files/{file_id}/download", headers=headers)
        assert dl_res.status_code == 200
        assert dl_res.content == file_content

        # Xóa file
        assert client.delete(f"/api/courses/files/{file_id}", headers=headers).status_code == 200

        # Xóa course
        assert client.delete(f"/api/courses/{course_id}", headers=headers).status_code == 200


class TestDocumentSecurity:
    """Kiểm tra bảo mật: yêu cầu xác thực và phân quyền user."""

    def test_endpoints_require_authentication(self, client):
        files = {"file": ("test.txt", b"hello", "text/plain")}
        assert client.post("/api/courses/1/files", files=files).status_code == 401
        assert client.get("/api/courses/1/files").status_code == 401
        assert client.get("/api/courses/files/1/download").status_code == 401
        assert client.delete("/api/courses/files/1").status_code == 401

    def test_user_cannot_access_other_user_course(self, client):
        _register_and_verify(client, "owner_user", "owner@example.com", "Password123")
        token1 = _login(client, "owner_user", "Password123")
        h1 = {"Authorization": f"Bearer {token1}"}

        course_res = client.post(
            "/api/courses",
            json={"name": "Private Course", "description": "Only mine"},
            headers=h1,
        )
        course_id = course_res.json()["course_id"]

        _register_and_verify(client, "attacker_user", "attacker@example.com", "Password123")
        token2 = _login(client, "attacker_user", "Password123")
        h2 = {"Authorization": f"Bearer {token2}"}

        # Không thấy trong danh sách
        assert all(
            c["course_id"] != course_id
            for c in client.get("/api/courses", headers=h2).json()
        )
        # 404 khi truy cập trực tiếp
        assert client.get(f"/api/courses/{course_id}", headers=h2).status_code == 404
        assert client.delete(f"/api/courses/{course_id}", headers=h2).status_code == 404

    def test_unsupported_file_type_returns_400(self, client):
        _register_and_verify(client, "filetest_user", "filetest@example.com", "Password123")
        token = _login(client, "filetest_user", "Password123")
        headers = {"Authorization": f"Bearer {token}"}

        course_id = client.post(
            "/api/courses",
            json={"name": "Test Course", "description": ""},
            headers=headers,
        ).json()["course_id"]

        res = client.post(
            f"/api/courses/{course_id}/files",
            files={"file": ("malware.exe", b"MZ", "application/octet-stream")},
            headers=headers,
        )
        assert res.status_code == 400
        assert res.json()["detail"] == "Unsupported file type"


class TestAuthMe:
    """Kiểm tra endpoint GET /api/auth/me."""

    def test_get_me_returns_profile(self, client):
        _register_and_verify(client, "me_user", "me@example.com", "Password123")
        token = _login(client, "me_user", "Password123")
        res = client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})
        assert res.status_code == 200
        data = res.json()
        assert data["username"] == "me_user"
        assert data["email"] == "me@example.com"
        assert data["is_verified"] is True

    def test_get_me_unauthorized(self, client):
        res = client.get("/api/auth/me")
        assert res.status_code == 401


class TestQAFlow:
    """Kiểm tra luồng hỏi đáp RAG."""

    def test_ask_requires_auth(self, client):
        res = client.post("/api/courses/1/ask", json={"question": "Test question?"})
        assert res.status_code == 401

    def test_ask_other_user_course_returns_404(self, client):
        _register_and_verify(client, "qa_owner", "qa_owner@example.com", "Password123")
        token_owner = _login(client, "qa_owner", "Password123")
        course_res = client.post(
            "/api/courses",
            json={"name": "QA Course", "description": "Private QA"},
            headers={"Authorization": f"Bearer {token_owner}"},
        )
        course_id = course_res.json()["course_id"]

        _register_and_verify(client, "qa_guest", "qa_guest@example.com", "Password123")
        token_guest = _login(client, "qa_guest", "Password123")

        res = client.post(
            f"/api/courses/{course_id}/ask",
            json={"question": "Can I access this?"},
            headers={"Authorization": f"Bearer {token_guest}"},
        )
        assert res.status_code == 404

    def test_index_and_ask_mocked(self, client):
        _register_and_verify(client, "qa_tester", "qa_tester@example.com", "Password123")
        token = _login(client, "qa_tester", "Password123")
        headers = {"Authorization": f"Bearer {token}"}

        course_res = client.post(
            "/api/courses",
            json={"name": "FastAPI Course", "description": "Learn FastAPI"},
            headers=headers,
        )
        course_id = course_res.json()["course_id"]

        with patch("app.api.qa.CourseRAG") as MockRAG:
            instance = MockRAG.return_value
            instance.index_course.return_value = {
                "course_id": course_id,
                "total_documents": 1,
                "total_chunks": 5,
                "message": "Index tài liệu khóa học thành công.",
            }
            instance.ask.return_value = {
                "question": "FastAPI là gì?",
                "answer": "FastAPI là một web framework hiệu năng cao.",
            }

            # Test index (chạy nền: trả 202 ngay và thực thi tác vụ nền trong TestClient)
            index_res = client.post(f"/api/courses/{course_id}/index", headers=headers)
            assert index_res.status_code == 202
            assert index_res.json()["status"] == "indexing"
            assert index_res.json()["course_id"] == course_id
            instance.index_course.assert_called_once()

            # Test ask
            ask_res = client.post(
                f"/api/courses/{course_id}/ask",
                json={"question": "FastAPI là gì?", "top_k": 3},
                headers=headers,
            )
            assert ask_res.status_code == 200
            assert "FastAPI là một web framework" in ask_res.json()["answer"]
            assert "sources" not in ask_res.json()


class TestChatHistory:
    """Kiểm tra lưu và phân quyền lịch sử chat."""

    def test_chat_lifecycle_persists_messages(self, client):
        _register_and_verify(client, "chat_user", "chat@example.com", "Password123")
        token = _login(client, "chat_user", "Password123")
        headers = {"Authorization": f"Bearer {token}"}

        course_res = client.post(
            "/api/courses",
            json={"name": "Chat Course", "description": "Chat history"},
            headers=headers,
        )
        course_id = course_res.json()["course_id"]

        create_res = client.post(
            f"/api/courses/{course_id}/chats",
            json={"title": "Ôn tập FastAPI"},
            headers=headers,
        )
        assert create_res.status_code == 201
        chat_id = create_res.json()["id"]
        assert create_res.json()["title"] == "Ôn tập FastAPI"

        with patch("app.api.chat.CourseRAG") as MockRAG:
            MockRAG.return_value.ask.return_value = {
                "question": "FastAPI là gì?",
                "answer": "FastAPI là một web framework cho Python.",
            }
            message_res = client.post(
                f"/api/courses/{course_id}/chats/{chat_id}/messages",
                json={"question": "FastAPI là gì?"},
                headers=headers,
            )

        assert message_res.status_code == 200
        data = message_res.json()
        assert data["user_message"]["role"] == "user"
        assert data["assistant_message"]["role"] == "assistant"
        assert "web framework" in data["assistant_message"]["content"]

        history_res = client.get(
            f"/api/courses/{course_id}/chats/{chat_id}/messages",
            headers=headers,
        )
        assert history_res.status_code == 200
        assert [message["role"] for message in history_res.json()] == [
            "user",
            "assistant",
        ]

        chats_res = client.get(
            f"/api/courses/{course_id}/chats",
            headers=headers,
        )
        assert chats_res.status_code == 200
        assert any(chat["id"] == chat_id for chat in chats_res.json())

        delete_res = client.delete(
            f"/api/courses/{course_id}/chats/{chat_id}",
            headers=headers,
        )
        assert delete_res.status_code == 200
        assert client.get(
            f"/api/courses/{course_id}/chats/{chat_id}/messages",
            headers=headers,
        ).status_code == 404

    def test_user_cannot_access_another_users_chat(self, client):
        _register_and_verify(client, "chat_owner", "chat_owner@example.com", "Password123")
        owner_token = _login(client, "chat_owner", "Password123")
        owner_headers = {"Authorization": f"Bearer {owner_token}"}
        course_id = client.post(
            "/api/courses",
            json={"name": "Private Chat Course", "description": ""},
            headers=owner_headers,
        ).json()["course_id"]
        chat_id = client.post(
            f"/api/courses/{course_id}/chats",
            json={},
            headers=owner_headers,
        ).json()["id"]

        _register_and_verify(client, "chat_attacker", "chat_attacker@example.com", "Password123")
        attacker_token = _login(client, "chat_attacker", "Password123")
        attacker_headers = {"Authorization": f"Bearer {attacker_token}"}

        response = client.get(
            f"/api/courses/{course_id}/chats/{chat_id}/messages",
            headers=attacker_headers,
        )
        assert response.status_code == 404

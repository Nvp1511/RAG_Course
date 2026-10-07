import os
import tempfile
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.database import Base, get_db
from app.main import app

# Create a test database in temporary file or in-memory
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


@pytest.fixture(scope="module", autouse=True)
def setup_database():
    Base.metadata.create_all(bind=test_engine)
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


def test_health_check(client):
    response = client.get("/")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_auth_and_course_lifecycle(client):
    # 1. Register
    reg_data = {
        "username": "testuser",
        "email": "testuser@example.com",
        "password": "strongpassword123",
    }
    reg_res = client.post("/api/auth/register", json=reg_data)
    assert reg_res.status_code == 201, reg_res.text
    user_info = reg_res.json()
    assert user_info["username"] == "testuser"
    assert user_info["email"] == "testuser@example.com"

    # 2. Login
    login_data = {
        "username_or_email": "testuser",
        "password": "strongpassword123",
    }
    login_res = client.post("/api/auth/login", json=login_data)
    assert login_res.status_code == 200, login_res.text
    tokens = login_res.json()
    assert "access_token" in tokens
    token = tokens["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    # 3. Create course
    course_data = {
        "name": "Machine Learning Fundamentals",
        "description": "An introductory course to ML",
    }
    course_res = client.post("/api/courses", json=course_data, headers=headers)
    assert course_res.status_code == 200, course_res.text
    course = course_res.json()
    assert course["name"] == course_data["name"]
    course_id = course["course_id"]

    # 4. List courses
    courses_res = client.get("/api/courses", headers=headers)
    assert courses_res.status_code == 200
    courses = courses_res.json()
    assert len(courses) >= 1
    assert any(c["course_id"] == course_id for c in courses)

    # 5. Upload document
    file_content = b"# Introduction\nWelcome to Machine Learning."
    files = {
        "file": ("intro.md", file_content, "text/markdown")
    }
    upload_res = client.post(
        f"/api/courses/{course_id}/files",
        files=files,
        headers=headers,
    )
    assert upload_res.status_code == 200, upload_res.text
    doc = upload_res.json()
    assert doc["filename"] == "intro.md"
    file_id = doc["document_id"]

    # 6. List documents
    docs_res = client.get(f"/api/courses/{course_id}/files", headers=headers)
    assert docs_res.status_code == 200
    docs = docs_res.json()
    assert len(docs) >= 1
    assert any(d["document_id"] == file_id for d in docs)

    # 7. Download document
    dl_res = client.get(f"/api/courses/files/{file_id}/download", headers=headers)
    assert dl_res.status_code == 200
    assert dl_res.content == file_content

    # 8. Delete document
    del_doc_res = client.delete(f"/api/courses/files/{file_id}", headers=headers)
    assert del_doc_res.status_code == 200
    assert del_doc_res.json() == {"message": "File deleted"}

    # 9. Delete course
    del_course_res = client.delete(f"/api/courses/{course_id}", headers=headers)
    assert del_course_res.status_code == 200
    assert del_course_res.json() == {"message": "Course deleted"}


def test_document_endpoints_require_authentication(client):
    # Upload unauthenticated -> 401
    files = {"file": ("test.txt", b"hello", "text/plain")}
    res_upload = client.post("/api/courses/1/files", files=files)
    assert res_upload.status_code == 401

    # List files unauthenticated -> 401
    res_list = client.get("/api/courses/1/files")
    assert res_list.status_code == 401

    # Download file unauthenticated -> 401
    res_download = client.get("/api/courses/files/1/download")
    assert res_download.status_code == 401

    # Delete file unauthenticated -> 401
    res_delete = client.delete("/api/courses/files/1")
    assert res_delete.status_code == 401


def test_user_cannot_access_other_user_course(client):
    # 1. Tạo user 1 và đăng nhập lấy token 1
    client.post(
        "/api/auth/register",
        json={"username": "user1", "email": "user1@example.com", "password": "Password123"},
    )
    res_login1 = client.post(
        "/api/auth/login",
        json={"username_or_email": "user1", "password": "Password123"},
    )
    token1 = res_login1.json()["access_token"]
    headers1 = {"Authorization": f"Bearer {token1}"}

    # User 1 tạo một khóa học
    res_course = client.post(
        "/api/courses",
        json={"name": "Khóa học của User 1", "description": "Bảo mật riêng tư"},
        headers=headers1,
    )
    assert res_course.status_code == 200
    course1_id = res_course.json()["course_id"]

    # 2. Tạo user 2 và đăng nhập lấy token 2
    client.post(
        "/api/auth/register",
        json={"username": "user2", "email": "user2@example.com", "password": "Password123"},
    )
    res_login2 = client.post(
        "/api/auth/login",
        json={"username_or_email": "user2", "password": "Password123"},
    )
    token2 = res_login2.json()["access_token"]
    headers2 = {"Authorization": f"Bearer {token2}"}

    # 3. User 2 xem danh sách -> Không thấy khóa học của User 1
    res_list = client.get("/api/courses", headers=headers2)
    assert res_list.status_code == 200
    courses_user2 = res_list.json()
    assert all(c["course_id"] != course1_id for c in courses_user2)

    # 4. User 2 cố tình xem chi tiết khóa học của User 1 -> 404 Not Found
    res_get = client.get(f"/api/courses/{course1_id}", headers=headers2)
    assert res_get.status_code == 404

    # 5. User 2 cố tình cập nhật khóa học của User 1 -> 404 Not Found
    res_update = client.put(
        f"/api/courses/{course1_id}",
        json={"name": "Hack tên khóa học"},
        headers=headers2,
    )
    assert res_update.status_code == 404

    # 6. User 2 cố tình xóa khóa học của User 1 -> 404 Not Found
    res_delete = client.delete(f"/api/courses/{course1_id}", headers=headers2)
    assert res_delete.status_code == 404

    # 7. User 2 cố tình upload file vào khóa học của User 1 -> 404 Not Found
    files = {"file": ("malicious.txt", b"hack", "text/plain")}
    res_upload = client.post(
        f"/api/courses/{course1_id}/files",
        files=files,
        headers=headers2,
    )
    assert res_upload.status_code == 404


def test_auth_validation_and_errors(client):
    # Trùng username
    client.post(
        "/api/auth/register",
        json={"username": "unique_user", "email": "unique@example.com", "password": "Password123"},
    )
    res_dup = client.post(
        "/api/auth/register",
        json={"username": "unique_user", "email": "other@example.com", "password": "Password123"},
    )
    assert res_dup.status_code == 400
    assert "Username or email already registered" in res_dup.json()["detail"]

    # Password ngắn hơn 8 ký tự
    res_short_pw = client.post(
        "/api/auth/register",
        json={"username": "short_pw_user", "email": "short@example.com", "password": "123"},
    )
    assert res_short_pw.status_code == 422

    # Sai mật khẩu khi đăng nhập
    res_wrong_pw = client.post(
        "/api/auth/login",
        json={"username_or_email": "unique_user", "password": "WrongPassword"},
    )
    assert res_wrong_pw.status_code == 401

    # User không tồn tại khi đăng nhập
    res_not_found = client.post(
        "/api/auth/login",
        json={"username_or_email": "ghost_user", "password": "Password123"},
    )
    assert res_not_found.status_code == 401


def test_document_validation_and_file_security(client):
    # Đăng nhập lấy token của user1
    res_login = client.post(
        "/api/auth/login",
        json={"username_or_email": "user1", "password": "Password123"},
    )
    token1 = res_login.json()["access_token"]
    headers1 = {"Authorization": f"Bearer {token1}"}

    # Lấy course_id của user1
    courses = client.get("/api/courses", headers=headers1).json()
    course1_id = courses[0]["course_id"]

    # Upload định dạng không hỗ trợ (ví dụ image/png) -> 400
    invalid_file = {"file": ("image.png", b"\x89PNG\r\n", "image/png")}
    res_invalid_type = client.post(
        f"/api/courses/{course1_id}/files",
        files=invalid_file,
        headers=headers1,
    )
    assert res_invalid_type.status_code == 400
    assert res_invalid_type.json()["detail"] == "Unsupported file type"

    # Upload vào course_id không tồn tại -> 404
    valid_file = {"file": ("doc.txt", b"content", "text/plain")}
    res_not_found_course = client.post(
        "/api/courses/99999/files",
        files=valid_file,
        headers=headers1,
    )
    assert res_not_found_course.status_code == 404

    # Download file không tồn tại -> 404
    res_dl_none = client.get("/api/courses/files/99999/download", headers=headers1)
    assert res_dl_none.status_code == 404

    # Xóa file không tồn tại -> 404
    res_del_none = client.delete("/api/courses/files/99999", headers=headers1)
    assert res_del_none.status_code == 404

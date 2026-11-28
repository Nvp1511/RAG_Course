"""
Kiểm tra luồng index / hỏi đáp / xóa với Chroma và BM25 thật, Gemini giả lập.
Dùng DB SQLite tạm riêng, không cần .env hay mạng.
"""
import os
import threading
from concurrent.futures import ThreadPoolExecutor

import pytest
from fastapi import HTTPException
from sqlalchemy import create_engine, event, select
from sqlalchemy.orm import sessionmaker

from app.api import chat as chat_api
from app.api import courses as courses_api
from app.api import documents as documents_api
from app.database import Base
from app.models import ChatMessage, ChatSession, Course, Document
from app.models.user import User
from app.rag import index_store
from app.rag import rag as rag_module
from app.rag.rag import CourseRAG
from app.rag.retrievers.bm25store import BM25Store
from app.rag.vectorstores.chroma import ChromaVectorStore, list_collection_names
from app.schemas.chat import SendMessageRequest


class FakeEmbedder:
    def __init__(self, on_document=None):
        self.on_document = on_document

    def embed(self, texts, input_type="document"):
        if input_type == "document" and self.on_document:
            self.on_document()
        return [[float(len(t)), 1.0, float(sum(map(ord, t)) % 97)] for t in texts]


class FakeGenerator:
    def generate(self, system_prompt, user_message):
        return user_message


@pytest.fixture
def env(tmp_path, monkeypatch):
    monkeypatch.setattr(index_store, "CHROMA_DIR", tmp_path / "chroma")
    monkeypatch.setattr(index_store, "BM25_DIR", tmp_path / "bm25")
    monkeypatch.setattr(rag_module, "GeminiGenerator", FakeGenerator)
    monkeypatch.setattr(rag_module, "get_default_embedder", FakeEmbedder)
    monkeypatch.setattr(rag_module, "is_r2_configured", lambda: False)
    monkeypatch.setattr("app.storage.is_r2_configured", lambda: False)
    monkeypatch.setattr("app.rag.loader._get_markitdown_instance", lambda: None)
    engine = create_engine(
        f"sqlite:///{tmp_path}/t.db", connect_args={"check_same_thread": False}
    )
    event.listen(engine, "connect", lambda c, _: c.execute("PRAGMA foreign_keys=ON"))
    Base.metadata.create_all(engine)
    session_factory = sessionmaker(bind=engine, autoflush=False)

    class Env:
        Session = session_factory
        pool = engine.pool
        user_id = None

        def course(self):
            with session_factory() as db:
                if self.user_id is None:
                    user = User(username="u", email="u@example.com", password_hash="x")
                    db.add(user)
                    db.commit()
                    self.user_id = user.id
                course = Course(user_id=self.user_id, name="c")
                db.add(course)
                db.commit()
                return course.course_id

        def add(self, course_id, name, content):
            with session_factory() as db:
                doc = Document(course_id=course_id, filename=name, filepath="")
                db.add(doc)
                db.flush()
                path = tmp_path / f"{doc.document_id}_{name}"
                path.write_bytes(content)
                doc.filepath = str(path)
                db.commit()
                return doc.document_id

        def index(self, course_id, embedder=None):
            with session_factory() as db:
                return CourseRAG(embedder or FakeEmbedder()).index_course(course_id, db)

        def ask(self, course_id, question="x"):
            return CourseRAG(FakeEmbedder()).ask(course_id, question, top_k=10)["answer"]

        def statuses(self, course_id):
            with session_factory() as db:
                return dict(
                    db.execute(
                        select(Document.filename, Document.status).where(
                            Document.course_id == course_id
                        )
                    ).all()
                )

        def call(self, func, *args):
            with session_factory() as db:
                return func(*args, db=db, current_user=db.get(User, self.user_id))

    return Env()


def test_concurrent_first_index_of_many_courses(env):
    courses = [env.course() for _ in range(10)]
    for i, course_id in enumerate(courses):
        env.add(course_id, "a.txt", f"SECRET{i}x".encode())
    with ThreadPoolExecutor(10) as ex:
        results = list(ex.map(env.index, courses))
    assert all(r["total_chunks"] == 1 for r in results)
    for i, course_id in enumerate(courses):
        answer = env.ask(course_id)
        assert [j for j in range(10) if f"SECRET{j}x" in answer] == [i]


def test_ask_keeps_working_while_reindexing(env):
    course_id = env.course()
    env.add(course_id, "a.txt", b"APPLE")
    env.index(course_id)
    stop = threading.Event()

    def reindex():
        while not stop.is_set():
            env.index(course_id)

    with ThreadPoolExecutor(5) as ex:
        loop = ex.submit(reindex)
        answers = list(ex.map(lambda _: env.ask(course_id), range(60)))
        stop.set()
        loop.result()
    assert all("APPLE" in a for a in answers)
    assert len(list_collection_names(index_store.CHROMA_DIR)) == 1


def test_failed_reindex_keeps_old_index(env):
    course_id = env.course()
    env.add(course_id, "a.txt", b"APPLE")
    env.index(course_id)

    def boom():
        raise RuntimeError("429")

    with pytest.raises(RuntimeError):
        env.index(course_id, FakeEmbedder(boom))
    assert "APPLE" in env.ask(course_id)
    assert len(list_collection_names(index_store.CHROMA_DIR)) == 1


def test_duplicate_filenames(env):
    course_id = env.course()
    env.add(course_id, "a.txt", b"FIRST")
    second = env.add(course_id, "a.txt", b"SECOND")
    assert env.index(course_id)["total_chunks"] == 2
    env.call(documents_api.delete_file, second)
    answer = env.ask(course_id)
    assert "FIRST" in answer and "SECOND" not in answer


def test_bad_files_do_not_break_index_and_are_marked_failed(env):
    course_id = env.course()
    env.add(course_id, "ok.txt", b"GOOD")
    env.add(course_id, "bad.docx", b"PK\x03\x04garbage")
    env.add(course_id, "bad.pdf", b"%PDF-1.4 garbage")
    env.add(course_id, "old.doc", b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1")
    env.add(course_id, "empty.txt", b"")
    result = env.index(course_id)
    assert sorted(result["failed_files"]) == ["bad.docx", "bad.pdf", "empty.txt", "old.doc"]
    assert env.statuses(course_id) == {
        "ok.txt": "indexed", "bad.docx": "failed", "bad.pdf": "failed",
        "old.doc": "failed", "empty.txt": "failed",
    }
    assert "GOOD" in env.ask(course_id)


def test_r2_document_without_r2_config_changes_nothing(env):
    course_id = env.course()
    env.add(course_id, "a.txt", b"APPLE")
    env.index(course_id)
    with env.Session() as db:
        db.add(Document(course_id=course_id, filename="r2.txt", filepath="courses/1/x_r2.txt"))
        db.commit()
    with pytest.raises(RuntimeError):
        env.index(course_id)
    assert env.statuses(course_id) == {"a.txt": "indexed", "r2.txt": "uploaded"}
    assert "APPLE" in env.ask(course_id)


def test_document_uploaded_during_index_is_not_marked_indexed(env):
    course_id = env.course()
    env.add(course_id, "a.txt", b"A")
    env.index(course_id, FakeEmbedder(lambda: env.add(course_id, "late.txt", b"LATE")))
    assert env.statuses(course_id) == {"a.txt": "indexed", "late.txt": "uploaded"}


def test_document_deleted_during_index_does_not_come_back(env):
    course_id = env.course()
    env.add(course_id, "a.txt", b"APPLE")
    doomed = env.add(course_id, "b.txt", b"BANANA")
    env.index(
        course_id,
        FakeEmbedder(lambda: env.call(documents_api.delete_file, doomed)),
    )
    answer = env.ask(course_id)
    assert "APPLE" in answer and "BANANA" not in answer


def test_course_deleted_during_index_leaves_nothing(env):
    course_id = env.course()
    env.add(course_id, "a.txt", b"APPLE")
    env.index(
        course_id,
        FakeEmbedder(lambda: env.call(courses_api.delete_course, course_id)),
    )
    assert list_collection_names(index_store.CHROMA_DIR) == []
    assert not index_store.bm25_path(course_id).exists()


def test_delete_file_needs_no_gemini_and_removes_content(env, monkeypatch):
    course_id = env.course()
    doomed = env.add(course_id, "a.txt", b"APPLE")
    env.add(course_id, "bad.docx", b"PK\x03\x04garbage")
    env.index(course_id)

    def no_gemini():
        raise RuntimeError("Gemini down")

    with monkeypatch.context() as m:
        m.setattr(rag_module, "get_default_embedder", no_gemini)
        env.call(documents_api.delete_file, doomed)
    assert "APPLE" not in env.ask(course_id)


def test_delete_file_rolls_back_when_index_removal_fails(env, monkeypatch):
    course_id = env.course()
    doc = env.add(course_id, "a.txt", b"APPLE")
    env.index(course_id)

    def boom(*args):
        raise OSError("disk")

    with monkeypatch.context() as m:
        m.setattr(index_store, "remove_document", boom)
        with pytest.raises(OSError):
            env.call(documents_api.delete_file, doc)
    assert env.statuses(course_id) == {"a.txt": "indexed"}
    env.call(documents_api.delete_file, doc)
    assert env.statuses(course_id) == {}


@pytest.mark.parametrize("sep", ["/", "\\"])
def test_delete_file_from_index_created_by_old_version(env, sep):
    course_id = env.course()
    doomed = env.add(course_id, "a.txt", b"APPLE")
    env.add(course_id, "b.txt", b"BANANA")
    with env.Session() as db:
        docs = db.scalars(select(Document).order_by(Document.document_id)).all()
        metas = [
            {"source": d.filename, "full_path": sep.join(["tmp", index_store.stored_name(d.filepath)])}
            for d in docs
        ]
    ids, texts = ["0", "1"], ["APPLE", "BANANA"]
    store = ChromaVectorStore(index_store.CHROMA_DIR, f"course_{course_id}", create=True)
    store.add(ids, FakeEmbedder().embed(texts), texts, metas)
    bm25 = BM25Store()
    bm25.build(ids, texts, metas)
    bm25.save(index_store.bm25_path(course_id))

    assert "APPLE" in env.ask(course_id)
    env.call(documents_api.delete_file, doomed)
    answer = env.ask(course_id)
    assert "BANANA" in answer and "APPLE" not in answer

    env.index(course_id)
    assert f"course_{course_id}" not in list_collection_names(index_store.CHROMA_DIR)
    assert "BANANA" in env.ask(course_id)


def test_missing_chroma_collection_falls_back_to_bm25(env):
    course_id = env.course()
    env.add(course_id, "a.txt", b"APPLE")
    env.index(course_id)
    for name in list_collection_names(index_store.CHROMA_DIR):
        index_store.delete_collection(index_store.CHROMA_DIR, name)
    assert "APPLE" in env.ask(course_id)


def test_delete_course_with_chat_history(env):
    course_id = env.course()
    env.add(course_id, "a.txt", b"APPLE")
    with env.Session() as db:
        chat = ChatSession(user_id=env.user_id, course_id=course_id)
        chat.messages = [ChatMessage(role="user", content="hi")]
        db.add(chat)
        db.commit()
    env.call(courses_api.delete_course, course_id)
    with env.Session() as db:
        for model in (Course, Document, ChatSession, ChatMessage):
            assert db.scalars(select(model)).all() == []


def test_failed_course_delete_keeps_files(env, monkeypatch, tmp_path):
    course_id = env.course()
    doc = env.add(course_id, "a.txt", b"APPLE")

    def boom(*args):
        raise OSError("disk")

    monkeypatch.setattr(index_store, "drop_index", boom)
    with pytest.raises(OSError):
        env.call(courses_api.delete_course, course_id)
    assert (tmp_path / f"{doc}_a.txt").exists()


def _chat(env):
    course_id = env.course()
    with env.Session() as db:
        chat = ChatSession(user_id=env.user_id, course_id=course_id)
        db.add(chat)
        db.commit()
        return course_id, chat.id


def test_no_db_connection_held_while_waiting_for_gemini(env, monkeypatch):
    course_id, chat_id = _chat(env)
    env.add(course_id, "a.txt", b"APPLE")
    held = []

    class Spy(FakeGenerator):
        def generate(self, **kwargs):
            held.append(env.pool.checkedout())
            return super().generate(**kwargs)

    monkeypatch.setattr(rag_module, "GeminiGenerator", Spy)
    env.index(course_id, FakeEmbedder(lambda: held.append(env.pool.checkedout())))
    response = env.call(
        chat_api.send_chat_message, course_id, chat_id, SendMessageRequest(question="hi")
    )
    assert response.user_message.content == "hi"
    assert "APPLE" in response.assistant_message.content
    assert held == [0, 0]


def test_chat_deleted_while_answering_returns_404(env, monkeypatch):
    course_id, chat_id = _chat(env)

    class Deleting:
        def ask(self, **kwargs):
            env.call(chat_api.delete_chat_session, course_id, chat_id)
            return {"answer": "x"}

    monkeypatch.setattr(chat_api, "CourseRAG", Deleting)
    with pytest.raises(HTTPException) as err:
        env.call(
            chat_api.send_chat_message, course_id, chat_id, SendMessageRequest(question="hi")
        )
    assert err.value.status_code == 404


# --- Cải tiến hiệu suất / độ tin cậy ---


def test_bm25_is_cached_and_refreshed_after_publish(env):
    course_id = env.course()
    env.add(course_id, "a.txt", b"APPLE")
    env.index(course_id)

    first = index_store.load_bm25(course_id)
    assert index_store.load_bm25(course_id) is first  # lần sau dùng lại bản cache
    assert index_store.load_bm25(course_id, use_cache=False) is not first

    env.add(course_id, "b.txt", b"BANANA")
    env.index(course_id)
    second = index_store.load_bm25(course_id)
    assert second is not first
    assert len(second.documents) == 2


def test_bm25_cache_is_dropped_with_index(env):
    course_id = env.course()
    env.add(course_id, "a.txt", b"APPLE")
    env.index(course_id)
    assert index_store.load_bm25(course_id) is not None
    env.call(courses_api.delete_course, course_id)
    assert index_store.load_bm25(course_id) is None


def test_delete_file_uses_chroma_filter_not_full_scan(env, monkeypatch):
    course_id = env.course()
    doomed = env.add(course_id, "a.txt", b"APPLE")
    env.add(course_id, "b.txt", b"BANANA")
    env.index(course_id)

    def no_scan(self, predicate):
        raise AssertionError("không được quét toàn bộ collection")

    monkeypatch.setattr(ChromaVectorStore, "delete_where", no_scan)
    env.call(documents_api.delete_file, doomed)
    answer = env.ask(course_id)
    assert "APPLE" not in answer and "BANANA" in answer


def test_failed_rag_leaves_no_dangling_user_message(env, monkeypatch):
    course_id, chat_id = _chat(env)

    class Broken:
        def ask(self, **kwargs):
            raise ValueError("boom")

    monkeypatch.setattr(chat_api, "CourseRAG", Broken)
    with pytest.raises(HTTPException) as err:
        env.call(
            chat_api.send_chat_message, course_id, chat_id, SendMessageRequest(question="hi")
        )
    assert err.value.status_code == 500
    with env.Session() as db:
        assert db.scalars(select(ChatMessage)).all() == []


def test_chat_messages_keep_order_user_then_assistant(env, monkeypatch):
    course_id, chat_id = _chat(env)
    env.add(course_id, "a.txt", b"APPLE")
    env.index(course_id)
    response = env.call(
        chat_api.send_chat_message, course_id, chat_id, SendMessageRequest(question="hi")
    )
    assert response.user_message.id < response.assistant_message.id
    assert response.user_message.created_at <= response.assistant_message.created_at


def test_doc_upload_is_rejected(env):
    import io

    from fastapi import UploadFile

    course_id = env.course()
    upload = UploadFile(file=io.BytesIO(b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"), filename="old.doc")
    with pytest.raises(HTTPException) as err:
        env.call(documents_api.upload_file, course_id, upload)
    assert err.value.status_code == 400


def test_needs_reformulation_only_for_short_or_referential_questions():
    assert rag_module.needs_reformulation("Nó hoạt động thế nào?")  # ngắn
    long_independent = (
        "Hãy giải thích chi tiết quy trình huấn luyện mạng nơ ron nhân tạo gồm lan truyền "
        "tiến lan truyền ngược và cập nhật trọng số theo gradient descent"
    )
    assert not rag_module.needs_reformulation(long_independent)
    assert rag_module.needs_reformulation(long_independent + " ở bước trên")


def test_course_locks_are_released_when_unused(env):
    import gc

    for course_id in range(50):
        with index_store.index_lock(course_id):
            with index_store.publish_lock(course_id):
                pass
    gc.collect()
    assert len(index_store._locks) == 0


def test_course_lock_is_exclusive_between_threads(env):
    inside = []
    overlap = []

    def worker():
        with index_store.publish_lock(1):
            inside.append(1)
            overlap.append(len(inside) > 1)
            threading.Event().wait(0.02)
            inside.pop()

    threads = [threading.Thread(target=worker) for _ in range(5)]
    [t.start() for t in threads]
    [t.join() for t in threads]
    assert not any(overlap)


def test_bm25_top_k_order_matches_scores():
    store = BM25Store()
    store.build(
        ids=["1", "2", "3"],
        documents=["apple apple apple", "apple banana", "cherry"],
        metadatas=[{}, {}, {}],
    )
    assert [doc for doc, _ in store.query("apple", 2)] == ["apple apple apple", "apple banana"]


def test_embedder_batches_and_backs_off_on_429(monkeypatch):
    from types import SimpleNamespace

    from google.genai import errors

    from app.rag.embedders import gemini as embedder_module

    monkeypatch.setenv("GEMINI_API_KEY", "test")
    monkeypatch.setenv("GEMINI_EMBED_BATCH_SIZE", "2")
    waits = []
    monkeypatch.setattr(embedder_module.time, "sleep", waits.append)
    embedder = embedder_module.GeminiEmbedder()

    calls = []
    failures = [429, 503]

    def embed_content(model, contents):
        calls.append(list(contents))
        if failures:
            code = failures.pop(0)
            raise errors.ClientError(code, {"error": {"code": code, "message": "x", "status": "X"}})
        return SimpleNamespace(embeddings=[SimpleNamespace(values=[float(len(t))]) for t in contents])

    embedder.client = SimpleNamespace(models=SimpleNamespace(embed_content=embed_content))
    result = embedder.embed(["a", "bb", "ccc"])

    assert result == [[1.0], [2.0], [3.0]]
    assert [len(c) for c in calls] == [2, 2, 2, 1]  # 2 lần lỗi rồi thử lại, sau đó batch cuối
    assert waits == [2.0, 4.0]  # chờ tăng dần, không có sleep cố định giữa các batch


def test_default_embedder_prefers_cloudflare_bge_m3_by_default(monkeypatch):
    monkeypatch.setenv("CF_API_TOKEN", "cfut_test")
    monkeypatch.setenv("CF_ACCOUNT_ID", "acc_123")
    monkeypatch.setenv("GEMINI_API_KEY", "gemini_test")
    monkeypatch.delenv("EMBEDDING_PROVIDER", raising=False)
    rag_module._cloudflare_embedder.cache_clear()
    rag_module._gemini_embedder.cache_clear()

    created = []

    class DummyCF:
        dimension = 1024

        def __init__(self, model_name=None, api_token=None, account_id=None):
            created.append(("cloudflare", model_name, api_token, account_id))

    class DummyGemini:
        def __init__(self):
            created.append(("gemini", None, None, None))

    monkeypatch.setattr(rag_module, "CloudflareEmbedder", DummyCF)
    monkeypatch.setattr(rag_module, "GeminiEmbedder", DummyGemini)

    embedder = rag_module.get_default_embedder()
    assert isinstance(embedder, DummyCF)
    assert created == [
        ("cloudflare", os.environ.get("CF_EMBEDDING_MODEL"), "cfut_test", "acc_123")
    ]

    # Khi đặt EMBEDDING_PROVIDER=gemini thì chuyển sang GeminiEmbedder
    monkeypatch.setenv("EMBEDDING_PROVIDER", "gemini")
    assert isinstance(rag_module.get_default_embedder(), DummyGemini)

    rag_module._cloudflare_embedder.cache_clear()
    rag_module._gemini_embedder.cache_clear()


def test_cloudflare_bge_m3_embedder_and_collection_size_1024(env, monkeypatch):
    import json
    import httpx
    from app.rag.embedders import cloudflare as cf_module

    monkeypatch.setenv("CF_API_TOKEN", "cfut_test")
    monkeypatch.setenv("CF_ACCOUNT_ID", "acc_123")
    monkeypatch.delenv("CF_EMBEDDING_MODEL", raising=False)

    seen_urls = []
    seen_payloads = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen_urls.append(str(request.url))
        body = json.loads(request.content.decode())
        seen_payloads.append(body)
        data = [[0.01 * (idx + 1)] * 1024 for idx in range(len(body["text"]))]
        return httpx.Response(200, json={"success": True, "result": {"shape": [len(data), 1024], "data": data}})

    cf_embedder = cf_module.CloudflareEmbedder()
    cf_embedder.client = httpx.Client(
        base_url="https://api.cloudflare.com/client/v4",
        transport=httpx.MockTransport(handler),
    )

    assert cf_embedder.model_name == "@cf/baai/bge-m3"
    assert cf_embedder.dimension == 1024

    course_id = env.course()
    env.add(course_id, "doc.txt", b"NOI DUNG KHOA HOC BGE M3")
    env.index(course_id, cf_embedder)

    assert seen_urls == ["https://api.cloudflare.com/client/v4/accounts/acc_123/ai/run/@cf/baai/bge-m3"]
    assert seen_payloads[0] == {"text": ["NOI DUNG KHOA HOC BGE M3"], "truncate_inputs": True}

    bm25 = index_store.load_bm25(course_id)
    assert bm25 is not None and bm25.embed_model == "cloudflare:@cf/baai/bge-m3"
    store = index_store.open_vector_store(course_id, bm25)
    assert store.collection.metadata.get("dimension") == 1024
    assert "NOI DUNG KHOA HOC BGE M3" in CourseRAG(cf_embedder).ask(course_id, "BGE M3")["answer"]


def test_embedder_parses_retry_delay_on_resource_exhausted(monkeypatch):
    from types import SimpleNamespace
    from google.genai import errors
    from app.rag.embedders import gemini as embedder_module

    monkeypatch.setenv("GEMINI_API_KEY", "test")
    waits = []
    monkeypatch.setattr(embedder_module.time, "sleep", waits.append)
    embedder = embedder_module.GeminiEmbedder()

    attempts = [0]

    def embed_content(model, contents, config=None):
        attempts[0] += 1
        if attempts[0] == 1:
            raise errors.ClientError(
                429,
                {
                    "error": {
                        "code": 429,
                        "message": "Quota exceeded. Please retry in 42.5s.",
                        "status": "RESOURCE_EXHAUSTED",
                    }
                },
            )
        return SimpleNamespace(embeddings=[SimpleNamespace(values=[1.0]) for _ in contents])

    embedder.client = SimpleNamespace(models=SimpleNamespace(embed_content=embed_content))
    assert embedder.embed(["xin chao"]) == [[1.0]]
    assert waits == [43.5]


def test_local_embedder_qwen3_uses_query_prompt_and_normalizes(monkeypatch):
    from app.rag.embedders import local as local_module

    calls = []

    class DummyST:
        def __init__(self, model_name, device=None, model_kwargs=None):
            self.model_name = model_name
            self.device = device
            self.model_kwargs = model_kwargs
            self.max_seq_length = 32768
            self.prompts = {"query": "Instruct: Given a web search query...\nQuery:"}

        def encode(self, texts, **kwargs):
            calls.append((list(texts), kwargs))
            return [[0.5, 0.5] for _ in texts]

    monkeypatch.setattr(local_module, "SentenceTransformer", DummyST)
    monkeypatch.setenv("LOCAL_EMBEDDING_DEVICE", "cpu")
    embedder = local_module.LocalEmbedder()

    assert embedder.model_name == "Qwen/Qwen3-Embedding-0.6B"
    assert embedder.model.max_seq_length == 1024

    doc_vecs = embedder.embed(["  tài liệu 1  ", ""], input_type="document")
    query_vecs = embedder.embed(["câu hỏi 1"], input_type="query")

    assert doc_vecs == [[0.5, 0.5]]
    assert query_vecs == [[0.5, 0.5]]
    assert calls[0][0] == ["tài liệu 1"]
    assert "prompt_name" not in calls[0][1]
    assert calls[0][1]["normalize_embeddings"] is True
    assert calls[1][1].get("prompt_name") == "query"


def test_dimension_mismatch_falls_back_to_bm25(env):
    course_id = env.course()
    env.add(course_id, "a.txt", b"APPLE")
    # Index bằng vector 3 chiều (FakeEmbedder mặc định)
    env.index(course_id)

    class DifferentDimEmbedder:
        def embed(self, texts, input_type="document"):
            # Trả về vector 5 chiều (giả lập đổi từ Gemini 3072 sang Qwen3 1024 mà chưa re-index)
            return [[1.0, 2.0, 3.0, 4.0, 5.0] for _ in texts]

    answer = CourseRAG(DifferentDimEmbedder()).ask(course_id, "APPLE", top_k=4)["answer"]
    assert "APPLE" in answer

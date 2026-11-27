"""Kiểm tra chuyển model dự phòng của GeminiGenerator (không gọi mạng)."""
from types import SimpleNamespace

import pytest
from google.genai import errors

from app.rag.generators import gemini
from app.rag.generators.gemini import GeminiGenerator


def api_error(code):
    cls = errors.ServerError if code >= 500 else errors.ClientError
    return cls(code, {"error": {"code": code, "message": "x", "status": "X"}})


@pytest.fixture
def make(monkeypatch):
    waits = []
    monkeypatch.setenv("GEMINI_API_KEY", "test")
    monkeypatch.setenv("GEMINI_MODEL", "A")
    monkeypatch.setenv("GEMINI_FALLBACK_MODELS", "B, models/C")
    monkeypatch.setattr(gemini.time, "sleep", waits.append)

    def build(behaviour):
        """behaviour: model -> danh sách kết quả lần lượt (mã lỗi hoặc chuỗi trả lời)."""
        generator = GeminiGenerator()
        calls = []

        def generate_content(model, contents, config):
            calls.append(model)
            result = behaviour[model].pop(0)
            if isinstance(result, int):
                raise api_error(result)
            return SimpleNamespace(text=result)

        generator.client = SimpleNamespace(
            models=SimpleNamespace(generate_content=generate_content)
        )
        return generator, calls, waits

    return build


def test_primary_model_is_used_when_healthy(make):
    generator, calls, _ = make({"A": ["ok"]})
    assert generator.generate("s", "q") == "ok"
    assert calls == ["A"]


@pytest.mark.parametrize("code", [503, 429, 404])
def test_switches_to_fallback_without_waiting(make, code):
    generator, calls, waits = make({"A": [code], "B": ["ok"]})
    assert generator.generate("s", "q") == "ok"
    assert calls == ["A", "B"] and waits == []


def test_second_round_after_all_models_overloaded(make):
    generator, calls, waits = make({"A": [503, "ok"], "B": [503], "C": [503]})
    assert generator.generate("s", "q") == "ok"
    assert calls == ["A", "B", "C", "A"] and len(waits) == 1


def test_retired_model_is_not_retried(make):
    generator, calls, _ = make({"A": [404], "B": [503, "ok"], "C": [503]})
    assert generator.generate("s", "q") == "ok"
    assert calls == ["A", "B", "C", "B"]


def test_raises_transient_error_when_everything_fails(make):
    generator, calls, _ = make({"A": [503, 503], "B": [429, 503], "C": [404]})
    with pytest.raises(errors.ServerError) as err:
        generator.generate("s", "q")
    assert err.value.code == 503
    assert calls == ["A", "B", "C", "A", "B"]


def test_all_models_retired(make):
    generator, calls, waits = make({"A": [404], "B": [404], "C": [404]})
    with pytest.raises(errors.ClientError):
        generator.generate("s", "q")
    assert calls == ["A", "B", "C"] and waits == []


@pytest.mark.parametrize("code", [400, 401, 403])
def test_permanent_error_is_raised_immediately(make, code):
    generator, calls, _ = make({"A": [code]})
    with pytest.raises(errors.ClientError):
        generator.generate("s", "q")
    assert calls == ["A"]


def test_model_list_is_normalized_and_deduplicated(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "test")
    monkeypatch.setenv("GEMINI_MODEL", "models/gemini-2.5-flash")
    monkeypatch.setenv("GEMINI_FALLBACK_MODELS", "gemini-3.5-flash-lite, ,gemini-3.6-flash")
    assert GeminiGenerator().models == ["gemini-3.5-flash-lite", "gemini-3.6-flash"]


def test_fallback_can_be_disabled(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "test")
    monkeypatch.setenv("GEMINI_MODEL", "A")
    monkeypatch.setenv("GEMINI_FALLBACK_MODELS", "")
    assert GeminiGenerator().models == ["A"]

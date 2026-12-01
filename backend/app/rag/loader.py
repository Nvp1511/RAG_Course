import logging
import os
from functools import lru_cache
from pathlib import Path
from typing import Any

from docx import Document as DocxDocument
from pypdf import PdfReader

try:
    from markitdown import MarkItDown
    from openai import OpenAI
    HAS_MARKITDOWN = True
except ImportError:
    HAS_MARKITDOWN = False

logger = logging.getLogger(__name__)

# PDF lớn đọc bằng pdfplumber/pdfminer (MarkItDown) rất chậm; vượt ngưỡng này ưu tiên pypdf trực tiếp.
DEFAULT_PDF_MARKITDOWN_MAX_BYTES = 1_500_000


def _int_env(name: str, default: int) -> int:
    try:
        return max(0, int(os.environ.get(name, default)))
    except ValueError:
        return default


def _describe_slide_images_enabled() -> bool:
    return os.environ.get("DESCRIBE_SLIDE_IMAGES", "").strip().lower() in {
        "1",
        "true",
        "yes",
        "on",
    }


@lru_cache(maxsize=2)
def _gemini_openai_client(api_key: str) -> Any:
    # Tận dụng endpoint tương thích OpenAI của Google Gemini để MarkItDown nhận diện và đọc hình ảnh
    return OpenAI(
        api_key=api_key,
        base_url="https://generativelanguage.googleapis.com/v1beta/openai/",
    )


@lru_cache(maxsize=1)
def _get_markitdown_instance() -> Any:
    """Dùng chung một MarkItDown cơ bản (không gắn LLM) cho tài liệu văn bản/slide/bảng tính."""
    if not HAS_MARKITDOWN:
        return None
    return MarkItDown()


@lru_cache(maxsize=2)
def _get_vision_markitdown_instance(api_key: str) -> Any:
    """MarkItDown có gắn Gemini Vision dành riêng cho file ảnh (hoặc slide khi bật cấu hình)."""
    if not HAS_MARKITDOWN:
        return None
    try:
        return MarkItDown(
            llm_client=_gemini_openai_client(api_key),
            llm_model="gemini-2.5-flash",
            llm_prompt="Mô tả chi tiết nội dung, văn bản, bảng biểu hoặc sơ đồ trong hình ảnh này bằng tiếng Việt.",
        )
    except Exception as err:
        logger.warning("Không thể khởi tạo MarkItDown với Gemini LLM client: %s. Dùng chế độ mặc định.", err)
        return _get_markitdown_instance()


class Loader:
    def __init__(self):
        self.md = _get_markitdown_instance()
        api_key = (os.environ.get("GEMINI_API_KEY") or "").strip()
        self.md_vision = (
            _get_vision_markitdown_instance(api_key)
            if self.md is not None and api_key
            else self.md
        )

    def read_pdf(self, path: Path) -> str:
        """
        PDF vừa/nhỏ: đọc bằng MarkItDown để trích xuất bảng; nếu file rỗng lớp chữ thì không đọc lại bằng pypdf.
        PDF lớn hoặc khi MarkItDown lỗi/tắt: đọc thẳng một lượt bằng pypdf để tránh nghẽn CPU.
        """
        max_bytes = _int_env("PDF_MARKITDOWN_MAX_BYTES", DEFAULT_PDF_MARKITDOWN_MAX_BYTES)
        if self.md is not None and path.stat().st_size <= max_bytes:
            try:
                res = self.md.convert(str(path))
                return res.text_content or ""
            except Exception as err:
                logger.info("MarkItDown không thể đọc file PDF %s (%s). Dùng fallback pypdf.", path.name, err)

        reader = PdfReader(path)
        return "\n".join(page.extract_text() or "" for page in reader.pages)

    def read_text_file(self, path: Path) -> str:
        return path.read_text(encoding="utf-8", errors="ignore")

    def read_docs(self, path: Path) -> str:
        """Đọc file Word (.docx) bằng MarkItDown để giữ nguyên bảng biểu, fallback sang python-docx trích xuất cả bảng."""
        if self.md:
            try:
                res = self.md.convert(str(path))
                if res.text_content and res.text_content.strip():
                    return res.text_content
            except Exception as err:
                logger.info("MarkItDown không thể đọc file docx %s (%s). Dùng fallback python-docx.", path.name, err)

        doc = DocxDocument(str(path))
        lines: list[str] = []

        # Đọc các đoạn văn
        for para in doc.paragraphs:
            text = para.text.strip()
            if not text:
                continue
            style = para.style.name if para.style else ""
            if style.startswith("Heading"):
                level = style.replace("Heading ", "").strip()
                level = int(level) if level.isdigit() else 1
                lines.append(f"{'#' * min(level, 3)} {text}")
            else:
                lines.append(text)

        # Đọc bảng biểu thành Markdown Table
        for table in doc.tables:
            table_lines: list[str] = []
            for row_idx, row in enumerate(table.rows):
                cells = [cell.text.replace("\n", " ").strip() for cell in row.cells]
                if not any(cells):
                    continue
                row_str = "| " + " | ".join(cells) + " |"
                table_lines.append(row_str)
                if row_idx == 0:
                    sep = "| " + " | ".join(["---"] * len(cells)) + " |"
                    table_lines.append(sep)
            if table_lines:
                lines.append("\n" + "\n".join(table_lines) + "\n")

        return "\n".join(lines)

    def read_image(self, path: Path) -> str:
        """Đọc hình ảnh (.png, .jpg, .jpeg) bằng MarkItDown kết hợp Gemini Vision."""
        converter = self.md_vision or self.md
        if converter:
            try:
                res = converter.convert(str(path))
                if res.text_content and res.text_content.strip():
                    return res.text_content
            except Exception as err:
                logger.warning("Không thể đọc hình ảnh %s qua MarkItDown: %s", path.name, err)
        return ""

    def read_general(self, path: Path) -> str:
        """Đọc các định dạng phong phú khác như .pptx, .xlsx qua MarkItDown (mặc định không gọi LLM cho từng ảnh trong slide)."""
        use_vision = path.suffix.lower() == ".pptx" and _describe_slide_images_enabled()
        converter = (self.md_vision if use_vision else self.md) or self.md
        if converter:
            try:
                res = converter.convert(str(path))
                if res.text_content and res.text_content.strip():
                    return res.text_content
            except Exception as err:
                logger.warning("Không thể đọc file %s qua MarkItDown: %s", path.name, err)
        return ""

    def load_file(self, path: Path) -> str:
        """Đọc nội dung một file. Ném lỗi nếu file hỏng hoặc định dạng không hỗ trợ."""
        suffix = path.suffix.lower()
        if suffix in {".txt", ".md"}:
            content = self.read_text_file(path)
        elif suffix == ".pdf":
            content = self.read_pdf(path)
        elif suffix == ".docx":
            content = self.read_docs(path)
        elif suffix in {".png", ".jpg", ".jpeg"}:
            content = self.read_image(path)
        elif suffix in {".pptx", ".xlsx"}:
            content = self.read_general(path)
        else:
            raise ValueError(f"Định dạng {suffix} chưa được hỗ trợ")

        content = (content or "").strip()
        # Gặp PDF/Office hỏng, MarkItDown có thể trả về nguyên dữ liệu thô của file như văn bản
        if suffix not in {".txt", ".md"} and content.startswith(("%PDF-", "PK\x03\x04")):
            raise ValueError("File bị hỏng, không trích xuất được văn bản")
        return content

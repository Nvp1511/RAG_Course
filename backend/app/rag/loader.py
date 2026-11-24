import logging
import os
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


def _get_markitdown_instance() -> Any:
    if not HAS_MARKITDOWN:
        return None

    api_key = os.environ.get("GEMINI_API_KEY")
    if api_key:
        try:
            # Tận dụng endpoint tương thích OpenAI của Google Gemini để MarkItDown nhận diện và đọc hình ảnh
            client = OpenAI(
                api_key=api_key,
                base_url="https://generativelanguage.googleapis.com/v1beta/openai/",
            )
            return MarkItDown(
                llm_client=client,
                llm_model="gemini-2.5-flash",
                llm_prompt="Mô tả chi tiết nội dung, văn bản, bảng biểu hoặc sơ đồ trong hình ảnh này bằng tiếng Việt.",
            )
        except Exception as err:
            logger.warning("Không thể khởi tạo MarkItDown với Gemini LLM client: %s. Dùng chế độ mặc định.", err)

    return MarkItDown()


try:
    from markitdown import MarkItDown
    from openai import OpenAI
    HAS_MARKITDOWN = True
except ImportError:
    HAS_MARKITDOWN = False

logger = logging.getLogger(__name__)


def _get_markitdown_instance() -> Any:
    if not HAS_MARKITDOWN:
        return None

    api_key = os.environ.get("GEMINI_API_KEY")
    if api_key:
        try:
            client = OpenAI(
                api_key=api_key,
                base_url="https://generativelanguage.googleapis.com/v1beta/openai/",
            )
            return MarkItDown(
                llm_client=client,
                llm_model="gemini-2.5-flash",
                llm_prompt="Mô tả chi tiết nội dung, văn bản, bảng biểu hoặc sơ đồ trong hình ảnh này bằng tiếng Việt.",
            )
        except Exception as err:
            logger.warning("Không thể khởi tạo MarkItDown với Gemini LLM client: %s. Dùng chế độ mặc định.", err)

    return MarkItDown()


class Loader:
    def __init__(self, doc_dir: str | Path):
        self.doc_dir = Path(doc_dir)
        self.md = _get_markitdown_instance()

    def read_pdf(self, path: Path) -> str:
        """Đọc PDF bằng MarkItDown (có trích xuất bảng), nếu lỗi/thiếu thư viện phụ thuộc thì fallback sang pypdf."""
        if self.md:
            try:
                res = self.md.convert(str(path))
                if res.text_content and res.text_content.strip():
                    return res.text_content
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
        if self.md:
            try:
                res = self.md.convert(str(path))
                if res.text_content and res.text_content.strip():
                    return res.text_content
            except Exception as err:
                logger.warning("Không thể đọc hình ảnh %s qua MarkItDown: %s", path.name, err)
        return ""

    def read_general(self, path: Path) -> str:
        """Đọc các định dạng phong phú khác như .pptx, .xlsx qua MarkItDown."""
        if self.md:
            try:
                res = self.md.convert(str(path))
                if res.text_content and res.text_content.strip():
                    return res.text_content
            except Exception as err:
                logger.warning("Không thể đọc file %s qua MarkItDown: %s", path.name, err)
        return ""

    def load_documents(self) -> list[dict[str, str]]:
        if not self.doc_dir.exists():
            return []
        documents = []
        for file_path in self.doc_dir.iterdir():
            if file_path.is_dir():
                continue
            suffix = file_path.suffix.lower()
            content = ""

            if suffix in {".txt", ".md"}:
                content = self.read_text_file(file_path)
            elif suffix == ".pdf":
                content = self.read_pdf(file_path)
            elif suffix in {".docx", ".doc"}:
                content = self.read_docs(file_path)
            elif suffix in {".png", ".jpg", ".jpeg"}:
                content = self.read_image(file_path)
            elif suffix in {".pptx", ".xlsx"}:
                content = self.read_general(file_path)
            else:
                continue

            if content and content.strip():
                documents.append({
                    "content": content.strip(),
                    "source": str(file_path),
                })
        return documents

        
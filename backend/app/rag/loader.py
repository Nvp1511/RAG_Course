from pathlib import Path
from pypdf import PdfReader
from docx import Document as DocxDocument

class Loader:
    def __init__(self, doc_dir: str | Path):
        self.doc_dir = Path(doc_dir)

    def read_pdf(self,path: Path):
        reader = PdfReader(path)
        return "\n".join(page.extract_text() or "" for page in reader.pages)

    def read_text_file(self,path: Path):
        return path.read_text(encoding="utf-8", errors="ignore")

    def read_docs(self, path: Path):
        doc = DocxDocument(str(path))
        lines = []
        for para in doc.paragraphs:
            if not para.text.strip():
                continue
            style = para.style.name if para.style else ""
            if style.startswith("Heading"):
                level = style.replace("Heading ", "").strip()
                level = int(level) if level.isdigit() else 1
                lines.append(f"{'#' * min(level, 3)} {para.text}")
            else:
                lines.append(para.text)
        return "\n".join(lines)
    
    def load_documents(self):
        if not self.doc_dir.exists():
            return []
        documents = []
        for file_path in self.doc_dir.iterdir():
            suffix = file_path.suffix.lower()
            if suffix in {".txt", ".md"}:
                content = self.read_text_file(file_path)
                    
            elif suffix == ".pdf":
                content = self.read_pdf(file_path)

            elif suffix == ".docx":
                content = self.read_docs(file_path)

            else:
                continue

            if content.strip():
                documents.append({
                    "content": content,
                    "source": str(file_path),})
        return documents

        
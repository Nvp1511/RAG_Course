import re

class Splitter:
    def __init__(self, chunk_size = 500, chunk_overlap = 50):
        self.chunk_size = chunk_size
        self.chunk_overlap = chunk_overlap

    def has_real_headings(self,text: str, min_headings: int = 2) -> bool:
        """Kiểm tra text có đủ heading markdown để chunk theo cấu trúc không."""
        headings = re.findall(r'^#{1,3}\s+.+$', text, re.MULTILINE)
        return len(headings) >= min_headings

    def chunk_by_sentence(self,text:str):
        sentences = re.split(r'(?<=[.!?])\s+', text)
        chunks = []
        current = []
        current_len = 0

        for sent in sentences:
            sent_len = len(sent.split())
            if current_len + sent_len > self.chunk_size and current:
                chunks.append(" ".join(current))
                overlap_sents, overlap_len = [],0
                for s in reversed(current):
                    overlap_len += len(s.split())
                    overlap_sents.insert(0,s)
                    if overlap_len >= self.chunk_overlap:
                        break;
                current, current_len = overlap_sents, overlap_len
            current.append(sent)
            current_len += sent_len

        if current :
            chunks.append(" ".join(current))
        return chunks

    def chunk_by_heading(self,text: str):
        sections = re.split(r'\n(?=#{1,3}\s)', text)
        chunks = []
        for section in sections:
            words = section.split()
            if len(words) <= self.chunk_size:
                if section.strip():
                    chunks.append(section.strip())
            else:
                chunks.extend(self.chunk_by_sentence(section))
        return chunks

    def chunk_text(self,text: str):
        if self.has_real_headings(text):
            return self.chunk_by_heading(text)
        return self.chunk_by_sentence(text)

/** Chuyển dữ liệu từ API backend sang kiểu dùng trong giao diện. */
import type { ApiChatSession, ApiDocument } from './api.ts';
import { friendlyIndexMessage, type Citation, type Conversation, type SourceDocument } from './domain.ts';

/** Chỉ tài liệu đã index mới chọn được để hỏi; tài liệu mới tải lên/đang index hiện tiến trình, lỗi hiện lý do và nút "Chuẩn bị lại". */
export function mapApiDocs(apiDocs: ApiDocument[], courseId: string): SourceDocument[] {
  return apiDocs.map(d => {
    const status = d.status === 'indexed' ? 'ready' : d.status === 'failed' ? 'failed' : 'processing';
    const statusText =
      status === 'ready'
        ? 'Sẵn sàng để hỏi'
        : status === 'failed'
          ? d.error
            ? friendlyIndexMessage(d.error)
            : 'Không đọc được nội dung tệp'
          : 'Đang chuẩn bị…';
    return {
      id: String(d.document_id),
      documentId: d.document_id,
      courseId,
      name: d.filename,
      status,
      statusText,
      ...(d.error ? { errorDetail: d.error } : {}),
    };
  });
}

/** Tin nhắn được tải riêng khi mở cuộc trò chuyện. */
export function mapApiSessions(sessions: ApiChatSession[], courseId: string): Conversation[] {
  return sessions.map(s => ({
    id: String(s.id),
    sessionId: s.id,
    courseId,
    title: s.title,
    messages: [],
    updatedAt: s.updated_at || s.created_at,
  }));
}

/** Backend ghi nguồn cuối câu trả lời dạng [Nguồn: tên_file]; đối chiếu với danh sách tài liệu. */
export function parseCitations(content: string, docs: SourceDocument[]): Citation[] {
  const citations: Citation[] = [];
  const seen = new Set<string>();
  const add = (doc: SourceDocument) => {
    if (seen.has(doc.id)) return;
    seen.add(doc.id);
    citations.push({ documentId: doc.id, filename: doc.name, excerpt: '' });
  };

  const regex = /\[Nguồn:\s*([^\]]+)\]/gi;
  let match;
  while ((match = regex.exec(content)) !== null) {
    const rawName = match[1].trim().toLowerCase();
    const doc = docs.find(d => {
      const name = d.name.toLowerCase();
      return name === rawName || name.includes(rawName) || rawName.includes(name);
    });
    if (doc) add(doc);
  }

  if (citations.length === 0) {
    for (const doc of docs) {
      if (doc.name && content.toLowerCase().includes(doc.name.toLowerCase())) add(doc);
    }
  }
  return citations;
}

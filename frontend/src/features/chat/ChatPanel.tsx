import { useEffect, useRef } from 'react';
import { ArrowUp, BookOpen, Plus, ChevronRight, Lightbulb, MessageSquarePlus, Copy, LoaderCircle, Sparkles, FileText, Check, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import type { Citation, Course, Message } from '../../lib/demo-domain';

export function ChatPanel({ course, messages, draft, setDraft, selectedCount, hasDocuments, pending, onSend, onRetry, notify, onCitation, onSources, onUpload, hasSample, suggestions }: { course: Course; messages: Message[]; draft: string; setDraft: (text: string) => void; selectedCount: number; hasDocuments: boolean; pending: boolean; onSend: (question: string) => void; onRetry: () => void; notify: (text: string) => void; onCitation: (citation: Citation) => void; onSources: () => void; onUpload: (files: File[]) => void; hasSample: boolean; suggestions: string[] }) {
  const scroll = useRef<HTMLDivElement>(null); const bottom = useRef(true); const input = useRef<HTMLTextAreaElement>(null);
  const uploadInput = useRef<HTMLInputElement>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (copyTimer.current) clearTimeout(copyTimer.current); }, []);
  const firstMessageId = messages[0]?.id;
  useEffect(() => { bottom.current = true; }, [firstMessageId]);
  useEffect(() => {
    if (!scroll.current) return;
    if (!messages.length) { scroll.current.scrollTop = 0; bottom.current = true; }
    else if (bottom.current) scroll.current.scrollTop = scroll.current.scrollHeight;
  }, [firstMessageId, messages.length, pending]);
  const interrupted = !pending && (messages.at(-1)?.role === 'user' || messages.at(-1)?.failed);
  function submit() { if (draft.trim() && selectedCount && !pending) onSend(draft.trim()); }
  return <section className="chat-panel panel" aria-label={`Trò chuyện môn ${course.name}`}><header className="panel-heading"><h2>Trò chuyện</h2><span className="panel-meta"><span className="status-dot" /> {selectedCount} nguồn đã chọn</span></header><div className="chat-scroll" ref={scroll} onScroll={() => { if (!messages.length) return; const el = scroll.current!; bottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 100; }}>
    {messages.length === 0 ? <div className={`chat-welcome ${selectedCount ? 'chat-welcome-ready' : 'chat-welcome-empty'}`}>
      <div className={`welcome-symbol theme-${course.color}`}><BookOpen size={34} strokeWidth={1.4} /></div>
      <span className="mini-label">KHÔNG GIAN HỌC TẬP</span>
      <h3>{course.name}</h3>
      <p>{course.description || 'Tập hợp nguồn tài liệu và bắt đầu khám phá kiến thức.'}</p>
      <div className="welcome-source-count"><FileText size={14} /> {selectedCount} nguồn sẵn sàng cho cuộc trò chuyện</div>
      {selectedCount > 0 ? <>
        {!hasSample && <div className="notebook-summary"><p>Tài liệu tự thêm chưa được phân tích. Câu trả lời hiện chỉ minh họa từ dữ liệu mẫu.</p></div>}
        <div className="welcome-divider" /><h4>Bạn muốn tìm hiểu điều gì?</h4><p className="welcome-subtitle">Chọn một gợi ý hoặc bắt đầu bằng câu hỏi của bạn.</p>
        <div className="suggestion-list" aria-label="Câu hỏi gợi ý">{suggestions.map((question, index) => <button key={question} title={question} onClick={() => { if (selectedCount && !pending) onSend(question); else { setDraft(question); input.current?.focus(); } }}><span>{index === 0 ? <Lightbulb size={17} /> : index === 1 ? <FileText size={17} /> : <MessageSquarePlus size={17} />}</span>{question}<ChevronRight size={16} /></button>)}</div>
      </> : <div className="notebook-empty">
        <p>{hasDocuments ? 'Chọn tài liệu sẵn sàng ở cột Nguồn để bắt đầu đặt câu hỏi và đối chiếu nội dung.' : 'Thêm giáo trình, bài giảng hoặc tài liệu của môn học. Các nguồn được chọn sẽ dùng cho cuộc trò chuyện của bạn.'}</p>
        {hasDocuments ? <button className="button button-secondary" onClick={onSources}><BookOpen size={16} /> Chọn nguồn tài liệu</button> : <>
          <input ref={uploadInput} type="file" multiple accept=".pdf,.docx" className="visually-hidden" aria-label="Thêm tài liệu cho môn học" onChange={e => { onUpload(Array.from(e.target.files || [])); e.target.value = ''; }} />
          <button className="button button-secondary" onClick={() => uploadInput.current?.click()}><Plus size={17} /> Thêm tài liệu</button>
          <span className="welcome-file-hint">PDF, DOCX · Tối đa 20 MB/tệp</span>
        </>}
      </div>}
    </div> : <div className="messages">{messages.map(message => <article key={message.id} className={`message message-${message.role} ${message.failed ? 'message-failed' : ''}`}><div className="message-byline">{message.role === 'assistant' ? <span className="assistant-avatar"><Sparkles size={14} /></span> : <span className="user-avatar-small">B</span>}<strong>{message.role === 'assistant' ? 'RAG Course' : 'Bạn'}</strong>{message.role === 'assistant' && <span className="answer-demo-label">Câu trả lời mẫu</span>}</div><div className="message-content">{message.content}</div>{message.citations.length > 0 && <div className="message-citations">{message.citations.map((citation, i) => <button key={`${citation.documentId}-${citation.page}-${i}`} onClick={() => onCitation(citation)}><span>{i + 1}</span><FileText size={13} /><strong>{citation.filename}</strong><small>tr. {citation.page}</small></button>)}</div>}{message.role === 'assistant' && <button className="copy-answer" onClick={async () => { try { await navigator.clipboard.writeText(message.content); setCopied(message.id); if (copyTimer.current) clearTimeout(copyTimer.current); copyTimer.current = setTimeout(() => setCopied(current => current === message.id ? null : current), 2000); } catch { setCopied(null); notify('Không sao chép được. Bạn có thể chọn nội dung câu trả lời và nhấn Ctrl+C.'); } }} aria-label="Sao chép câu trả lời">{copied === message.id ? <Check size={14} /> : <Copy size={14} />} {copied === message.id ? 'Đã sao chép' : 'Sao chép'}</button>}</article>)}{interrupted && <div className="chat-interrupted"><p role="status">{messages.at(-1)?.failed ? 'Phản hồi chưa thành công. Bạn có thể thử lại với các nguồn đang chọn.' : 'Phản hồi đã dừng khi rời cuộc trò chuyện. Bạn có thể thử lại với các nguồn đang chọn.'}</p><button className="text-button" disabled={!selectedCount} onClick={onRetry}><RefreshCw size={14} /> Thử lại câu trả lời</button></div>}{pending && <div className="chat-pending" role="status"><span className="assistant-avatar"><Sparkles size={14} /></span><span>Đang chuẩn bị câu trả lời mẫu</span><span className="pending-dots" aria-hidden="true"><i /><i /><i /></span></div>}</div>}
    </div><footer className="chat-footer">{!selectedCount && <button className="no-sources-note" onClick={onSources}><FileText size={15} /> Chọn ít nhất một nguồn sẵn sàng để bắt đầu.</button>}<div className={`composer ${selectedCount ? '' : 'composer-inactive'}`}><textarea ref={input} aria-label="Nhập câu hỏi" placeholder={selectedCount ? 'Hỏi bất cứ điều gì về tài liệu của bạn…' : 'Chọn nguồn tài liệu để đặt câu hỏi…'} value={draft} maxLength={2000} rows={2} onChange={e => setDraft(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && e.nativeEvent.keyCode !== 229) { e.preventDefault(); submit(); } }} /><div className="composer-bottom"><span>{selectedCount} nguồn <span className="composer-hint">· Shift + Enter để xuống dòng</span></span><button aria-label="Gửi câu hỏi" className="send-button" disabled={!draft.trim() || !selectedCount || pending} onClick={submit}>{pending ? <LoaderCircle size={17} className="spin" /> : <ArrowUp size={19} />}</button></div></div><p className="chat-disclaimer"><Sparkles size={11} /> Chế độ demo · Câu trả lời mẫu, không gọi AI. Hãy đối chiếu với nguồn.</p></footer></section>;
}

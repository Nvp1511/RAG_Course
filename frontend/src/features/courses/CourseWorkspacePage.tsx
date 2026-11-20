import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { ArrowLeft, PanelLeft, PanelRightOpen, PanelRightClose } from 'lucide-react';
import { Modal } from '../../components/Modal';
import { WorkspaceResizer } from './WorkspaceResizer';
import { SourceList } from '../documents/SourceList';
import { DocumentViewer } from '../documents/DocumentViewer';
import { ChatPanel } from '../chat/ChatPanel';
import { ChatHistoryPanel } from '../chat/ChatHistoryPanel';
import { CourseIcon } from './CoursesPage';
import { createDemoAnswer, lessonText, readySourceIds, validateFile, type Course, type DemoState, type SourceDocument, type Citation, type Conversation } from '../../lib/demo-domain';

export interface WorkspaceMemory { draft: string; selected: string[]; conversationId: string | null }
export function CourseWorkspacePage({ course, state, update, onBack, notify, files, memory, mode, panelWidths, onResize }: { course: Course; state: DemoState; update: (fn: (s: DemoState) => DemoState) => Promise<void>; onBack: () => void; notify: (text: string) => void; files: Map<string, File>; memory: Map<string, WorkspaceMemory>; mode: string; panelWidths: { left: number; right: number }; onResize: (side: 'left' | 'right', width: number) => void }) {
  const saved = memory.get(course.id);
  const [selected, setSelected] = useState(new Set(saved?.selected || readySourceIds(state.documents, course.id)));
  const [draft, setDraft] = useState(saved?.draft || '');
  const [conversationId, setConversationId] = useState<string | null>(saved?.conversationId || null);
  const [citation, setCitation] = useState<Citation | null>(null);
  const [deleting, setDeleting] = useState<SourceDocument | null>(null);
  const [deletingConversation, setDeletingConversation] = useState<Conversation | null>(null);
  const [historyVisible, setHistoryVisible] = useState(window.innerWidth > 850);
  const [rightPanelVisible, setRightPanelVisible] = useState(window.innerWidth > 1180);
  const grid = useRef<HTMLDivElement>(null);
  const [gridWidth, setGridWidth] = useState(window.innerWidth - 32);
  const leftMax = Math.max(220, Math.min(420, Math.floor(gridWidth * .28)));
  const rightMax = Math.max(260, Math.min(520, Math.floor(gridWidth * .35)));
  const leftWidth = Math.min(panelWidths.left, leftMax);
  const rightWidth = Math.min(panelWidths.right, rightMax);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setGridWidth(entry.contentRect.width));
    if (grid.current) observer.observe(grid.current);
    const compact = matchMedia('(max-width: 850px)');
    const closeOverlays = () => { if (compact.matches) { setHistoryVisible(false); setRightPanelVisible(false); } };
    compact.addEventListener('change', closeOverlays);
    return () => { observer.disconnect(); compact.removeEventListener('change', closeOverlays); };
  }, []);
  const rightPanelToggle = useRef<HTMLButtonElement>(null);
  const historyToggle = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (rightPanelVisible && window.innerWidth <= 1180) grid.current?.querySelector<HTMLButtonElement>(citation ? '.viewer-panel .panel-heading button' : '.sources-panel .panel-heading button')?.focus();
  }, [rightPanelVisible, citation]);
  useEffect(() => {
    function escape(event: KeyboardEvent) {
      if (event.key !== 'Escape' || event.defaultPrevented || document.querySelector('dialog[open], .dropdown')) return;
      if (rightPanelVisible && window.innerWidth <= 1180) {
        event.preventDefault(); setRightPanelVisible(false); rightPanelToggle.current?.focus();
      } else if (historyVisible && window.innerWidth <= 850) {
        event.preventDefault(); setHistoryVisible(false); requestAnimationFrame(() => historyToggle.current?.focus());
      }
    }
    document.addEventListener('keydown', escape);
    return () => document.removeEventListener('keydown', escape);
  }, [rightPanelVisible, historyVisible]);
  const [pending, setPending] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sending = useRef(false);
  const currentUi = useRef<WorkspaceMemory>({ draft, selected: [...selected], conversationId });
  currentUi.current = { draft, selected: [...selected], conversationId };
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); memory.set(course.id, currentUi.current); }, [course.id, memory]);
  const documents = state.documents.filter(doc => doc.courseId === course.id);
  const selectedDocuments = documents.filter(doc => selected.has(doc.id) && doc.status === 'ready');
  const sample = selectedDocuments.find(doc => doc.fixture && lessonText[doc.fixture]);
  const lesson = sample?.fixture ? lessonText[sample.fixture] : undefined;
  const suggestions = lesson
    ? [`Giải thích ${lesson.title.toLocaleLowerCase('vi')}`, `Tóm tắt ${lesson.title.toLocaleLowerCase('vi')}`, `Cho ví dụ về ${lesson.title.toLocaleLowerCase('vi')}`]
    : ['Giải thích các khái niệm chính', 'Tóm tắt nội dung tài liệu', 'Cho tôi một ví dụ dễ hiểu'];
  const conversations = state.conversations.filter(c => c.courseId === course.id).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const active = conversations.find(c => c.id === conversationId);
  function upload(incoming: File[]) {
    const added: SourceDocument[] = [];
    const notices: string[] = [];
    if (incoming.length > 10) notices.push(`Bỏ qua ${incoming.length - 10} tệp vượt giới hạn 10 tệp mỗi lần.`);
    for (const file of incoming.slice(0, 10)) {
      const error = validateFile(file); if (error) { notices.push(`${file.name}: ${error}`); continue; }
      if (documents.some(d => d.name === file.name && d.size === file.size) || added.some(d => d.name === file.name && d.size === file.size)) { notices.push(`${file.name}: tài liệu đã có trong môn học.`); continue; }
      const id = crypto.randomUUID(); files.set(id, file);
      added.push({ id, courseId: course.id, name: file.name, size: file.size, status: mode === 'error' ? 'failed' : 'processing', local: true, readyAt: Date.now() + (mode === 'slow' ? 6500 : 1400) });
    }
    if (added.length) {
      update(s => ({ ...s, documents: [...s.documents, ...added] }));
      setSelected(prev => new Set([...prev, ...added.map(doc => doc.id)]));
      notices.unshift(`Đã chọn ${added.length} tệp cục bộ. Trạng thái xử lý là mô phỏng, chưa gửi lên server.`);
    }
    if (notices.length) notify(notices.join(" "));
  }
  function openRightPanel() { setRightPanelVisible(true); if (window.innerWidth <= 850) setHistoryVisible(false); }
  function openSources() { setCitation(null); openRightPanel(); }
  function openHistory() { setHistoryVisible(true); if (window.innerWidth <= 850) setRightPanelVisible(false); requestAnimationFrame(() => grid.current?.querySelector<HTMLButtonElement>('.chat-history-panel .icon-button')?.focus()); }
  function closeHistory() { setHistoryVisible(false); requestAnimationFrame(() => historyToggle.current?.focus()); }
  function openCitation(next: Citation) { setCitation(next); openRightPanel(); }
  function closeRightPanel() { setRightPanelVisible(false); rightPanelToggle.current?.focus(); }
  function viewDocument(doc: SourceDocument) { openCitation({ documentId: doc.id, filename: doc.name, page: 1, excerpt: doc.excerpt || '' }); }
  function send(question: string, retry = false) {
    if (sending.current || !selectedDocuments.length || !question.trim()) return;
    if (retry && active?.messages.at(-1)?.role !== 'user' && !active?.messages.at(-1)?.failed) return;
    sending.current = true; setPending(true);
    const id = conversationId || crypto.randomUUID();
    if (!retry) {
      const userMessage = { id: crypto.randomUUID(), role: 'user' as const, content: question, citations: [] };
      const stamp = new Date().toISOString();
      update(s => { const existing = s.conversations.find(c => c.id === id); return { ...s, conversations: existing ? s.conversations.map(c => c.id === id ? { ...c, messages: [...c.messages, userMessage], updatedAt: stamp } : c) : [...s.conversations, { id, courseId: course.id, title: question.slice(0, 64), messages: [userMessage], updatedAt: stamp }] }; });
      setDraft('');
    }
    if (retry && active?.messages.at(-1)?.failed) update(s => ({ ...s, conversations: s.conversations.map(c => c.id === id ? { ...c, messages: c.messages.slice(0, -1) } : c) }));
    setConversationId(id);
    const answer = createDemoAnswer(question, selectedDocuments);
    timer.current = setTimeout(async () => {
      await update(s => ({ ...s, conversations: s.conversations.map(c => c.id === id && c.courseId === course.id ? { ...c, messages: [...c.messages, { id: crypto.randomUUID(), role: 'assistant', ...(mode === 'error' ? { content: 'Không thể tạo phản hồi trong kịch bản lỗi demo. Bạn có thể đổi về chế độ bình thường ở menu tài khoản rồi gửi lại.', citations: [], failed: true } : answer) }], updatedAt: new Date().toISOString() } : c) }));
      setPending(false); sending.current = false; timer.current = null;
    }, mode === 'slow' ? 5500 : 1050);
  }
  return <main className="workspace-page"><div className="workspace-toolbar"><div className="workspace-breadcrumb"><button className="back-button" aria-label="Về danh sách môn học" onClick={onBack}><ArrowLeft size={16} /><span>Danh sách môn học</span></button><span className="breadcrumb-divider">/</span><span className={`breadcrumb-icon theme-${course.color}`} style={{ viewTransitionName: `course-icon-${CSS.escape(course.id)}` }}><CourseIcon course={course} size={16} /></span><h1 title={course.name} style={{ viewTransitionName: `course-title-${CSS.escape(course.id)}` }}>{course.name}</h1></div><div className="workspace-actions"><button ref={rightPanelToggle} className="icon-button" aria-label={rightPanelVisible ? "Thu gọn cột bên phải" : "Mở cột bên phải"} title={rightPanelVisible ? "Thu gọn cột bên phải" : "Mở cột bên phải"} aria-expanded={rightPanelVisible} onClick={() => rightPanelVisible ? closeRightPanel() : openRightPanel()}>{rightPanelVisible ? <PanelRightClose size={18} /> : <PanelRightOpen size={18} />}</button></div></div>
    <div ref={grid} onFocusCapture={event => {
      if (!event.target.closest('.chat-panel, .history-expand')) return;
      if (window.innerWidth <= 1180) setRightPanelVisible(false);
      if (window.innerWidth <= 850) setHistoryVisible(false);
    }} style={{ '--history-width': `${leftWidth}px`, '--right-width': `${rightWidth}px` } as CSSProperties} className={`workspace-grid ${historyVisible ? '' : 'history-collapsed'} ${citation ? 'has-viewer' : ''} ${rightPanelVisible ? '' : 'right-panel-collapsed'}`}>
      {historyVisible ? <ChatHistoryPanel courseName={course.name} conversations={conversations} activeId={active?.id || null} pending={pending} onHide={closeHistory}
        onSelect={id => { setConversationId(id); setCitation(null); if (window.innerWidth <= 850) closeHistory(); }}
        onNew={() => { setConversationId(null); setDraft(''); setCitation(null); if (window.innerWidth <= 850) closeHistory(); }}
        onDelete={setDeletingConversation} />
        : <button ref={historyToggle} className="history-expand" aria-label="Mở lịch sử chat" onClick={openHistory}><PanelLeft size={19} /><span>Lịch sử chat</span></button>}
      {historyVisible && <WorkspaceResizer side="left" value={leftWidth} min={220} max={leftMax} onChange={width => onResize('left', width)} />}
      <ChatPanel hasSample={!!lesson} hasDocuments={documents.length > 0} onUpload={upload} suggestions={suggestions} course={course} messages={active?.messages || []} draft={draft} setDraft={setDraft} selectedCount={selectedDocuments.length} pending={pending} onSend={send} onRetry={() => send(active?.messages.filter(message => message.role === 'user').at(-1)?.content || '', true)} notify={notify} onCitation={openCitation} onSources={openSources} />
      {rightPanelVisible && <WorkspaceResizer side="right" value={rightWidth} min={260} max={rightMax} onChange={width => onResize('right', width)} />}
      {rightPanelVisible && <SourceList documents={documents} selected={new Set(selectedDocuments.map(d => d.id))} onSelect={setSelected} onUpload={upload} onView={viewDocument} onDelete={setDeleting} onRetry={doc => { update(s => ({ ...s, documents: s.documents.map(d => d.id === doc.id ? { ...d, status: mode === 'error' ? 'failed' : 'processing', readyAt: Date.now() + (mode === 'slow' ? 6500 : 1200) } : d) })); setSelected(prev => new Set([...prev, doc.id])); if (mode === 'error') notify('Không thể xử lý tài liệu trong kịch bản lỗi demo.'); }} onHide={closeRightPanel} />}
      {rightPanelVisible && citation && <DocumentViewer key={`${citation.documentId}-${citation.page}`} source={documents.find(doc => doc.id === citation.documentId)} citation={citation} file={files.get(citation.documentId)} onBackToSources={openSources} onClose={() => { setCitation(null); rightPanelToggle.current?.focus(); }} />}
    </div>
    {deleting && <Modal title="Xóa nguồn tài liệu?" onClose={() => setDeleting(null)}><p>Xóa <strong>{deleting.name}</strong> khỏi môn học? Lịch sử vẫn giữ đoạn trích cũ và báo nguồn không còn truy cập được.</p><div className="modal-actions"><button className="button button-secondary" onClick={() => setDeleting(null)}>Hủy</button><button className="button button-danger" onClick={() => { update(s => ({ ...s, documents: s.documents.filter(d => d.id !== deleting.id) })); files.delete(deleting.id); setSelected(prev => new Set([...prev].filter(id => id !== deleting.id))); if (citation?.documentId === deleting.id) setCitation(null); setDeleting(null); notify('Đã xóa nguồn khỏi môn học.'); }}>Xóa nguồn</button></div></Modal>}
    {deletingConversation && <Modal title="Xóa cuộc trò chuyện?" onClose={() => setDeletingConversation(null)}><p>Xóa cuộc trò chuyện <strong>{deletingConversation.title}</strong> khỏi lịch sử của môn học này?</p><div className="modal-actions"><button className="button button-secondary" onClick={() => setDeletingConversation(null)}>Hủy</button><button className="button button-danger" onClick={() => { update(s => ({ ...s, conversations: s.conversations.filter(c => c.id !== deletingConversation.id) })); if (conversationId === deletingConversation.id) setConversationId(null); setDeletingConversation(null); notify('Đã xóa cuộc trò chuyện khỏi lịch sử.'); }}>Xóa cuộc trò chuyện</button></div></Modal>}
  </main>;
}

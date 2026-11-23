import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { ArrowLeft, PanelLeft, PanelRightOpen, PanelRightClose, RefreshCw } from 'lucide-react';
import { Modal } from '../../components/Modal';
import { WorkspaceResizer } from './WorkspaceResizer';
import { SourceList } from '../documents/SourceList';
import { DocumentViewer } from '../documents/DocumentViewer';
import { ChatPanel } from '../chat/ChatPanel';
import { ChatHistoryPanel } from '../chat/ChatHistoryPanel';
import { CourseIcon } from './CoursesPage';
import {
  MAX_FILES_PER_UPLOAD,
  friendlyIndexMessage,
  readChatTitles,
  readPinnedChats,
  saveChatTitles,
  savePinnedChats,
  validateFile,
  type AppState,
  type Citation,
  type Conversation,
  type Course,
  type Message,
  type SourceDocument,
} from '../../lib/domain';
import { api, type ApiDocument } from '../../lib/api';
import { mapApiDocs, mapApiSessions, parseCitations } from '../../lib/mappers';

export interface WorkspaceMemory { draft: string; selected: string[]; conversationId: string | null }

const SUGGESTIONS = ['Giải thích các khái niệm chính', 'Tóm tắt nội dung tài liệu', 'Cho tôi một ví dụ dễ hiểu'];

export function CourseWorkspacePage({
  userName,
  userEmail,
  course,
  state,
  update,
  onBack,
  notify,
  memory,
  panelWidths,
  onResize,
}: {
  userName: string;
  userEmail: string;
  course: Course;
  state: AppState;
  update: (fn: (s: AppState) => AppState) => void;
  onBack: () => void;
  notify: (text: string, tone?: 'error') => void;
  memory: Map<string, WorkspaceMemory>;
  panelWidths: { left: number; right: number };
  onResize: (side: 'left' | 'right', width: number) => void;
}) {
  const courseIdNum = course.courseId;
  const saved = memory.get(course.id);
  const [selected, setSelected] = useState(new Set<string>(saved?.selected || []));
  const [draft, setDraft] = useState(saved?.draft || '');
  const [conversationId, setConversationId] = useState<string | null>(saved?.conversationId || null);
  const [citation, setCitation] = useState<Citation | null>(null);
  const [deleting, setDeleting] = useState<SourceDocument | null>(null);
  const [deletingConversation, setDeletingConversation] = useState<Conversation | null>(null);
  const [historyVisible, setHistoryVisible] = useState(window.innerWidth > 850);
  const [rightPanelVisible, setRightPanelVisible] = useState(window.innerWidth > 1180);
  const grid = useRef<HTMLDivElement>(null);
  const [gridWidth, setGridWidth] = useState(window.innerWidth - 32);
  const leftMax = Math.max(220, Math.min(420, Math.floor(gridWidth * 0.28)));
  const rightMax = Math.max(260, Math.min(520, Math.floor(gridWidth * 0.35)));
  const leftWidth = Math.min(panelWidths.left, leftMax);
  const rightWidth = Math.min(panelWidths.right, rightMax);
  const rightPanelToggle = useRef<HTMLButtonElement>(null);
  const historyToggle = useRef<HTMLButtonElement>(null);

  // Theo dõi độ rộng lưới; màn hình hẹp thì đóng các cột phủ
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setGridWidth(entry.contentRect.width));
    if (grid.current) observer.observe(grid.current);
    const compact = matchMedia('(max-width: 850px)');
    const closeOverlays = () => {
      if (compact.matches) {
        setHistoryVisible(false);
        setRightPanelVisible(false);
      }
    };
    compact.addEventListener('change', closeOverlays);
    return () => {
      observer.disconnect();
      compact.removeEventListener('change', closeOverlays);
    };
  }, []);

  // Cột phải mở dạng phủ (màn hình hẹp): đưa focus vào nút đóng của cột đó
  useEffect(() => {
    if (rightPanelVisible && window.innerWidth <= 1180) {
      grid.current
        ?.querySelector<HTMLButtonElement>(citation ? '.viewer-panel .panel-heading button' : '.sources-panel .panel-heading button')
        ?.focus();
    }
  }, [rightPanelVisible, citation]);

  // Escape đóng cột đang phủ lên khung chat
  useEffect(() => {
    function escape(event: KeyboardEvent) {
      if (event.key !== 'Escape' || event.defaultPrevented || document.querySelector('dialog[open], .dropdown')) return;
      if (rightPanelVisible && window.innerWidth <= 1180) {
        event.preventDefault();
        setRightPanelVisible(false);
        rightPanelToggle.current?.focus();
      } else if (historyVisible && window.innerWidth <= 850) {
        event.preventDefault();
        setHistoryVisible(false);
        requestAnimationFrame(() => historyToggle.current?.focus());
      }
    }
    document.addEventListener('keydown', escape);
    return () => document.removeEventListener('keydown', escape);
  }, [rightPanelVisible, historyVisible]);

  const [pending, setPending] = useState(false);
  const [indexingNow, setIndexingNow] = useState(false);
  const sending = useRef(false);
  const indexing = useRef(false);
  // Có tệp mới tải lên trong lúc đang chuẩn bị: chạy thêm một lượt ngay sau lượt hiện tại
  const indexAgain = useRef(false);
  // Cuộc trò chuyện vừa tạo trong send(): không tải tin nhắn từ server (sẽ ghi đè tin nhắn đang gửi)
  const freshSession = useRef<string | null>(null);
  const currentUi = useRef<WorkspaceMemory>({ draft, selected: [...selected], conversationId });
  currentUi.current = { draft, selected: [...selected], conversationId };

  // Ghi nhớ nháp, nguồn đã chọn và cuộc trò chuyện khi rời khỏi môn học
  useEffect(() => () => { memory.set(course.id, currentUi.current); }, [course.id, memory]);

  // Tải tài liệu và danh sách cuộc trò chuyện của môn học
  useEffect(() => {
    let active = true;

    api.listFiles(courseIdNum)
      .then(apiDocs => {
        if (active) applyApiDocs(apiDocs, !saved);
      })
      .catch(err => console.warn('Backend listFiles error', err));

    api.listChatSessions(courseIdNum)
      .then(sessions => {
        if (!active) return;
        const mappedConvs = mapApiSessions(sessions, course.id);
        update(s => ({
          ...s,
          conversations: [...s.conversations.filter(c => c.courseId !== course.id), ...mappedConvs],
        }));
        if (mappedConvs.length > 0 && !conversationId) setConversationId(mappedConvs[0].id);
      })
      .catch(err => console.warn('Backend listChatSessions error', err));

    return () => {
      active = false;
    };
  }, [course.id, courseIdNum]);

  // Tải tin nhắn khi đổi cuộc trò chuyện
  useEffect(() => {
    if (!conversationId || freshSession.current === conversationId) return;
    const numChatId = Number(conversationId);
    if (!Number.isInteger(numChatId)) return;
    let active = true;

    api.listChatMessages(courseIdNum, numChatId)
      .then(apiMessages => {
        if (!active) return;
        const currentDocs = state.documents.filter(d => d.courseId === course.id);
        const mappedMsgs: Message[] = apiMessages.map(m => ({
          id: String(m.id),
          role: m.role,
          content: m.content,
          citations: m.role === 'assistant' ? parseCitations(m.content, currentDocs) : [],
        }));
        update(s => ({
          ...s,
          conversations: s.conversations.map(c => (c.id === conversationId ? { ...c, messages: mappedMsgs } : c)),
        }));
      })
      .catch(err => console.warn('Backend listChatMessages error', err));

    return () => {
      active = false;
    };
  }, [conversationId, courseIdNum]);

  const documents = state.documents.filter(doc => doc.courseId === course.id);
  const selectedDocuments = documents.filter(doc => selected.has(doc.id) && doc.status === 'ready');
  // Ghim và tên đặt trên thiết bị (máy chủ chưa lưu được), theo từng tài khoản
  const [pinnedIds, setPinnedIds] = useState(() => readPinnedChats(userEmail));
  const [localTitles, setLocalTitles] = useState(() => readChatTitles(userEmail));

  const conversations = state.conversations
    .map(c => (localTitles[c.id] ? { ...c, title: localTitles[c.id] } : c))
    .filter(c => c.courseId === course.id)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const active = conversations.find(c => c.id === conversationId);

  function updateConversation(id: string | null, fn: (c: Conversation) => Conversation) {
    update(s => ({ ...s, conversations: s.conversations.map(c => (c.id === id ? fn(c) : c)) }));
  }

  /** selectAllReady: chọn mọi tài liệu sẵn sàng; nếu không thì giữ lựa chọn cũ (chỉ bỏ tài liệu không còn sẵn sàng) */
  function applyApiDocs(apiDocs: ApiDocument[], selectAllReady = true) {
    const mapped = mapApiDocs(apiDocs, course.id);
    const readyIds = mapped.filter(d => d.status === 'ready').map(d => d.id);
    update(s => ({
      ...s,
      documents: [...s.documents.filter(d => d.courseId !== course.id), ...mapped],
    }));
    setSelected(prev => (selectAllReady ? new Set(readyIds) : new Set(readyIds.filter(id => prev.has(id)))));
  }

  async function reloadDocuments() {
    try {
      applyApiDocs(await api.listFiles(courseIdNum));
    } catch (err) {
      console.warn('Backend listFiles error', err);
    }
  }

  async function upload(incoming: File[]) {
    const notices: string[] = [];
    if (incoming.length > MAX_FILES_PER_UPLOAD) {
      notices.push(`Bỏ qua ${incoming.length - MAX_FILES_PER_UPLOAD} tệp vượt giới hạn ${MAX_FILES_PER_UPLOAD} tệp mỗi lần.`);
    }
    const validFiles: File[] = [];
    for (const file of incoming.slice(0, MAX_FILES_PER_UPLOAD)) {
      const error = validateFile(file);
      if (error) notices.push(`${file.name}: ${error}`);
      else validFiles.push(file);
    }
    if (!validFiles.length) {
      if (notices.length) notify(notices.join(' '), 'error');
      return;
    }

    notify(`Đang tải lên ${validFiles.length} tệp...`);
    let uploaded = 0;
    for (const file of validFiles) {
      try {
        await api.uploadFile(courseIdNum, file);
        uploaded += 1;
      } catch (err) {
        notices.push(`${file.name}: ${err instanceof Error ? err.message : 'tải lên thất bại.'}`);
      }
    }
    // Luôn làm mới danh sách để thấy tệp đã lên máy chủ, kể cả khi bước index sau đó lỗi
    await reloadDocuments();
    if (!uploaded) {
      notify(notices.join(' ') || 'Không tải lên được tệp nào.', 'error');
      return;
    }
    await runIndex(`Đã tải lên ${uploaded} tệp.`, notices);
  }

  async function runIndex(prefix = '', notices: string[] = []) {
    if (indexing.current) {
      indexAgain.current = true;
      notify([prefix, 'Tài liệu mới sẽ được chuẩn bị ngay sau lượt đang chạy.', ...notices].filter(Boolean).join(' '));
      return;
    }
    indexing.current = true;
    setIndexingNow(true);
    update(s => ({
      ...s,
      documents: s.documents.map(d =>
        d.courseId === course.id && d.status !== 'ready' ? { ...d, status: 'processing', statusText: 'Đang chuẩn bị…' } : d,
      ),
    }));
    notify(`${prefix} Đang chuẩn bị tài liệu để hỏi đáp, tệp lớn có thể mất vài phút...`.trim());
    try {
      const res = await api.indexCourse(courseIdNum);
      const parts = [prefix, friendlyIndexMessage(res.message)];
      if (res.failed_files?.length) parts.push(`Không đọc được nội dung: ${res.failed_files.join(', ')}.`);
      notify([...parts, ...notices].filter(Boolean).join(' '), res.failed_files?.length || notices.length ? 'error' : undefined);
    } catch (err) {
      const reason = err instanceof Error ? friendlyIndexMessage(err.message) : 'Lỗi không xác định.';
      notify([prefix, `Chưa chuẩn bị xong tài liệu: ${reason}`, ...notices].filter(Boolean).join(' '), 'error');
    } finally {
      indexing.current = false;
      setIndexingNow(false);
      await reloadDocuments();
      if (indexAgain.current) {
        indexAgain.current = false;
        void runIndex();
      }
    }
  }

  async function send(question: string, retry = false) {
    if (sending.current || !selectedDocuments.length || !question.trim()) return;
    const last = active?.messages.at(-1);
    if (retry && last?.role !== 'user' && !last?.failed) return;
    sending.current = true;
    setPending(true);

    let currentChatId = conversationId;
    try {
      if (!currentChatId || !conversations.some(c => c.id === currentChatId)) {
        const newSession = await api.createChatSession(courseIdNum, question.slice(0, 50));
        const newId = String(newSession.id);
        currentChatId = newId;
        freshSession.current = newId;
        setConversationId(newId);
        update(s => ({
          ...s,
          conversations: [
            { id: newId, sessionId: newSession.id, courseId: course.id, title: newSession.title, messages: [], updatedAt: new Date().toISOString() },
            ...s.conversations,
          ],
        }));
      }

      if (retry) {
        // Thử lại sau lỗi: bỏ thông báo lỗi cũ, giữ nguyên câu hỏi
        if (last?.failed) updateConversation(currentChatId, c => ({ ...c, messages: c.messages.slice(0, -1) }));
      } else {
        const userMsg: Message = { id: crypto.randomUUID(), role: 'user', content: question, citations: [] };
        updateConversation(currentChatId, c => ({ ...c, messages: [...c.messages, userMsg], updatedAt: new Date().toISOString() }));
        setDraft('');
      }

      const res = await api.sendChatMessage(
        courseIdNum,
        Number(currentChatId),
        question,
        4,
        selectedDocuments.map(d => d.documentId),
      );
      const assistantText = res.assistant_message.content;
      const assistantMsg: Message = {
        id: String(res.assistant_message.id),
        role: 'assistant',
        content: assistantText,
        citations: parseCitations(assistantText, documents),
      };
      updateConversation(currentChatId, c => ({ ...c, messages: [...c.messages, assistantMsg], updatedAt: new Date().toISOString() }));
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Không thể xử lý câu hỏi lúc này.';
      const failedMsg: Message = { id: crypto.randomUUID(), role: 'assistant', content: `Lỗi: ${errMsg}`, citations: [], failed: true };
      updateConversation(currentChatId, c => ({ ...c, messages: [...c.messages, failedMsg], updatedAt: new Date().toISOString() }));
    } finally {
      setPending(false);
      sending.current = false;
      // Từ giờ mở lại cuộc trò chuyện này sẽ tải lịch sử từ máy chủ như bình thường
      freshSession.current = null;
    }
  }

  async function handleDeleteSource() {
    if (!deleting) return;
    const target = deleting;
    try {
      await api.deleteFile(target.documentId);
      update(s => ({ ...s, documents: s.documents.filter(d => d.id !== target.id) }));
      setSelected(prev => new Set([...prev].filter(id => id !== target.id)));
      if (citation?.documentId === target.id) setCitation(null);
      notify('Đã xóa tài liệu khỏi máy chủ.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Không thể xóa tài liệu.', 'error');
    } finally {
      setDeleting(null);
    }
  }

  function togglePin(conversation: Conversation) {
    const next = new Set(pinnedIds);
    if (next.has(conversation.id)) next.delete(conversation.id);
    else next.add(conversation.id);
    setPinnedIds(next);
    savePinnedChats(userEmail, next);
  }

  function setLocalTitle(id: string, title: string | null) {
    const next = { ...localTitles };
    if (title) next[id] = title;
    else delete next[id];
    setLocalTitles(next);
    saveChatTitles(userEmail, next);
  }

  /** Thử lưu tên trên máy chủ; máy chủ chưa hỗ trợ (404/405) thì lưu trên thiết bị */
  async function renameConversation(conversation: Conversation, title: string) {
    try {
      const saved = await api.renameChatSession(courseIdNum, conversation.sessionId, title);
      update(s => ({ ...s, conversations: s.conversations.map(c => (c.id === conversation.id ? { ...c, title: saved.title || title } : c)) }));
      setLocalTitle(conversation.id, null);
      notify('Đã đổi tên cuộc trò chuyện.');
    } catch (err) {
      const status = (err as { status?: number }).status;
      if (status === 404 || status === 405) {
        setLocalTitle(conversation.id, title);
        notify('Đã đổi tên trên thiết bị này (máy chủ chưa hỗ trợ lưu tên cuộc trò chuyện).');
      } else {
        notify(err instanceof Error ? err.message : 'Không đổi được tên cuộc trò chuyện.', 'error');
      }
    }
  }

  async function handleDeleteConversation() {
    if (!deletingConversation) return;
    const target = deletingConversation;
    try {
      await api.deleteChatSession(courseIdNum, target.sessionId);
      update(s => ({ ...s, conversations: s.conversations.filter(c => c.id !== target.id) }));
      if (conversationId === target.id) setConversationId(null);
      // Dọn ghim và tên đặt trên thiết bị của cuộc trò chuyện đã xóa
      if (pinnedIds.has(target.id)) {
        const next = new Set(pinnedIds);
        next.delete(target.id);
        setPinnedIds(next);
        savePinnedChats(userEmail, next);
      }
      if (localTitles[target.id]) setLocalTitle(target.id, null);
      notify('Đã xóa cuộc trò chuyện khỏi lịch sử.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Không thể xóa cuộc trò chuyện.', 'error');
    } finally {
      setDeletingConversation(null);
    }
  }

  function openRightPanel() {
    setRightPanelVisible(true);
    if (window.innerWidth <= 850) setHistoryVisible(false);
  }
  function openSources() {
    setCitation(null);
    openRightPanel();
  }
  function openHistory() {
    setHistoryVisible(true);
    if (window.innerWidth <= 850) setRightPanelVisible(false);
    requestAnimationFrame(() => grid.current?.querySelector<HTMLButtonElement>('.chat-history-panel .icon-button')?.focus());
  }
  function closeHistory() {
    setHistoryVisible(false);
    requestAnimationFrame(() => historyToggle.current?.focus());
  }
  function openCitation(next: Citation) {
    setCitation(next);
    openRightPanel();
  }
  function closeRightPanel() {
    setRightPanelVisible(false);
    rightPanelToggle.current?.focus();
  }
  function viewDocument(doc: SourceDocument) {
    openCitation({ documentId: doc.id, filename: doc.name, excerpt: '' });
  }

  return (
    <main className="workspace-page">
      <div className="workspace-toolbar">
        <div className="workspace-breadcrumb">
          <button className="back-button" aria-label="Về danh sách môn học" onClick={onBack}>
            <ArrowLeft size={16} />
            <span>Danh sách môn học</span>
          </button>
          <span className="breadcrumb-divider">/</span>
          <span className={`breadcrumb-icon theme-${course.color}`} style={{ viewTransitionName: `course-icon-${CSS.escape(course.id)}` }}>
            <CourseIcon course={course} size={16} />
          </span>
          <h1 title={course.name} style={{ viewTransitionName: `course-title-${CSS.escape(course.id)}` }}>{course.name}</h1>
        </div>
        <div className="workspace-actions">
          {documents.length > 0 && (
            <button className="button button-quiet" title="Chuẩn bị các tài liệu chưa sẵn sàng để hỏi đáp" disabled={indexingNow} onClick={() => void runIndex()}>
              <RefreshCw size={15} className={indexingNow ? 'spin' : ''} />
              <span>{indexingNow ? 'Đang chuẩn bị…' : 'Chuẩn bị tài liệu'}</span>
            </button>
          )}
          <button
            ref={rightPanelToggle}
            className="icon-button"
            aria-label={rightPanelVisible ? 'Thu gọn cột bên phải' : 'Mở cột bên phải'}
            title={rightPanelVisible ? 'Thu gọn cột bên phải' : 'Mở cột bên phải'}
            aria-expanded={rightPanelVisible}
            onClick={() => (rightPanelVisible ? closeRightPanel() : openRightPanel())}
          >
            {rightPanelVisible ? <PanelRightClose size={18} /> : <PanelRightOpen size={18} />}
          </button>
        </div>
      </div>

      <div
        ref={grid}
        onFocusCapture={event => {
          // Màn hình hẹp: đang thao tác ở khung chat thì thu các cột phủ lại
          if (!(event.target as HTMLElement).closest('.chat-panel, .history-expand')) return;
          if (window.innerWidth <= 1180) setRightPanelVisible(false);
          if (window.innerWidth <= 850) setHistoryVisible(false);
        }}
        style={{ '--history-width': `${leftWidth}px`, '--right-width': `${rightWidth}px` } as CSSProperties}
        className={`workspace-grid ${historyVisible ? '' : 'history-collapsed'} ${citation ? 'has-viewer' : ''} ${rightPanelVisible ? '' : 'right-panel-collapsed'}`}
      >
        {historyVisible ? (
          <ChatHistoryPanel
            courseName={course.name}
            conversations={conversations}
            activeId={active?.id || null}
            pending={pending}
            onHide={closeHistory}
            onSelect={id => {
              setConversationId(id);
              setCitation(null);
              if (window.innerWidth <= 850) closeHistory();
            }}
            onNew={() => {
              setConversationId(null);
              setDraft('');
              setCitation(null);
              if (window.innerWidth <= 850) closeHistory();
            }}
            onDelete={setDeletingConversation}
            pinnedIds={pinnedIds}
            onTogglePin={togglePin}
            onRename={renameConversation}
          />
        ) : (
          <button ref={historyToggle} className="history-expand" aria-label="Mở lịch sử chat" onClick={openHistory}>
            <PanelLeft size={19} />
            <span>Lịch sử chat</span>
          </button>
        )}

        {historyVisible && <WorkspaceResizer side="left" value={leftWidth} min={220} max={leftMax} onChange={width => onResize('left', width)} />}

        <ChatPanel
          userName={userName}
          hasDocuments={documents.length > 0}
          onUpload={upload}
          suggestions={SUGGESTIONS}
          course={course}
          messages={active?.messages || []}
          draft={draft}
          setDraft={setDraft}
          selectedCount={selectedDocuments.length}
          pending={pending}
          onSend={send}
          onRetry={() => send(active?.messages.filter(message => message.role === 'user').at(-1)?.content || '', true)}
          notify={notify}
          onCitation={openCitation}
          onSources={openSources}
        />

        {rightPanelVisible && <WorkspaceResizer side="right" value={rightWidth} min={260} max={rightMax} onChange={width => onResize('right', width)} />}

        {rightPanelVisible && (
          <SourceList
            documents={documents}
            selected={new Set(selectedDocuments.map(d => d.id))}
            onSelect={setSelected}
            onUpload={upload}
            onView={viewDocument}
            onDelete={setDeleting}
            onRetry={() => void runIndex()}
            onHide={closeRightPanel}
          />
        )}

        {rightPanelVisible && citation && (
          <DocumentViewer
            key={citation.documentId}
            source={documents.find(doc => doc.id === citation.documentId)}
            citation={citation}
            onBackToSources={openSources}
            onClose={() => {
              setCitation(null);
              rightPanelToggle.current?.focus();
            }}
          />
        )}
      </div>

      {deleting && (
        <Modal title="Xóa nguồn tài liệu?" onClose={() => setDeleting(null)}>
          <p>Xóa <strong>{deleting.name}</strong> khỏi môn học? Tệp và phần chỉ mục của tệp sẽ bị xóa khỏi máy chủ.</p>
          <div className="modal-actions">
            <button className="button button-secondary" onClick={() => setDeleting(null)}>Hủy</button>
            <button className="button button-danger" onClick={handleDeleteSource}>Xóa nguồn</button>
          </div>
        </Modal>
      )}

      {deletingConversation && (
        <Modal title="Xóa cuộc trò chuyện?" onClose={() => setDeletingConversation(null)}>
          <p>Xóa cuộc trò chuyện <strong>{deletingConversation.title}</strong> khỏi lịch sử của môn học này?</p>
          <div className="modal-actions">
            <button className="button button-secondary" onClick={() => setDeletingConversation(null)}>Hủy</button>
            <button className="button button-danger" onClick={handleDeleteConversation}>Xóa cuộc trò chuyện</button>
          </div>
        </Modal>
      )}
    </main>
  );
}

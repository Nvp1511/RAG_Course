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
const UPLOAD_CONCURRENCY = 3;
const INDEX_POLL_MS = 3000;

export function CourseWorkspacePage({
  userName,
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
  const uploadingCount = useRef(0);
  // Theo dõi các tài liệu đang trong lượt chuẩn bị hiện tại để báo một thông báo gọn khi hoàn tất
  const trackedProcessingIds = useRef<Set<string>>(new Set());
  // Các tài liệu trạng thái 'uploaded' (sót sau tải lại trang / restart server) đã được tự kích hoạt index
  const autoTriggeredUploaded = useRef<Set<string>>(new Set());
  // Cuộc trò chuyện vừa tạo trong send(): không tải tin nhắn từ server (sẽ ghi đè tin nhắn đang gửi)
  const freshSession = useRef<string | null>(null);
  const stateRef = useRef(state);
  stateRef.current = state;
  const currentUi = useRef<WorkspaceMemory>({ draft, selected: [...selected], conversationId });
  currentUi.current = { draft, selected: [...selected], conversationId };

  // Ghi nhớ nháp, nguồn đã chọn và cuộc trò chuyện khi rời khỏi môn học
  useEffect(() => () => { memory.set(course.id, currentUi.current); }, [course.id, memory]);

  // Tải tài liệu và danh sách cuộc trò chuyện của môn học
  useEffect(() => {
    let active = true;
    trackedProcessingIds.current.clear();
    autoTriggeredUploaded.current.clear();
    setIndexingNow(false);

    api.listFiles(courseIdNum)
      .then(apiDocs => {
        if (!active) return;
        applyApiDocs(apiDocs, !saved ? 'select-all' : 'preserve-and-add-new');
        const orphanedUploaded = apiDocs.filter(
          d => d.status === 'uploaded' && !autoTriggeredUploaded.current.has(String(d.document_id)),
        );
        if (orphanedUploaded.length > 0 && uploadingCount.current === 0) {
          for (const d of orphanedUploaded) autoTriggeredUploaded.current.add(String(d.document_id));
          setIndexingNow(true);
          void api.indexCourse(courseIdNum).catch(() => {});
        } else if (apiDocs.some(d => d.status === 'indexing')) {
          setIndexingNow(true);
        }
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
  const hasUploading = documents.some(doc => doc.uploading);
  const hasProcessingDocs = documents.some(doc => !doc.uploading && doc.status === 'processing');
  const isBusyPreparing = indexingNow || hasProcessingDocs;
  const conversations = state.conversations
    .filter(c => c.courseId === course.id)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const active = conversations.find(c => c.id === conversationId);

  function updateConversation(id: string | null, fn: (c: Conversation) => Conversation) {
    update(s => ({ ...s, conversations: s.conversations.map(c => (c.id === id ? fn(c) : c)) }));
  }

  /**
   * select-all: chọn mọi tài liệu sẵn sàng (lần đầu mở môn chưa có bộ nhớ).
   * preserve-and-add-new: giữ lựa chọn cũ của người dùng và tự tích chọn các tài liệu vừa chuyển sang sẵn sàng.
   */
  function applyApiDocs(
    apiDocs: ApiDocument[],
    mode: 'select-all' | 'preserve-and-add-new' = 'preserve-and-add-new',
  ) {
    const mapped = mapApiDocs(apiDocs, course.id);
    const readyIds = mapped.filter(d => d.status === 'ready').map(d => d.id);
    const prevNonReadyIds = new Set(
      stateRef.current.documents
        .filter(d => d.courseId === course.id && !d.uploading && d.status !== 'ready')
        .map(d => d.id),
    );
    const newlySelectedIds = readyIds.filter(
      id => prevNonReadyIds.has(id) || trackedProcessingIds.current.has(id),
    );
    for (const doc of mapped) {
      if (doc.status === 'processing') trackedProcessingIds.current.add(doc.id);
    }

    update(s => {
      const activeTemps = s.documents.filter(d => d.courseId === course.id && d.uploading);
      return {
        ...s,
        documents: [...s.documents.filter(d => d.courseId !== course.id), ...mapped, ...activeTemps],
      };
    });
    setSelected(prev => {
      if (mode === 'select-all') return new Set(readyIds);
      const next = new Set(readyIds.filter(id => prev.has(id)));
      for (const id of newlySelectedIds) next.add(id);
      return next;
    });
  }

  async function reloadDocuments(mode: 'select-all' | 'preserve-and-add-new' = 'preserve-and-add-new') {
    try {
      applyApiDocs(await api.listFiles(courseIdNum), mode);
    } catch (err) {
      console.warn('Backend listFiles error', err);
    }
  }

  // Hỏi lại trạng thái định kỳ khi còn tài liệu đang chuẩn bị ở nền; tự dừng khi hoàn tất hoặc rời trang
  useEffect(() => {
    if (!isBusyPreparing) return;
    let active = true;
    let polling = false;

    const poll = async () => {
      if (polling) return;
      polling = true;
      try {
        const apiDocs = await api.listFiles(courseIdNum);
        if (!active) return;

        const untriedUploaded = apiDocs.filter(
          d => d.status === 'uploaded' && !autoTriggeredUploaded.current.has(String(d.document_id)),
        );
        if (untriedUploaded.length > 0 && uploadingCount.current === 0) {
          for (const d of untriedUploaded) autoTriggeredUploaded.current.add(String(d.document_id));
          void api.indexCourse(courseIdNum).catch(() => {});
        }

        const trackedSnapshot = new Set(trackedProcessingIds.current);
        applyApiDocs(apiDocs, 'preserve-and-add-new');

        const stillProcessing = apiDocs.some(d => d.status === 'uploaded' || d.status === 'indexing');
        if (!stillProcessing && uploadingCount.current === 0) {
          setIndexingNow(false);
          if (trackedSnapshot.size > 0) {
            trackedProcessingIds.current.clear();
            const finishedDocs = apiDocs.filter(d => trackedSnapshot.has(String(d.document_id)));
            if (finishedDocs.length > 0) {
              const failedDocs = finishedDocs.filter(d => d.status === 'failed');
              const systemError = failedDocs.find(d => d.error)?.error;
              if (systemError) {
                notify(`Chưa chuẩn bị xong tài liệu: ${friendlyIndexMessage(systemError)}`, 'error');
              } else if (failedDocs.length > 0) {
                const names = failedDocs.map(d => d.filename).join(', ');
                const readyCount = finishedDocs.length - failedDocs.length;
                notify(
                  readyCount > 0
                    ? `Đã chuẩn bị xong ${readyCount} tệp. Không đọc được nội dung: ${names}.`
                    : `Không đọc được nội dung: ${names}.`,
                  'error',
                );
              } else {
                notify('Đã chuẩn bị xong tài liệu, bạn có thể đặt câu hỏi.');
              }
            }
          }
        }
      } catch (err) {
        console.warn('Backend poll listFiles error', err);
      } finally {
        polling = false;
      }
    };

    const timer = setInterval(() => {
      void poll();
    }, INDEX_POLL_MS);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [isBusyPreparing, courseIdNum, course.id]);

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

    const entries = validFiles.map(file => ({ file, tempId: `temp-${crypto.randomUUID()}` }));
    const tempDocs: SourceDocument[] = entries.map(({ file, tempId }) => ({
      id: tempId,
      documentId: -1,
      courseId: course.id,
      name: file.name,
      status: 'processing',
      statusText: 'Đang tải lên…',
      uploading: true,
    }));
    update(s => ({ ...s, documents: [...s.documents, ...tempDocs] }));
    notify(`Đang tải lên ${entries.length} tệp...`);

    uploadingCount.current += entries.length;
    let uploaded = 0;
    let nextIndex = 0;

    const uploadWorker = async () => {
      while (nextIndex < entries.length) {
        const current = entries[nextIndex];
        nextIndex += 1;
        let lastPct = -1;
        try {
          const apiDoc = await api.uploadFile(courseIdNum, current.file, pct => {
            if (pct !== 100 && pct - lastPct < 5) return;
            lastPct = pct;
            const nextText = pct < 100 ? `Đang tải lên… ${pct}%` : 'Đang lưu tệp…';
            update(s => ({
              ...s,
              documents: s.documents.map(d => (d.id === current.tempId ? { ...d, statusText: nextText } : d)),
            }));
          });
          const [mappedDoc] = mapApiDocs([apiDoc], course.id);
          trackedProcessingIds.current.add(mappedDoc.id);
          autoTriggeredUploaded.current.add(mappedDoc.id);
          update(s => ({
            ...s,
            documents: s.documents.map(d => (d.id === current.tempId ? mappedDoc : d)),
          }));
          uploaded += 1;
        } catch (err) {
          update(s => ({
            ...s,
            documents: s.documents.filter(d => d.id !== current.tempId),
          }));
          notices.push(`${current.file.name}: ${err instanceof Error ? err.message : 'tải lên thất bại.'}`);
        }
      }
    };

    try {
      const workerCount = Math.min(UPLOAD_CONCURRENCY, entries.length);
      await Promise.all(Array.from({ length: workerCount }, () => uploadWorker()));
    } finally {
      uploadingCount.current = Math.max(0, uploadingCount.current - entries.length);
    }

    if (!uploaded) {
      notify(notices.join(' ') || 'Không tải lên được tệp nào.', 'error');
      return;
    }
    await runIndex(`Đã tải lên ${uploaded} tệp.`, notices);
  }

  async function runIndex(prefix = '', notices: string[] = []) {
    for (const doc of stateRef.current.documents) {
      if (doc.courseId === course.id && !doc.uploading && doc.status !== 'ready') {
        trackedProcessingIds.current.add(doc.id);
        autoTriggeredUploaded.current.add(doc.id);
      }
    }
    setIndexingNow(true);
    update(s => ({
      ...s,
      documents: s.documents.map(d =>
        d.courseId === course.id && !d.uploading && d.status !== 'ready'
          ? { ...d, status: 'processing', statusText: 'Đang chuẩn bị…', errorDetail: undefined }
          : d,
      ),
    }));

    try {
      const res = await api.indexCourse(courseIdNum);
      const statusMsg = res.status === 'indexing'
        ? 'Đang chuẩn bị tài liệu để hỏi đáp, tệp lớn có thể mất ít phút...'
        : friendlyIndexMessage(res.message);
      const parts = [prefix, statusMsg];
      if (res.failed_files?.length) parts.push(`Không đọc được nội dung: ${res.failed_files.join(', ')}.`);
      notify([...parts, ...notices].filter(Boolean).join(' '), res.failed_files?.length || notices.length ? 'error' : undefined);
      if (res.status && res.status !== 'indexing') {
        setIndexingNow(false);
        await reloadDocuments('preserve-and-add-new');
      }
    } catch (err) {
      const status = (err as { status?: number }).status;
      if (status === 524 || status === 504) {
        notify(
          [prefix, friendlyIndexMessage(err instanceof Error ? err.message : '524'), ...notices].filter(Boolean).join(' '),
          notices.length ? 'error' : undefined,
        );
        return;
      }
      setIndexingNow(false);
      trackedProcessingIds.current.clear();
      const reason = err instanceof Error ? friendlyIndexMessage(err.message) : 'Lỗi không xác định.';
      notify([prefix, `Chưa chuẩn bị xong tài liệu: ${reason}`, ...notices].filter(Boolean).join(' '), 'error');
      await reloadDocuments('preserve-and-add-new');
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

  async function handleDeleteConversation() {
    if (!deletingConversation) return;
    const target = deletingConversation;
    try {
      await api.deleteChatSession(courseIdNum, target.sessionId);
      update(s => ({ ...s, conversations: s.conversations.filter(c => c.id !== target.id) }));
      if (conversationId === target.id) setConversationId(null);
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
            <button
              className="button button-quiet"
              title="Chuẩn bị các tài liệu chưa sẵn sàng để hỏi đáp"
              disabled={isBusyPreparing || hasUploading}
              onClick={() => void runIndex()}
            >
              <RefreshCw size={15} className={isBusyPreparing ? 'spin' : ''} />
              <span>{isBusyPreparing ? 'Đang chuẩn bị…' : 'Chuẩn bị tài liệu'}</span>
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

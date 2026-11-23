import { useCallback, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { ChevronDown, LogOut, HelpCircle, BookOpen, X, CheckCircle2, CircleAlert, KeyRound, WifiOff, Sparkles } from 'lucide-react';
import { Brand } from '../components/Brand';
import { Modal } from '../components/Modal';
import { LoginPage } from '../features/auth/LoginPage';
import { ChangePasswordDialog } from '../features/auth/ChangePasswordDialog';
import { AiSettingsDialog } from '../features/settings/AiSettingsDialog';
import { CoursesPage, type CourseListView } from '../features/courses/CoursesPage';
import { useMenuDismiss } from '../components/use-menu-dismiss';
import { CourseWorkspacePage, type WorkspaceMemory } from '../features/courses/CourseWorkspacePage';
import { emptyState, readAiSettings, readCourseAppearance, resolveAppearance, saveAiSettings, type AiSettings, type AppState, type Course, type User } from '../lib/domain';
import { api } from '../lib/api';
import { mapApiDocs, mapApiSessions } from '../lib/mappers';

export function App() {
  const [user, setUser] = useState<User | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [authNotice, setAuthNotice] = useState('');

  // Token hết hạn giữa chừng: quay về màn hình đăng nhập (kèm lý do) thay vì để mọi lệnh gọi đều lỗi
  useEffect(() => {
    api.setUnauthorizedHandler(() => {
      location.hash = '/login';
      setAuthNotice('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.');
      setUser(null);
    });
    return () => api.setUnauthorizedHandler(null);
  }, []);

  // Khôi phục phiên đăng nhập đã lưu
  useEffect(() => {
    if (!api.getToken()) {
      setCheckingAuth(false);
      return;
    }
    api.getMe()
      .then(me => setUser({ id: me.id, name: me.username, email: me.email }))
      .catch(err => {
        const status = (err as { status?: number }).status;
        const saved = api.getSavedUser();
        if (status === 0 && saved) {
          // Chỉ là chưa kết nối được máy chủ (vd. backend đang khởi động): giữ phiên, ứng dụng sẽ hiện cảnh báo
          setUser({ id: saved.id, name: saved.username, email: saved.email });
        } else {
          api.clearSession();
        }
      })
      .finally(() => setCheckingAuth(false));
  }, []);

  if (checkingAuth) {
    return (
      <div style={{ display: 'grid', placeItems: 'center', minHeight: '100vh', background: '#fdfdf9' }}>
        <p className="muted">Đang tải không gian học tập…</p>
      </div>
    );
  }

  if (!user) {
    return (
      <LoginPage
        initialNotice={authNotice}
        onLogin={profile => {
          location.hash = '/courses';
          setAuthNotice('');
          setUser(profile);
        }}
      />
    );
  }

  return (
    <AppShell
      key={user.email}
      user={user}
      onLogout={() => {
        api.clearSession();
        api.setAiSettings(null);
        location.hash = '/login';
        setUser(null);
      }}
    />
  );
}

function AppShell({ user, onLogout }: { user: User; onLogout: () => void }) {
  const [state, setState] = useState<AppState>(emptyState);
  const [coursesLoaded, setCoursesLoaded] = useState(false);
  const [route, setRoute] = useState(location.hash);
  const [toast, setToast] = useState<{ text: string; error: boolean } | null>(null);
  const [menu, setMenu] = useState(false);
  const menuContainer = useMenuDismiss(menu, () => setMenu(false));
  const [courseView, setCourseView] = useState<CourseListView>({ query: '', sort: 'recent', list: false });
  const [dialog, setDialog] = useState<'help' | 'logout' | 'password' | 'ai' | null>(null);
  // Key/model AI riêng: nạp khi mở app, gửi kèm các request có gọi AI
  const [aiSettings, setAiSettingsState] = useState<AiSettings | null>(() => {
    const saved = readAiSettings(user.email);
    api.setAiSettings(saved);
    return saved;
  });

  function updateAiSettings(next: AiSettings | null) {
    saveAiSettings(user.email, next);
    api.setAiSettings(next);
    setAiSettingsState(next);
    setDialog(null);
    notify(next ? 'Đã lưu cài đặt AI.' : 'Đã xóa API key. Hệ thống dùng key chung.');
  }
  const [offline, setOffline] = useState(false);
  const [reloadToken, setReloadToken] = useState(0);
  const [panelWidths, setPanelWidths] = useState({ left: 240, right: 304 });
  const memory = useRef(new Map<string, WorkspaceMemory>());
  const update = useCallback((fn: (s: AppState) => AppState) => setState(fn), []);
  const notify = useCallback((text: string, tone?: 'error') => setToast({ text, error: tone === 'error' }), []);

  const refreshCourses = useCallback(async () => {
    try {
      const apiCourses = await api.listCourses();
      const appearance = readCourseAppearance(user.email);
      const mapped: Course[] = apiCourses.map(c => ({
        id: String(c.course_id),
        courseId: c.course_id,
        name: c.name,
        description: c.description || '',
        ...resolveAppearance(c.course_id, appearance[String(c.course_id)]),
        updatedAt: c.updated_at || c.created_at || new Date().toISOString(),
      }));
      setState(s => ({ ...s, courses: mapped }));

      // Tải tài liệu + danh sách chat của mọi môn để thẻ môn học và thống kê hiện đúng số liệu
      const details = await Promise.all(
        mapped.map(course =>
          Promise.all([api.listFiles(course.courseId), api.listChatSessions(course.courseId)])
            .then(([files, sessions]) => ({ course, files, sessions }))
            .catch(() => null),
        ),
      );
      setState(s => {
        let documents = s.documents;
        let conversations = s.conversations;
        for (const detail of details) {
          if (!detail) continue;
          const id = detail.course.id;
          documents = [...documents.filter(d => d.courseId !== id), ...mapApiDocs(detail.files, id)];
          // Giữ tin nhắn đã tải của các cuộc trò chuyện còn tồn tại
          const loaded = new Map(conversations.filter(c => c.courseId === id).map(c => [c.id, c.messages]));
          conversations = [
            ...conversations.filter(c => c.courseId !== id),
            ...mapApiSessions(detail.sessions, id).map(c => ({ ...c, messages: loaded.get(c.id) || [] })),
          ];
        }
        return { ...s, documents, conversations };
      });
    } catch (err) {
      console.warn('Failed to fetch courses from API', err);
      if ((err as { status?: number }).status === 0) return; // đã có dải cảnh báo mất kết nối
      notify(err instanceof Error ? `Không tải được danh sách môn học: ${err.message}` : 'Không tải được danh sách môn học.', 'error');
    } finally {
      setCoursesLoaded(true);
    }
  }, [user.email]);

  useEffect(() => {
    void refreshCourses();
  }, [refreshCourses]);

  // Chỉ cảnh báo khi mất kết nối thật (request không tới được máy chủ); tự kiểm tra lại cho tới khi có kết nối
  useEffect(() => {
    api.setConnectionHandler(online => setOffline(!online));
    return () => api.setConnectionHandler(null);
  }, []);

  useEffect(() => {
    if (!offline) return;
    const timer = setInterval(async () => {
      if (await api.checkHealth()) {
        setOffline(false);
        notify('Đã kết nối lại máy chủ.');
        void refreshCourses();
        setReloadToken(token => token + 1);
      }
    }, 5000);
    return () => clearInterval(timer);
  }, [offline, notify, refreshCourses]);

  async function retryConnection() {
    if (await api.checkHealth()) {
      setOffline(false);
      notify('Đã kết nối lại máy chủ.');
      void refreshCourses();
      setReloadToken(token => token + 1);
    }
  }

  // Chuyển trang theo hash, kèm hiệu ứng View Transition khi mở/đóng một môn học
  useEffect(() => {
    let previousRoute = location.hash;
    let listScrollY = window.scrollY;
    let transition: ViewTransition | undefined;
    const change = () => {
      const next = location.hash;
      if (next === previousRoute) return;
      const entering = previousRoute === '#/courses' && next.startsWith('#/courses/');
      const leaving = previousRoute.startsWith('#/courses/') && next === '#/courses';
      if (entering) listScrollY = window.scrollY;
      previousRoute = next;
      const render = () => {
        flushSync(() => setRoute(location.hash));
        if (leaving && location.hash === '#/courses') window.scrollTo({ top: listScrollY, behavior: 'instant' });
      };
      transition?.skipTransition();
      if ((!entering && !leaving) || !document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) return render();
      try {
        transition = document.startViewTransition(render);
        transition.ready.catch(() => {});
        transition.finished.catch(() => {});
      } catch {
        render();
      }
    };
    window.addEventListener('hashchange', change);
    return () => {
      window.removeEventListener('hashchange', change);
      transition?.skipTransition();
    };
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 6500);
    return () => clearTimeout(timer);
  }, [toast]);

  let courseId = '';
  try {
    courseId = decodeURIComponent(route.match(/^#\/courses\/(.+)$/)?.[1] || '');
  } catch {
    /* Đường dẫn không hợp lệ sẽ hiện "Không tìm thấy môn học". */
  }
  const course = state.courses.find(c => c.id === courseId);

  function navigate(id?: string) {
    location.hash = id ? `/courses/${encodeURIComponent(id)}` : '/courses';
  }

  const accountControls = (
    <div className="header-right">
      <div className="user-menu-wrap" ref={menuContainer}>
        <button className="user-trigger" aria-label={`Tài khoản ${user.name}`} aria-expanded={menu} onClick={() => setMenu(!menu)}>
          <span className="user-avatar">{user.name.charAt(0).toUpperCase()}</span>
          <span className="user-name">{user.name}</span>
          <ChevronDown size={14} />
        </button>
        {menu && (
          <div className="dropdown user-dropdown">
            <div className="user-dropdown-info">
              <strong>{user.name}</strong>
              <small title={user.email}>{user.email}</small>
            </div>
            <button
              className="compact-help"
              onClick={() => {
                menuContainer.current?.querySelector('button')?.focus();
                setDialog('help');
                setMenu(false);
              }}
            >
              <HelpCircle size={16} /> Hướng dẫn
            </button>
            <button
              onClick={() => {
                menuContainer.current?.querySelector('button')?.focus();
                setMenu(false);
                setDialog('password');
              }}
            >
              <KeyRound size={16} /> Đổi mật khẩu
            </button>
            <button
              onClick={() => {
                menuContainer.current?.querySelector('button')?.focus();
                setMenu(false);
                setDialog('ai');
              }}
            >
              <Sparkles size={16} /> Cài đặt AI
              {aiSettings && <span className="menu-badge">Key riêng</span>}
            </button>
            <button
              onClick={() => {
                menuContainer.current?.querySelector('button')?.focus();
                setMenu(false);
                setDialog('logout');
              }}
            >
              <LogOut size={16} /> Đăng xuất
            </button>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className={`app-shell ${courseId ? 'is-workspace' : ''}`}>
      <header className="app-header">
        <button className="brand-button" onClick={() => navigate()} aria-label="Trang môn học">
          <Brand small />
        </button>
        <nav className="main-nav" aria-label="Điều hướng chính">
          <button className={!courseId ? 'nav-active' : ''} aria-current={!courseId ? 'page' : undefined} onClick={() => navigate()}>
            <BookOpen size={15} /> Môn học
          </button>
          <button onClick={() => setDialog('help')}>Hướng dẫn</button>
        </nav>
        {accountControls}
      </header>

      {offline && (
        <div className="connection-banner" role="alert">
          <WifiOff size={17} />
          <span>Mất kết nối máy chủ. Đang tự thử kết nối lại…</span>
          <button className="text-button" onClick={() => void retryConnection()}>Thử lại ngay</button>
        </div>
      )}

      {!coursesLoaded ? (
        <main className="empty-state">
          <p className="muted">Đang tải môn học từ máy chủ…</p>
        </main>
      ) : course ? (
        <CourseWorkspacePage
          key={`${course.id}:${reloadToken}`}
          userName={user.name}
          userEmail={user.email}
          course={course}
          state={state}
          update={update}
          onBack={() => navigate()}
          notify={notify}
          memory={memory.current}
          panelWidths={panelWidths}
          onResize={(side, width) => setPanelWidths(previous => ({ ...previous, [side]: width }))}
        />
      ) : courseId ? (
        <main className="empty-state unavailable-course">
          <HelpCircle size={38} />
          <h1>Không tìm thấy môn học</h1>
          <p>Môn học có thể đã bị xóa hoặc đường dẫn không hợp lệ.</p>
          <button className="button button-primary" onClick={() => navigate()}>Về danh sách môn học</button>
        </main>
      ) : (
        <CoursesPage
          view={courseView}
          onViewChange={setCourseView}
          state={state}
          update={update}
          onOpen={id => navigate(id)}
          notify={notify}
          user={user}
          onRefresh={refreshCourses}
        />
      )}

      {!courseId && (
        <footer className="app-footer">
          <span>RAG Course</span>
          <span>Dữ liệu được lưu trên máy chủ RAG Course.</span>
        </footer>
      )}

      {toast && (
        <div className={`toast ${toast.error ? 'toast-error' : ''}`} role={toast.error ? 'alert' : 'status'}>
          {toast.error ? <CircleAlert size={19} /> : <CheckCircle2 size={19} />}
          <span>{toast.text}</span>
          <button className="icon-button" aria-label="Đóng thông báo" onClick={() => setToast(null)}><X size={16} /></button>
        </div>
      )}

      {dialog === 'help' && (
        <Modal title="Một không gian, ba bước khám phá" onClose={() => setDialog(null)}>
          <div className="help-steps">
            <div><span>01</span><section><h3>Chọn hoặc tạo môn học</h3><p>Mỗi môn giữ riêng nguồn tài liệu và lịch sử trò chuyện.</p></section></div>
            <div><span>02</span><section><h3>Tải lên tài liệu</h3><p>Tải lên PDF, DOCX, TXT hoặc MD. Hệ thống đọc và chuẩn bị tài liệu để tìm đúng đoạn khi bạn hỏi; tệp lớn có thể mất vài phút.</p></section></div>
            <div><span>03</span><section><h3>Hỏi đáp và đối chiếu nguồn</h3><p>AI Gemini trả lời dựa trên nội dung các tài liệu bạn chọn và ghi rõ nguồn.</p></section></div>
          </div>
          <div className="modal-actions">
            <button className="button button-primary" onClick={() => setDialog(null)}>Đã hiểu</button>
          </div>
        </Modal>
      )}

      {dialog === 'ai' && (
        <AiSettingsDialog current={aiSettings} onSave={updateAiSettings} onClose={() => setDialog(null)} />
      )}

      {dialog === 'password' && (
        <ChangePasswordDialog
          email={user.email}
          onClose={() => setDialog(null)}
          onRelogin={() => {
            memory.current.clear();
            onLogout();
          }}
        />
      )}

      {dialog === 'logout' && (
        <Modal title="Đăng xuất?" onClose={() => setDialog(null)}>
          <p>Môn học, tài liệu và lịch sử trò chuyện vẫn được lưu trên máy chủ. Bản nháp câu hỏi đang soạn sẽ bị mất.</p>
          <div className="modal-actions">
            <button className="button button-secondary" onClick={() => setDialog(null)}>Hủy</button>
            <button
              className="button button-primary"
              onClick={() => {
                memory.current.clear();
                onLogout();
              }}
            >
              Đăng xuất
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}

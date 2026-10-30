import { useCallback, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { ChevronDown, LogOut, RotateCcw, Settings2, HelpCircle, BookOpen, X, CheckCircle2 } from 'lucide-react';
import { Brand } from '../components/Brand';
import { Modal } from '../components/Modal';
import { LoginPage } from '../features/auth/LoginPage';
import { CoursesPage, type CourseListView } from '../features/courses/CoursesPage';
import { useMenuDismiss } from '../components/use-menu-dismiss';
import { CourseWorkspacePage, type WorkspaceMemory } from '../features/courses/CourseWorkspacePage';
import { createSeedState, readDemoState, courseColors, type DemoUser, type DemoState, type Course } from '../lib/demo-domain';
import { api } from '../lib/api';

export function App() {
  const [user, setUser] = useState<DemoUser | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);

  // Check saved session on startup
  useEffect(() => {
    const token = api.getToken();
    if (!token) {
      setCheckingAuth(false);
      return;
    }

    api.getMe()
      .then(me => {
        setUser({
          name: me.username,
          email: me.email,
          id: me.id,
          isApi: true,
        });
      })
      .catch(() => {
        api.clearSession();
      })
      .finally(() => {
        setCheckingAuth(false);
      });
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
        onLogin={profile => {
          location.hash = '/courses';
          setUser(profile);
        }}
      />
    );
  }

  return (
    <DemoApplication
      key={user.email}
      user={user}
      onLogout={() => {
        api.clearSession();
        location.hash = '/login';
        setUser(null);
      }}
    />
  );
}

function DemoApplication({ user, onLogout }: { user: DemoUser; onLogout: () => void }) {
  const storageKey = `rag-course-demo-v1:${user.email}`;
  const [state, setState] = useState<DemoState>(() => readDemoState(storageKey));
  const [route, setRoute] = useState(location.hash);
  const [toast, setToast] = useState('');
  const [menu, setMenu] = useState(false);
  const menuContainer = useMenuDismiss(menu, () => setMenu(false));
  const [courseView, setCourseView] = useState<CourseListView>({ query: '', sort: 'recent', list: false });
  const [dialog, setDialog] = useState<'help' | 'settings' | 'reset' | null>(null);
  const [mode, setMode] = useState('normal');
  const [panelWidths, setPanelWidths] = useState({ left: 266, right: 304 });
  const [storageError, setStorageError] = useState(false);
  const files = useRef(new Map<string, File>());
  const memory = useRef(new Map<string, WorkspaceMemory>());
  const update = useCallback((fn: (s: DemoState) => DemoState) => setState(fn), []);
  const notify = useCallback((text: string) => setToast(text), []);

  const refreshCourses = useCallback(async () => {
    if (!user.isApi) return;
    try {
      const apiCourses = await api.listCourses();
      const mapped: Course[] = apiCourses.map((c, i) => ({
        id: String(c.course_id),
        courseId: c.course_id,
        name: c.name,
        description: c.description || '',
        color: courseColors[i % courseColors.length],
        icon: 'book',
        updatedAt: c.updated_at || c.created_at || new Date().toISOString(),
      }));
      setState(s => ({ ...s, courses: mapped }));
    } catch (err) {
      console.warn('Failed to fetch courses from API', err);
    }
  }, [user.isApi]);

  // Load courses from backend if using real API
  useEffect(() => {
    if (user.isApi) {
      refreshCourses();
    }
  }, [user.isApi, refreshCourses]);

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
      } catch { render(); }
    };
    window.addEventListener('hashchange', change);
    return () => { window.removeEventListener('hashchange', change); transition?.skipTransition(); };
  }, []);

  useEffect(() => { if (!toast) return; const timer = setTimeout(() => setToast(''), 6500); return () => clearTimeout(timer); }, [toast]);

  useEffect(() => {
    if (user.isApi) return; // For API users, backend manages persistence
    try {
      localStorage.setItem(storageKey, JSON.stringify({ ...state, documents: state.documents.filter(doc => !doc.local) }));
      setStorageError(false);
    } catch {
      setStorageError(true);
    }
  }, [state, storageKey, user.isApi]);

  useEffect(() => {
    if (user.isApi) return;
    const timer = setInterval(() => setState(s => s.documents.some(d => d.status === 'processing' && (d.readyAt || Infinity) <= Date.now()) ? { ...s, documents: s.documents.map(d => d.status === 'processing' && (d.readyAt || Infinity) <= Date.now() ? { ...d, status: 'ready' } : d) } : s), 500);
    return () => clearInterval(timer);
  }, [user.isApi]);

  let courseId = '';
  try {
    courseId = decodeURIComponent(route.match(/^#\/courses\/(.+)$/)?.[1] || '');
  } catch {
    /* Invalid route is rendered as an unavailable course. */
  }
  const course = state.courses.find(c => c.id === courseId);

  function navigate(id?: string) {
    location.hash = id ? `/courses/${encodeURIComponent(id)}` : '/courses';
  }

  const accountControls = (
    <div className="header-right">
      <button className="demo-badge" onClick={() => setDialog('settings')} title="Thiết lập kịch bản kết nối">
        <span className="status-dot" style={{ background: user.isApi ? '#438a4d' : undefined }} />
        {user.isApi ? 'Backend: Đã kết nối' : mode === 'normal' ? 'Chế độ demo' : mode === 'slow' ? 'Demo phản hồi chậm' : 'Demo trạng thái lỗi'}
      </button>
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
              <small>{user.email}</small>
              {user.isApi && <small style={{ color: '#438a4d', fontWeight: 600 }}>Tài khoản Backend ID: {user.id}</small>}
            </div>
            <button onClick={() => { setDialog('settings'); setMenu(false); }}>
              <Settings2 size={16} /> Thiết lập kết nối
            </button>
            {!user.isApi && (
              <button onClick={() => { setDialog('reset'); setMenu(false); }}>
                <RotateCcw size={16} /> Đặt lại dữ liệu demo
              </button>
            )}
            <button onClick={() => { setMenu(false); files.current.clear(); memory.current.clear(); onLogout(); }}>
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
          <button className="nav-active" onClick={() => navigate()}>
            <BookOpen size={15} /> Môn học
          </button>
          <button onClick={() => setDialog('help')}>Hướng dẫn</button>
        </nav>
        {accountControls}
      </header>

      {storageError && <div className="storage-warning" role="alert">Không lưu được dữ liệu demo trên máy. Các thay đổi vẫn dùng được trong phiên này.</div>}

      {course ? (
        <CourseWorkspacePage
          panelWidths={panelWidths}
          onResize={(side, width) => setPanelWidths(previous => ({ ...previous, [side]: width }))}
          key={course.id}
          course={course}
          state={state}
          update={update}
          onBack={() => navigate()}
          notify={notify}
          files={files.current}
          memory={memory.current}
          mode={mode}
          user={user}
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
          <span>RAG Course <span className="footer-dot">·</span> Học từ nguồn. Hiểu đến gốc.</span>
          <span>{user.isApi ? 'Dữ liệu được đồng bộ hóa với máy chủ RAG Backend.' : 'Dữ liệu demo được lưu trên thiết bị này.'}</span>
        </footer>
      )}

      {toast && (
        <div className="toast" role="status">
          <CheckCircle2 size={19} />
          <span>{toast}</span>
          <button className="icon-button" aria-label="Đóng thông báo" onClick={() => setToast('')}><X size={16} /></button>
        </div>
      )}

      {dialog === 'help' && (
        <Modal title="Một không gian, ba bước khám phá" onClose={() => setDialog(null)}>
          <div className="help-steps">
            <div><span>01</span><section><h3>Chọn hoặc tạo môn học</h3><p>Mỗi môn giữ riêng nguồn tài liệu và lịch sử trò chuyện.</p></section></div>
            <div><span>02</span><section><h3>Tải lên và Index tài liệu</h3><p>Tài liệu được phân tích và lập chỉ mục bằng ChromaDB & BM25.</p></section></div>
            <div><span>03</span><section><h3>Hỏi đáp và đối chiếu trích dẫn</h3><p>AI Gemini trả lời dựa trên nội dung tài liệu và trích dẫn trang nguồn.</p></section></div>
          </div>
          <p className="demo-modal-note">
            {user.isApi
              ? 'Đang kết nối Backend: Tất cả thao tác (tạo môn, upload, hỏi đáp RAG, lịch sử chat) đều chạy thực tế trên server.'
              : 'Chế độ demo offline: Không kết nối máy chủ.'}
          </p>
        </Modal>
      )}

      {dialog === 'settings' && (
        <Modal title="Thiết lập kết nối" onClose={() => setDialog(null)}>
          <p className="muted">Trạng thái kết nối hiện tại.</p>
          <div className="demo-mode-options">
            <label style={{ cursor: 'default' }}>
              <span>
                <strong>{user.isApi ? 'Đang dùng Backend API' : 'Đang dùng Chế độ Demo Offline'}</strong>
                <small>{user.isApi ? `Tài khoản: ${user.name} (${user.email})` : 'Dữ liệu mẫu trên trình duyệt'}</small>
              </span>
            </label>
            {!user.isApi && [['normal', 'Bình thường', 'Phản hồi mẫu và trạng thái xử lý nhanh.'], ['slow', 'Phản hồi chậm', 'Quan sát trạng thái đang tải và khóa gửi trùng.'], ['error', 'Mô phỏng lỗi', 'Tài liệu mới và phản hồi chat báo thất bại.']].map(([value, title, description]) => (
              <label key={value}>
                <input type="radio" name="demo-mode" value={value} checked={mode === value} onChange={() => setMode(value)} />
                <span><strong>{title}</strong><small>{description}</small></span>
              </label>
            ))}
          </div>
          <div className="modal-actions">
            <button className="button button-primary" onClick={() => setDialog(null)}>Đóng</button>
          </div>
        </Modal>
      )}

      {dialog === 'reset' && (
        <Modal title="Đặt lại dữ liệu demo?" onClose={() => setDialog(null)}>
          <p>Các môn và cuộc trò chuyện mẫu sẽ trở về ban đầu. Môn bạn tạo và lịch sử demo hiện tại sẽ bị xóa.</p>
          <div className="modal-actions">
            <button className="button button-secondary" onClick={() => setDialog(null)}>Hủy</button>
            <button className="button button-danger" onClick={() => { setState(createSeedState()); files.current.clear(); memory.current.clear(); navigate(); setDialog(null); notify('Đã khôi phục bộ dữ liệu demo ban đầu.'); }}>Đặt lại demo</button>
          </div>
        </Modal>
      )}
    </div>
  );
}

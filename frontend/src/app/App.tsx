import { useCallback, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { ChevronDown, LogOut, RotateCcw, Settings2, HelpCircle, BookOpen, X, CheckCircle2 } from 'lucide-react';
import { Brand } from '../components/Brand';
import { Modal } from '../components/Modal';
import { LoginPage } from '../features/auth/LoginPage';
import { CoursesPage, type CourseListView } from '../features/courses/CoursesPage';
import { useMenuDismiss } from '../components/use-menu-dismiss';
import { CourseWorkspacePage, type WorkspaceMemory } from '../features/courses/CourseWorkspacePage';
import { createSeedState, readDemoState, type DemoUser, type DemoState } from '../lib/demo-domain';

export function App() {
  const [user, setUser] = useState<DemoUser | null>(null);
  if (!user) return <LoginPage onLogin={profile => { location.hash = '/courses'; setUser(profile); }} />;
  return <DemoApplication key={user.email} user={user} onLogout={() => { location.hash = '/login'; setUser(null); }} />;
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
  // ponytail: widths last for this demo session; persist them when cross-session preferences are needed.
  const [panelWidths, setPanelWidths] = useState({ left: 266, right: 304 });
  const [storageError, setStorageError] = useState(false);
  const files = useRef(new Map<string, File>());
  const memory = useRef(new Map<string, WorkspaceMemory>());
  const update = useCallback((fn: (s: DemoState) => DemoState) => setState(fn), []);
  const notify = useCallback((text: string) => setToast(text), []);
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
      // React must commit before the browser captures the new view: https://react.dev/reference/react-dom/flushSync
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
  useEffect(() => { try { localStorage.setItem(storageKey, JSON.stringify({ ...state, documents: state.documents.filter(doc => !doc.local) })); setStorageError(false); } catch { setStorageError(true); } }, [state, storageKey]);
  useEffect(() => { const timer = setInterval(() => setState(s => s.documents.some(d => d.status === 'processing' && (d.readyAt || Infinity) <= Date.now()) ? { ...s, documents: s.documents.map(d => d.status === 'processing' && (d.readyAt || Infinity) <= Date.now() ? { ...d, status: 'ready' } : d) } : s), 500); return () => clearInterval(timer); }, []);
  let courseId = ''; try { courseId = decodeURIComponent(route.match(/^#\/courses\/(.+)$/)?.[1] || ''); } catch { /* Invalid route is rendered as an unavailable course. */ }
  const course = state.courses.find(c => c.id === courseId);
  function navigate(id?: string) { location.hash = id ? `/courses/${encodeURIComponent(id)}` : '/courses'; }
  const accountControls = <div className="header-right"><button className="demo-badge" onClick={() => setDialog('settings')} title="Thiết lập kịch bản demo"><span className="status-dot" /> {mode === 'normal' ? 'Chế độ demo' : mode === 'slow' ? 'Demo phản hồi chậm' : 'Demo trạng thái lỗi'}</button><div className="user-menu-wrap" ref={menuContainer}><button className="user-trigger" aria-label={`Tài khoản ${user.name}`} aria-expanded={menu} onClick={() => setMenu(!menu)}><span className="user-avatar">{user.name.charAt(0).toUpperCase()}</span><span className="user-name">{user.name}</span><ChevronDown size={14} /></button>{menu && <div className="dropdown user-dropdown"><div className="user-dropdown-info"><strong>{user.name}</strong><small>{user.email}</small></div><button onClick={() => { setDialog('settings'); setMenu(false); }}><Settings2 size={16} /> Thiết lập demo</button><button onClick={() => { setDialog('reset'); setMenu(false); }}><RotateCcw size={16} /> Đặt lại dữ liệu demo</button><button onClick={() => { setMenu(false); files.current.clear(); memory.current.clear(); onLogout(); }}><LogOut size={16} /> Đăng xuất</button></div>}</div></div>;
  return <div className={`app-shell ${courseId ? 'is-workspace' : ''}`}><header className="app-header"><button className="brand-button" onClick={() => navigate()} aria-label="Trang môn học"><Brand small /></button><nav className="main-nav" aria-label="Điều hướng chính"><button className="nav-active" onClick={() => navigate()}><BookOpen size={15} /> Môn học</button><button onClick={() => setDialog('help')}>Hướng dẫn</button></nav>{accountControls}</header>
    {storageError && <div className="storage-warning" role="alert">Không lưu được dữ liệu demo trên máy. Các thay đổi vẫn dùng được trong phiên này.</div>}
    {course ? <CourseWorkspacePage panelWidths={panelWidths} onResize={(side, width) => setPanelWidths(previous => ({ ...previous, [side]: width }))} key={course.id} course={course} state={state} update={update} onBack={() => navigate()} notify={notify} files={files.current} memory={memory.current} mode={mode} /> : courseId ? <main className="empty-state unavailable-course"><HelpCircle size={38} /><h1>Không tìm thấy môn học</h1><p>Môn học có thể đã bị xóa hoặc đường dẫn không hợp lệ.</p><button className="button button-primary" onClick={() => navigate()}>Về danh sách môn học</button></main> : <CoursesPage view={courseView} onViewChange={setCourseView} state={state} update={update} onOpen={id => navigate(id)} notify={notify} />}
    {!courseId && <footer className="app-footer"><span>RAG Course <span className="footer-dot">·</span> Học từ nguồn. Hiểu đến gốc.</span><span>Dữ liệu demo được lưu trên thiết bị này.</span></footer>}
    {toast && <div className="toast" role="status"><CheckCircle2 size={19} /><span>{toast}</span><button className="icon-button" aria-label="Đóng thông báo" onClick={() => setToast('')}><X size={16} /></button></div>}
    {dialog === 'help' && <Modal title="Một không gian, ba bước khám phá" onClose={() => setDialog(null)}><div className="help-steps"><div><span>01</span><section><h3>Chọn một môn học</h3><p>Mỗi môn giữ riêng nguồn tài liệu và lịch sử trò chuyện.</p></section></div><div><span>02</span><section><h3>Chọn nguồn, đặt câu hỏi</h3><p>Dùng nguồn mẫu để trải nghiệm phản hồi và citation. Tài liệu tự thêm chỉ xem cục bộ, chưa được AI đọc.</p></section></div><div><span>03</span><section><h3>Kiểm tra bằng chứng</h3><p>Bấm trích dẫn dưới câu trả lời để mở đúng trang PDF.</p></section></div></div><p className="demo-modal-note">Bản frontend không kết nối server hay AI. Đăng nhập là mô phỏng; không dùng mật khẩu thật.</p></Modal>}
    {dialog === 'settings' && <Modal title="Thiết lập trải nghiệm demo" onClose={() => setDialog(null)}><p className="muted">Thử các trạng thái giao diện mà không cần máy chủ.</p><div className="demo-mode-options">{[['normal', 'Bình thường', 'Phản hồi mẫu và trạng thái xử lý nhanh.'], ['slow', 'Phản hồi chậm', 'Quan sát trạng thái đang tải và khóa gửi trùng.'], ['error', 'Mô phỏng lỗi', 'Tài liệu mới và phản hồi chat báo thất bại.']].map(([value, title, description]) => <label key={value}><input type="radio" name="demo-mode" value={value} checked={mode === value} onChange={() => setMode(value)} /><span><strong>{title}</strong><small>{description}</small></span></label>)}</div><div className="modal-actions"><button className="button button-primary" onClick={() => setDialog(null)}>Lưu thiết lập</button></div></Modal>}
    {dialog === 'reset' && <Modal title="Đặt lại dữ liệu demo?" onClose={() => setDialog(null)}><p>Các môn và cuộc trò chuyện mẫu sẽ trở về ban đầu. Môn bạn tạo và lịch sử demo hiện tại sẽ bị xóa.</p><div className="modal-actions"><button className="button button-secondary" onClick={() => setDialog(null)}>Hủy</button><button className="button button-danger" onClick={() => { setState(createSeedState()); files.current.clear(); memory.current.clear(); navigate(); setDialog(null); notify('Đã khôi phục bộ dữ liệu demo ban đầu.'); }}>Đặt lại demo</button></div></Modal>}
  </div>;
}

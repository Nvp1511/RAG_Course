import { useMemo, useState, type FormEvent } from 'react';
import { Plus, Search, ArrowUpRight, Database, Brain, Network, Code2, Globe, Cpu, MoreHorizontal, Pencil, Trash2, BookOpen, ArrowDownWideNarrow, LayoutGrid, List, BookMarked, MessageSquare, FileText, Sparkles } from 'lucide-react';
import type { Course, DemoState, DemoUser } from '../../lib/demo-domain';
import { courseColors, validateCourse } from '../../lib/demo-domain';
import { Modal } from '../../components/Modal';
import { useMenuDismiss } from '../../components/use-menu-dismiss';
import { api } from '../../lib/api';

const icons: Record<string, typeof Database> = { database: Database, brain: Brain, network: Network, code: Code2, globe: Globe, cpu: Cpu, book: BookOpen };
export function CourseIcon({ course, size = 25 }: { course: Course; size?: number }) { const Icon = icons[course.icon] || BookOpen; return <Icon size={size} strokeWidth={1.6} aria-hidden="true" />; }
export interface CourseListView { query: string; sort: string; list: boolean }

export function CoursesPage({
  state,
  update,
  onOpen,
  notify,
  view,
  onViewChange,
  user,
  onRefresh,
}: {
  state: DemoState;
  update: (fn: (s: DemoState) => DemoState) => void;
  onOpen: (id: string) => void;
  notify: (text: string) => void;
  view: CourseListView;
  onViewChange: (view: CourseListView) => void;
  user?: DemoUser;
  onRefresh?: () => Promise<void>;
}) {
  const { query, sort, list } = view;
  const [editing, setEditing] = useState<Course | 'new' | null>(null);
  const [deleting, setDeleting] = useState<Course | null>(null);
  const [menu, setMenu] = useState<string | null>(null);
  const menuContainer = useMenuDismiss(menu !== null, () => setMenu(null));
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [color, setColor] = useState('sage');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const filtered = useMemo(() => state.courses.filter(c => c.name.toLocaleLowerCase('vi').includes(query.trim().toLocaleLowerCase('vi'))).sort((a, b) => sort === 'name' ? a.name.localeCompare(b.name, 'vi') : b.updatedAt.localeCompare(a.updatedAt)), [state.courses, query, sort]);

  function openForm(course?: Course) {
    setMenu(null);
    setEditing(course || 'new');
    setName(course?.name || '');
    setDescription(course?.description || '');
    setColor(course?.color || 'sage');
    setError('');
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    const validation = validateCourse(name);
    if (validation) return setError(validation);

    if (user?.isApi) {
      setBusy(true);
      try {
        if (editing === 'new') {
          const res = await api.createCourse(name.trim(), description.trim());
          const newCourse: Course = {
            id: String(res.course_id),
            courseId: res.course_id,
            name: res.name,
            description: res.description || '',
            color,
            icon: 'book',
            updatedAt: res.created_at || new Date().toISOString(),
          };
          update(s => ({ ...s, courses: [newCourse, ...s.courses] }));
          notify('Đã tạo môn học. Bạn có thể mở và thêm tài liệu.');
        } else if (editing) {
          const courseId = editing.courseId || editing.id;
          const res = await api.updateCourse(courseId, name.trim(), description.trim());
          update(s => ({
            ...s,
            courses: s.courses.map(c => c.id === editing.id ? { ...c, name: res.name, description: res.description || '', color } : c),
          }));
          notify('Đã cập nhật môn học.');
        }
        setEditing(null);
        if (onRefresh) await onRefresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Không thể lưu môn học.');
      } finally {
        setBusy(false);
      }
      return;
    }

    if (state.courses.some(c => c.id !== (editing === 'new' ? '' : editing?.id) && c.name.toLocaleLowerCase('vi') === name.trim().toLocaleLowerCase('vi'))) {
      return setError('Bạn đã có môn học trùng tên. Hãy chọn một tên khác.');
    }
    const course: Course = { id: editing === 'new' ? crypto.randomUUID() : editing!.id, name: name.trim(), description: description.trim(), color, icon: editing === 'new' ? 'book' : editing!.icon, updatedAt: new Date().toISOString() };
    update(s => ({ ...s, courses: editing === 'new' ? [course, ...s.courses] : s.courses.map(c => c.id === course.id ? course : c) }));
    setEditing(null);
    notify(editing === 'new' ? 'Đã tạo môn học. Bạn có thể mở và thêm tài liệu.' : 'Đã cập nhật môn học.');
  }

  async function handleDelete() {
    if (!deleting) return;
    if (user?.isApi) {
      setBusy(true);
      try {
        const courseId = deleting.courseId || deleting.id;
        await api.deleteCourse(courseId);
        update(s => ({
          courses: s.courses.filter(c => c.id !== deleting.id),
          documents: s.documents.filter(d => d.courseId !== deleting.id),
          conversations: s.conversations.filter(c => c.courseId !== deleting.id),
        }));
        setDeleting(null);
        notify('Đã xóa môn học thành công.');
        if (onRefresh) await onRefresh();
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Không thể xóa môn học.');
      } finally {
        setBusy(false);
      }
      return;
    }

    update(s => ({
      courses: s.courses.filter(c => c.id !== deleting.id),
      documents: s.documents.filter(d => d.courseId !== deleting.id),
      conversations: s.conversations.filter(c => c.courseId !== deleting.id),
    }));
    setDeleting(null);
    notify('Đã xóa môn học và dữ liệu demo liên quan.');
  }

  return <main className="courses-page">
    <section className="course-hero">
      <div className="hero-copy">
        <span className="eyebrow">GÓC HỌC TẬP CỦA BẠN</span>
        <h1>Mọi kiến thức,<br /><em>một không gian.</em></h1>
        <p>Tập hợp tài liệu, trò chuyện với kiến thức<br className="desktop-break" /> và tìm câu trả lời có căn cứ.</p>
        <div className="hero-stats">
          <span><BookMarked size={16} /> <strong>{state.courses.length}</strong> môn học</span>
          <span><FileText size={16} /><strong>{state.documents.length}</strong> tài liệu</span>
          <span><MessageSquare size={16} /><strong>{state.conversations.length}</strong> cuộc trò chuyện</span>
        </div>
      </div>
      <div className="hero-art" aria-hidden="true">
        <div className="art-grid" />
        <div className="art-sheet sheet-back" />
        <div className="art-sheet sheet-front">
          <span className="art-eyebrow">MỖI NGÀY MỘT ĐIỀU MỚI</span>
          <BookOpen size={52} strokeWidth={1.1} />
          <span className="art-rule" />
          <span className="art-rule small" />
          <span className="art-sticker"><Sparkles size={14} /> Hiểu sâu hơn.</span>
        </div>
        <span className="art-star">✳</span>
        <span className="art-caption">MAKE ROOM<br />FOR WHAT YOU KNOW.</span>
      </div>
    </section>

    <section className="courses-section">
      <div className="section-heading">
        <div>
          <h2>Môn học của tôi <span>{state.courses.length.toString().padStart(2, '0')}</span></h2>
          <p>Mở một môn học để tiếp tục khám phá.</p>
        </div>
        <button className="button button-primary" onClick={() => openForm()}><Plus size={18} /> Tạo môn học</button>
      </div>

      <div className="course-toolbar">
        <label className="search-input">
          <Search size={18} />
          <input aria-label="Tìm môn học" placeholder="Tìm tên môn học…" value={query} onChange={e => onViewChange({ ...view, query: e.target.value })} />
          {query && <button className="clear-search" onClick={() => onViewChange({ ...view, query: '' })} aria-label="Xóa tìm kiếm">×</button>}
        </label>
        <div className="toolbar-right">
          <label className="sort-select">
            <ArrowDownWideNarrow size={16} />
            <select aria-label="Sắp xếp môn học" value={sort} onChange={e => onViewChange({ ...view, sort: e.target.value })}>
              <option value="recent">Cập nhật gần nhất</option>
              <option value="name">Tên môn A–Z</option>
            </select>
          </label>
          <div className="view-toggle">
            <button className={!list ? 'active' : ''} onClick={() => onViewChange({ ...view, list: false })} aria-label="Xem dạng lưới" aria-pressed={!list}><LayoutGrid size={17} /></button>
            <button className={list ? 'active' : ''} onClick={() => onViewChange({ ...view, list: true })} aria-label="Xem dạng danh sách" aria-pressed={list}><List size={19} /></button>
          </div>
        </div>
      </div>

      <div className={`course-grid ${list ? 'course-list' : ''}`}>
        {filtered.map(course => (
          <article className={`course-card theme-${course.color}`} key={course.id}>
            <div className="course-card-top">
              <span className="course-icon" style={{ viewTransitionName: `course-icon-${CSS.escape(course.id)}` }}>
                <CourseIcon course={course} />
              </span>
              <div className="card-menu-wrap" ref={menu === course.id ? menuContainer : undefined}>
                <button className="icon-button" aria-label={`Tùy chọn ${course.name}`} aria-expanded={menu === course.id} onClick={() => setMenu(menu === course.id ? null : course.id)}>
                  <MoreHorizontal size={21} />
                </button>
                {menu === course.id && (
                  <div className="dropdown card-dropdown">
                    <button onClick={() => openForm(course)}><Pencil size={15} /> Chỉnh sửa môn học</button>
                    <button className="danger-text" onClick={() => { setDeleting(course); setMenu(null); }}><Trash2 size={15} /> Xóa môn học</button>
                    <button onClick={() => setMenu(null)}>Đóng menu</button>
                  </div>
                )}
              </div>
            </div>
            <button className="course-card-content" onClick={() => onOpen(course.id)}>
              <h3 style={{ viewTransitionName: `course-title-${CSS.escape(course.id)}` }}>{course.name}</h3>
              <p>{course.description || 'Thêm tài liệu đầu tiên để bắt đầu hành trình học tập.'}</p>
              <div className="course-card-footer">
                <span><FileText size={14} /> {state.documents.filter(d => d.courseId === course.id).length} tài liệu</span>
                <span className="course-open"><ArrowUpRight size={18} /></span>
              </div>
            </button>
          </article>
        ))}
        {!query && (
          <button className="course-card add-course-card" onClick={() => openForm()}>
            <span className="add-course-circle"><Plus size={24} /></span>
            <strong>Một khởi đầu mới</strong>
            <span>Tạo không gian cho môn học tiếp theo.</span>
          </button>
        )}
      </div>

      {query && filtered.length === 0 && (
        <div className="empty-state">
          <Search size={32} />
          <h3>Chưa tìm thấy môn học</h3>
          <p>Thử một từ khóa khác hoặc xóa tìm kiếm.</p>
          <button className="button button-secondary" onClick={() => onViewChange({ ...view, query: '' })}>Xóa tìm kiếm</button>
        </div>
      )}
      <div className="course-bottom-note">
        <Sparkles size={16} />
        <p>Một câu hỏi hay có thể mở ra cả một thế giới kiến thức.</p>
      </div>
    </section>

    {editing && (
      <Modal title={editing === 'new' ? 'Tạo môn học mới' : 'Chỉnh sửa môn học'} onClose={() => setEditing(null)}>
        <form onSubmit={save} className="modal-form">
          <p className="muted">Một không gian riêng cho tài liệu và những câu hỏi của bạn.</p>
          <label>
            Tên môn học
            <input autoFocus required maxLength={100} value={name} onChange={e => setName(e.target.value)} placeholder="Ví dụ: Phân tích thiết kế hệ thống" />
          </label>
          <label>
            Mô tả ngắn
            <textarea maxLength={240} rows={3} value={description} onChange={e => setDescription(e.target.value)} placeholder="Bạn sẽ khám phá điều gì trong môn học này?" />
          </label>
          <fieldset className="color-picker">
            <legend>Màu nhận diện</legend>
            {courseColors.map(c => (
              <button key={c} type="button" className={`color-swatch theme-${c} ${color === c ? 'selected' : ''}`} aria-label={`Màu ${c}`} aria-pressed={color === c} onClick={() => setColor(c)} />
            ))}
          </fieldset>
          {error && <p className="form-error" role="alert">{error}</p>}
          <div className="modal-actions">
            <button type="button" className="button button-secondary" disabled={busy} onClick={() => setEditing(null)}>Hủy</button>
            <button className="button button-primary" disabled={busy}>
              {busy ? 'Đang lưu…' : editing === 'new' ? 'Tạo môn học' : 'Lưu thay đổi'}
              <ArrowUpRight size={16} />
            </button>
          </div>
        </form>
      </Modal>
    )}

    {deleting && (
      <Modal title="Xóa môn học?" onClose={() => setDeleting(null)}>
        <p>Bạn sẽ xóa <strong>{deleting.name}</strong> cùng tài liệu và lịch sử liên quan. Thao tác này không thể hoàn tác riêng lẻ.</p>
        <div className="modal-actions">
          <button className="button button-secondary" disabled={busy} onClick={() => setDeleting(null)}>Giữ lại</button>
          <button className="button button-danger" disabled={busy} onClick={handleDelete}>
            {busy ? 'Đang xóa…' : 'Xóa môn học'}
          </button>
        </div>
      </Modal>
    )}
  </main>;
}

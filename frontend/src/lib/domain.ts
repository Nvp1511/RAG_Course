/**
 * Kiểu dữ liệu dùng trong giao diện + quy tắc kiểm tra phía client.
 * Dữ liệu thật luôn đến từ backend (xem lib/api.ts).
 */

export interface User {
  id: number;
  name: string;
  email: string;
}

export interface Course {
  /** id dạng chuỗi dùng cho route/React key (= String(courseId)) */
  id: string;
  courseId: number;
  name: string;
  description: string;
  color: string;
  icon: string;
  updatedAt: string;
}

export type DocumentStatus = 'processing' | 'ready' | 'failed';

export interface SourceDocument {
  id: string;
  documentId: number;
  courseId: string;
  name: string;
  /** processing = đang tải lên hoặc đang chuẩn bị; ready = đã index, chọn được để hỏi; failed = không đọc được hoặc chuẩn bị lỗi */
  status: DocumentStatus;
  /** Mô tả trạng thái hiển thị dưới tên tệp */
  statusText: string;
  /** true khi tệp là dòng tạm đang gửi lên máy chủ */
  uploading?: boolean;
  /** Chi tiết lỗi từ máy chủ nếu bước chuẩn bị ở nền thất bại */
  errorDetail?: string;
}

export interface Citation {
  documentId: string;
  filename: string;
  excerpt: string;
}

export interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  citations: Citation[];
  failed?: boolean;
}

export interface Conversation {
  id: string;
  sessionId: number;
  courseId: string;
  title: string;
  messages: Message[];
  updatedAt: string;
}

export interface AppState {
  courses: Course[];
  documents: SourceDocument[];
  conversations: Conversation[];
}

export const emptyState: AppState = { courses: [], documents: [], conversations: [] };

// ---------------------------------------------------------------- Kiểm tra dữ liệu nhập

/** Khớp với giới hạn của backend (POST /api/courses/{id}/files) */
export const MAX_FILE_MB = 10;
export const MAX_FILES_PER_UPLOAD = 10;
export const ACCEPTED_FILE_TYPES = '.pdf,.docx,.txt,.md,.pptx,.xlsx,.png,.jpg,.jpeg';
export const ACCEPTED_FILE_LABEL = 'PDF, DOCX, PPTX, XLSX, TXT, MD, PNG, JPG';

export function validateCourse(name: string) {
  const trimmed = name.trim();
  if (trimmed.length < 2) return 'Tên môn học cần ít nhất 2 ký tự.';
  if (trimmed.length > 100) return 'Tên môn học tối đa 100 ký tự.';
  return '';
}

export function validateFile(file: { name: string; size: number }) {
  if (!/\.(pdf|docx|txt|md|pptx|xlsx|png|jpe?g)$/i.test(file.name)) return `Chỉ hỗ trợ tài liệu ${ACCEPTED_FILE_LABEL}.`;
  if (file.size <= 0) return 'Tệp rỗng. Vui lòng chọn một tài liệu khác.';
  if (file.size > MAX_FILE_MB * 1024 * 1024) return `Tệp vượt giới hạn ${MAX_FILE_MB} MB.`;
  return '';
}

// ---------------------------------------------------------------- Màu & biểu tượng khóa học

export const courseColors = ['sage', 'peach', 'lavender', 'sand', 'blue', 'rose'];
export const courseIcons = ['database', 'brain', 'network', 'code', 'globe', 'cpu', 'book'];

export function defaultCourseColor(courseId: number) {
  return courseColors[Math.abs(courseId) % courseColors.length];
}

export interface CourseAppearance {
  color?: string;
  icon?: string;
}

// Màu và biểu tượng chỉ là tùy chọn hiển thị (backend không lưu) nên giữ trên thiết bị, theo course id
function appearanceKey(email: string) {
  return `rag-course-appearance:${email}`;
}

export function readCourseAppearance(email: string): Record<string, CourseAppearance> {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(appearanceKey(email)) || '{}');
    return data && typeof data === 'object' ? (data as Record<string, CourseAppearance>) : {};
  } catch {
    return {};
  }
}

export function saveCourseAppearance(email: string, courseId: string, appearance: CourseAppearance) {
  try {
    const all = readCourseAppearance(email);
    all[courseId] = { ...all[courseId], ...appearance };
    localStorage.setItem(appearanceKey(email), JSON.stringify(all));
  } catch {
    /* Không lưu được thì dùng màu/biểu tượng mặc định. */
  }
}

/** Màu/biểu tượng hiển thị cho một khóa học, ưu tiên lựa chọn đã lưu, hợp lệ */
export function resolveAppearance(courseId: number, saved: CourseAppearance | undefined) {
  return {
    color: saved?.color && courseColors.includes(saved.color) ? saved.color : defaultCourseColor(courseId),
    icon: saved?.icon && courseIcons.includes(saved.icon) ? saved.icon : 'book',
  };
}

// ---------------------------------------------------------------- Tài khoản

/** Tên đăng nhập: 2–60 ký tự, không khoảng trắng, không có "@" (để không nhầm với email của người khác). */
export function validateUsername(name: string) {
  const value = name.trim();
  if (!value) return 'Vui lòng nhập tên đăng nhập.';
  if (value.length < 2) return 'Tên đăng nhập cần ít nhất 2 ký tự.';
  if (value.length > 60) return 'Tên đăng nhập tối đa 60 ký tự.';
  if (/\s/.test(value)) return 'Tên đăng nhập không được có khoảng trắng.';
  if (value.includes('@')) return 'Tên đăng nhập không được chứa ký tự @.';
  return '';
}

/**
 * Email và tên đăng nhập được lưu dạng chữ thường khi đăng ký, để "Minh"/"minh"
 * hay "Minh@gmail.com"/"minh@gmail.com" không tạo thành hai tài khoản khác nhau.
 */
export function normalizeAccountId(value: string) {
  return value.trim().toLowerCase();
}

/** Đổi thông báo lỗi tiếng Anh của backend sang lời dễ hiểu. */
export function friendlyAuthError(message: string) {
  if (/already registered/i.test(message)) {
    return 'Tên đăng nhập hoặc email này đã được dùng cho một tài khoản khác. Hãy chọn tên đăng nhập khác, hoặc đăng nhập nếu đó là tài khoản của bạn.';
  }
  if (/invalid username\/email or password/i.test(message)) return 'Sai tên đăng nhập/email hoặc mật khẩu.';
  if (/valid email/i.test(message)) return 'Địa chỉ email không hợp lệ.';
  return message;
}

/** Thông báo của bước "chuẩn bị tài liệu" (backend dùng thuật ngữ "index") -> lời dễ hiểu, không lộ chi tiết kỹ thuật. */
export function friendlyIndexMessage(message: string) {
  if (/429|RESOURCE_EXHAUSTED|quota/i.test(message)) {
    return 'Dịch vụ AI đang tạm hết hạn mức. Vui lòng đợi vài phút rồi bấm "Chuẩn bị tài liệu" lại.';
  }
  if (/524|quá thời gian chờ|timeout/i.test(message)) {
    return 'Tệp lớn nên máy chủ đang tiếp tục chuẩn bị ở nền. Vui lòng đợi thêm giây lát.';
  }
  if (/đang chuẩn bị tài liệu/i.test(message)) {
    return 'Đang chuẩn bị tài liệu để hỏi đáp, tệp lớn có thể mất ít phút...';
  }
  if (/index tài liệu khóa học thành công/i.test(message)) return 'Đã chuẩn bị xong tài liệu, bạn có thể đặt câu hỏi.';
  if (/^lỗi khi index/i.test(message)) return 'Máy chủ gặp lỗi khi chuẩn bị tài liệu. Vui lòng thử lại sau.';
  return message.replace(/\bindex\b/gi, 'chuẩn bị');
}

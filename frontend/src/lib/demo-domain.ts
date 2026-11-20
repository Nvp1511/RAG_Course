export interface DemoUser { name: string; email: string; id?: number; isApi?: boolean }
export interface Course { id: string; name: string; description: string; color: string; icon: string; updatedAt: string; courseId?: number }
export interface SourceDocument { id: string; courseId: string; name: string; size: number; status: 'processing' | 'ready' | 'failed'; fixture?: string; excerpt?: string; local?: boolean; readyAt?: number; documentId?: number }
export interface Citation { documentId: string; filename: string; page: number; excerpt: string }
export interface Message { id: string; role: 'user' | 'assistant'; content: string; citations: Citation[]; failed?: boolean }
export interface Conversation { id: string; courseId: string; title: string; messages: Message[]; updatedAt: string; sessionId?: number }
export interface DemoState { courses: Course[]; documents: SourceDocument[]; conversations: Conversation[] }

export const courseColors = ['sage', 'peach', 'lavender', 'sand', 'blue', 'rose'];
export const courseIcons = ['database', 'brain', 'network', 'code', 'globe', 'cpu', 'book'];
export const seedCourses: Course[] = [
  { id: 'database', name: 'Cơ sở dữ liệu', description: 'Từ mô hình quan hệ đến những câu truy vấn SQL đầu tiên.', color: 'sage', icon: 'database', updatedAt: '2026-10-29T08:00:00Z' },
  { id: 'machine-learning', name: 'Nhập môn trí tuệ nhân tạo', description: 'Khám phá cách máy học, suy luận và giải quyết vấn đề.', color: 'peach', icon: 'brain', updatedAt: '2026-10-28T08:00:00Z' },
  { id: 'networks', name: 'Mạng máy tính', description: 'Hiểu cách các thiết bị kết nối và trao đổi thông tin.', color: 'lavender', icon: 'network', updatedAt: '2026-10-27T08:00:00Z' },
  { id: 'algorithms', name: 'Cấu trúc dữ liệu & giải thuật', description: 'Tư duy có cấu trúc. Giải quyết bài toán hiệu quả hơn.', color: 'sand', icon: 'code', updatedAt: '2026-10-26T08:00:00Z' },
  { id: 'web', name: 'Lập trình web', description: 'Xây dựng những trải nghiệm tương tác trên trình duyệt.', color: 'blue', icon: 'globe', updatedAt: '2026-10-25T08:00:00Z' },
  { id: 'systems', name: 'Hệ điều hành', description: 'Bên trong một hệ thống: tiến trình, bộ nhớ và tài nguyên.', color: 'rose', icon: 'cpu', updatedAt: '2026-10-24T08:00:00Z' },
];

export const lessonText: Record<string, { title: string; excerpt: string; details: string[] }> = {
  database: { title: 'Mô hình dữ liệu quan hệ', excerpt: 'Cơ sở dữ liệu quan hệ tổ chức dữ liệu thành các bảng. Mỗi hàng là một bản ghi, mỗi cột biểu diễn một thuộc tính. Khóa chính xác định duy nhất một bản ghi; khóa ngoại liên kết các bảng với nhau.', details: ['Bảng Students dùng student_id làm khóa chính. Bảng Enrollments tham chiếu student_id qua khóa ngoại để ghi nhận sinh viên đăng ký môn học.', 'Chuẩn hóa giúp hạn chế dữ liệu lặp và bất nhất. Ví dụ, lưu thông tin môn học một lần trong Courses thay vì lặp tên môn ở mọi bản ghi đăng ký.', 'SQL dùng SELECT để đọc, INSERT để thêm, UPDATE để sửa và DELETE để xóa. Luôn xác định điều kiện WHERE cẩn thận khi cập nhật hoặc xóa dữ liệu.'] },
  'machine-learning': { title: 'Học có giám sát và đánh giá mô hình', excerpt: 'Học có giám sát sử dụng các ví dụ đã có nhãn để học ánh xạ từ đầu vào sang đầu ra. Dữ liệu cần được chia thành tập huấn luyện, tập xác thực và tập kiểm tra để đánh giá khả năng khái quát.', details: ['Phân loại dự đoán một nhóm rời rạc, ví dụ email là thư rác hay bình thường. Hồi quy dự đoán một giá trị liên tục, ví dụ giá nhà.', 'Overfitting xảy ra khi mô hình học quá sát dữ liệu huấn luyện nhưng hoạt động kém trên dữ liệu mới. Có thể giảm bằng regularization hoặc thêm dữ liệu.', 'Không sử dụng tập kiểm tra để điều chỉnh mô hình. Việc này làm rò rỉ thông tin và khiến kết quả đánh giá thiếu khách quan.'] },
  networks: { title: 'Các tầng giao tiếp mạng', excerpt: 'Mô hình TCP/IP chia quá trình giao tiếp thành các tầng ứng dụng, vận chuyển, Internet và liên kết. Mỗi tầng đảm nhiệm một nhóm chức năng và cung cấp dịch vụ cho tầng bên trên.', details: ['IP xử lý địa chỉ và định tuyến. TCP cung cấp luồng dữ liệu có thứ tự và cơ chế truyền lại khi phát hiện mất gói.', 'DNS phân giải tên miền thành địa chỉ IP. HTTP quy định cách client và server trao đổi yêu cầu và phản hồi ở tầng ứng dụng.', 'HTTPS bảo vệ giao tiếp HTTP bằng TLS. Chứng chỉ giúp client xác minh danh tính server và thiết lập kênh mã hóa.'] },
  algorithms: { title: 'Độ phức tạp và lựa chọn cấu trúc dữ liệu', excerpt: 'Độ phức tạp mô tả cách chi phí của thuật toán tăng theo kích thước đầu vào. Ký hiệu Big O thường dùng để mô tả tốc độ tăng của thời gian hoặc bộ nhớ trong trường hợp được xét.', details: ['Tìm kiếm tuyến tính duyệt từng phần tử nên thường có độ phức tạp O(n). Tìm kiếm nhị phân trên dữ liệu đã sắp xếp có độ phức tạp O(log n).', 'Stack xử lý theo nguyên tắc vào sau ra trước. Queue xử lý theo nguyên tắc vào trước ra trước.', 'Không chỉ chọn thuật toán theo Big O. Kích thước dữ liệu thực tế, bộ nhớ và độ rõ ràng của mã cũng ảnh hưởng quyết định.'] },
  web: { title: 'Nền tảng ứng dụng web', excerpt: 'HTML biểu diễn cấu trúc và ý nghĩa nội dung, CSS điều khiển cách trình bày, còn JavaScript bổ sung hành vi tương tác. Frontend trao đổi dữ liệu với backend qua những giao diện đã thống nhất.', details: ['Component chia giao diện thành các phần có trách nhiệm rõ ràng. State biểu diễn dữ liệu có thể thay đổi và ảnh hưởng đến kết quả hiển thị.', 'Các thao tác bất đồng bộ cần được biểu diễn qua trạng thái loading, success và error. Phản hồi cũ không được ghi đè dữ liệu của màn hình mới.', 'Khả năng truy cập bao gồm nhãn biểu mẫu, thứ tự focus hợp lý, tương phản dễ đọc và khả năng thao tác bằng bàn phím.'] },
  systems: { title: 'Tiến trình và quản lý bộ nhớ', excerpt: 'Hệ điều hành quản lý tài nguyên và cung cấp môi trường thực thi chương trình. Tiến trình có không gian địa chỉ và trạng thái thực thi riêng; bộ lập lịch phân phối thời gian CPU giữa các tiến trình.', details: ['Luồng trong cùng tiến trình có thể chia sẻ bộ nhớ. Việc chia sẻ dữ liệu cần cơ chế đồng bộ để tránh tranh chấp.', 'Bộ nhớ ảo cung cấp không gian địa chỉ riêng cho tiến trình. Các địa chỉ ảo được ánh xạ sang bộ nhớ vật lý thông qua cơ chế quản lý của hệ thống.', 'Deadlock có thể xảy ra khi các tác vụ giữ tài nguyên và chờ lẫn nhau. Thiết kế thứ tự cấp phát tài nguyên nhất quán là một hướng giảm rủi ro.'] },
};

export function createSeedState(): DemoState {
  return { courses: seedCourses.map(course => ({ ...course })), documents: seedCourses.flatMap((course, index) => [
    { id: `${course.id}-lesson`, courseId: course.id, name: `${lessonText[course.id].title}.pdf`, size: 430080 + index * 12000, status: 'ready' as const, fixture: course.id, excerpt: lessonText[course.id].excerpt },
    ...(index < 3 ? [{ id: `${course.id}-review`, courseId: course.id, name: 'Bài đọc & câu hỏi ôn tập.pdf', size: 192000, status: 'ready' as const, fixture: course.id, excerpt: lessonText[course.id].details[0] }] : []),
  ]), conversations: [] };
}

export function validateCourse(name: string) { return name.trim().length < 2 ? 'Tên môn học cần ít nhất 2 ký tự.' : name.trim().length > 100 ? 'Tên môn học tối đa 100 ký tự.' : ''; }
export function validateFile(file: { name: string; size: number }) {
  if (!/\.(pdf|docx)$/i.test(file.name)) return 'Chỉ hỗ trợ tài liệu PDF hoặc DOCX.';
  if (file.size <= 0) return 'Tệp rỗng. Vui lòng chọn một tài liệu khác.';
  return file.size > 20 * 1024 * 1024 ? 'Tệp vượt giới hạn demo 20 MB.' : '';
}
export function readySourceIds(documents: SourceDocument[], courseId: string) { return documents.filter(doc => doc.courseId === courseId && doc.status === 'ready').map(doc => doc.id); }
// ponytail: offline fixtures only; replace this function with the RAG API when its contract is available.
export function createDemoAnswer(question: string, documents: SourceDocument[]): Pick<Message, 'content' | 'citations'> {
  const source = documents.find(doc => doc.fixture && lessonText[doc.fixture]);
  if (!source || /thời tiết|ngoài tài liệu|giá vàng|bóng đá/i.test(question)) return { content: 'Chưa có đủ bằng chứng để trả lời câu hỏi này. Bản demo chỉ minh họa nội dung từ các tài liệu mẫu; tài liệu bạn tự thêm chưa được dịch vụ RAG phân tích. Bạn có thể thử câu hỏi “Giải thích khái niệm chính” với một nguồn mẫu.', citations: [] };
  const lesson = lessonText[source.fixture!];
  const citation = { documentId: source.id, filename: source.name, page: 1, excerpt: source.excerpt || lesson.excerpt };
  const footer = 'Bạn có thể mở trích dẫn bên dưới để đối chiếu với trang tài liệu. Đây là câu trả lời mẫu được chuẩn bị sẵn, không phải kết quả gọi AI.';
  if (/tóm tắt/i.test(question)) {
    return { content: `Tóm tắt trọng tâm về **${lesson.title}**:\n\n• Tổng quan: ${source.excerpt}\n${lesson.details.map(text => `• ${text}`).join('\n')}\n\n${footer}`, citations: [citation] };
  }
  if (/ví dụ/i.test(question)) {
    return { content: `Dưới đây là ví dụ minh họa và lưu ý thực hành cho **${lesson.title}**:\n\n• Ví dụ điển hình: ${lesson.details[0]}\n• Ứng dụng thực tế: ${lesson.details[1]}\n• Lưu ý quan trọng: ${lesson.details[2]}\n\n${footer}`, citations: [citation] };
  }
  return { content: `Dựa trên nguồn mẫu bạn đã chọn, đây là những điểm cần nắm:\n\n${source.excerpt}\n\n${lesson.details.map((text, i) => `${i + 1}. ${text}`).join('\n\n')}\n\n${footer}`, citations: [citation] };
}

export function readDemoState(key: string): DemoState {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(key) || 'null');
    if (!data || typeof data !== 'object') return createSeedState();
    const state = data as DemoState;
    if (!Array.isArray(state.courses) || !Array.isArray(state.documents) || !Array.isArray(state.conversations)) return createSeedState();
    if (!state.courses.every(c => typeof c.id === 'string' && typeof c.name === 'string' && typeof c.description === 'string' && typeof c.updatedAt === 'string' && Number.isFinite(Date.parse(c.updatedAt)) && courseIcons.includes(c.icon) && courseColors.includes(c.color))) return createSeedState();
    if (!state.documents.every(d => typeof d.id === 'string' && typeof d.courseId === 'string' && typeof d.name === 'string' && Number.isFinite(d.size) && d.size >= 0 && (d.excerpt === undefined || typeof d.excerpt === 'string') && ['ready', 'failed', 'processing'].includes(d.status) && (!d.fixture || Object.hasOwn(lessonText, d.fixture)))) return createSeedState();
    if (!state.conversations.every(c => typeof c.id === 'string' && typeof c.courseId === 'string' && typeof c.title === 'string' && typeof c.updatedAt === 'string' && Number.isFinite(Date.parse(c.updatedAt)) && Array.isArray(c.messages) && c.messages.every(m => typeof m.id === 'string' && ['user', 'assistant'].includes(m.role) && typeof m.content === 'string' && Array.isArray(m.citations) && m.citations.every(s => typeof s.documentId === 'string' && typeof s.filename === 'string' && typeof s.excerpt === 'string' && Number.isInteger(s.page) && s.page > 0)))) return createSeedState();
    return state;
  } catch { return createSeedState(); }
}

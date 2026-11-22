# Checklist triển khai frontend Windows — RAG Course

Phiên bản 5 · Trạng thái sau triển khai 29/10/2026 · Frontend demo không cần API · Luồng: Đăng nhập → Danh sách môn học → Chọn môn → Workspace kiểu NotebookLM.

**Ước tính gốc trước triển khai: 24 task · 46.5 giờ + khoảng 10 giờ dự phòng.** Đây là lịch tham khảo ban đầu, không phải thống kê thời gian thực hiện.

**Đã có app Windows x64 chạy độc lập.** Checklist dưới đã được đối chiếu với phạm vi demo; các yêu cầu API được thay bằng thao tác state và bộ hẹn giờ cục bộ. File thực tế và giới hạn kiểm tra nằm trong README.md và docs/acceptance-results.md. Login là mô phỏng; không lưu mật khẩu thật. File người dùng chọn giữ trong phiên. Chỉ tài liệu demo chuẩn bị trước có câu trả lời/trích dẫn mẫu đáng đối chiếu. Đường dẫn file là dự kiến, điều chỉnh theo cấu trúc thật; không tạo scaffold không cần thiết. Toàn bộ task được nghiệm thu bằng service mock có hành vi thành công/lỗi. Không có task nào yêu cầu API thật; các mô tả backend chỉ dành cho hợp đồng tích hợp sau.

## Checkpoint

- A — FE01–FE08: shell, PDF spike, wireframe, auth/guard.
- B — FE09–FE12: danh sách môn, CRUD và mở đúng workspace.
- C — FE13–FE15: nguồn, upload và trạng thái/chọn nguồn.
- D — FE16–FE20: chat, citation, lịch sử và điều hướng không lẫn dữ liệu.
- E — FE21–FE24: Windows UX, an toàn renderer, nghiệm thu và bàn giao.

## Đối chiếu phạm vi thực tế

- FE01: không có mã app sẵn trong thư mục được xác nhận; đã dựng React/TypeScript + Electron mới.
- FE04: thay wireframe tĩnh bằng giao diện chạy thật và ảnh trong outputs/frontend-preview.
- FE06: guard bằng phiên demo trong bộ nhớ; không tạo API client hoặc kiểm tra 401 khi chưa có API.
- FE08: đăng ký mẫu không tạo account server hoặc kiểm tra email trùng trên server.
- FE14: thêm tệp vào bộ nhớ, mô phỏng processing/ready/failed; không có sending/accepted từ server.
- FE18: một citation từ nguồn mẫu cho mỗi câu trả lời; PDF ba trang chuyển trang được. Chưa nghiệm thu ba citation từ hai file.
- FE20: draft/nguồn/chat tách theo môn; metadata lưu theo email. Search/sort được đặt lại khi về danh sách; không có token/hết phiên server.
- FE23: build, 4 bài kiểm tra logic, các luồng trình duyệt và bản .exe qua; xem báo cáo nghiệm thu để biết các kịch bản chưa kiểm tra.
- FE24: đã có bản .exe và README; chưa có bộ cài có chữ ký hoặc API thật.

## Công việc

### FE01 — Đọc repo và chạy khung Windows

- [x] Hoàn thành FE01 trong phạm vi frontend demo
- **Ước tính:** 1 giờ.
- **Phụ thuộc:** Không.
- **Đầu ra / nghiệm thu:** Xác định frontend/shell hiện có, branch và lệnh dev/build; không chuyển framework khi chưa cần.
- **Kiểm tra:** Chạy được cửa sổ app; ghi lại cấu hình cần từ nhóm.
- **File dự kiến:** README.md; cấu hình frontend/shell hiện có.

### FE02 — Định nghĩa types và bộ dữ liệu mock

- [x] Hoàn thành FE02 trong phạm vi frontend demo
- **Ước tính:** 2 giờ.
- **Phụ thuộc:** Không.
- **Đầu ra / nghiệm thu:** Mẫu auth, course, document/status, chat/citation, history và lỗi được mô tả nhất quán; chờ đối chiếu backend ở giai đoạn sau.
- **Kiểm tra:** Có hai môn, môn rỗng, nguồn ready/failed/processing và chat thiếu bằng chứng trong fixture.
- **File dự kiến:** src/lib/types.ts; src/mocks/fixtures.ts; docs/api-contract.md.

### FE03 — Thử viewer PDF cục bộ và nhảy trang

- [x] Hoàn thành FE03 trong phạm vi frontend demo
- **Ước tính:** 2.5 giờ.
- **Phụ thuộc:** FE01, FE02.
- **Đầu ra / nghiệm thu:** Mở PDF fixture và trang chỉ định trên Windows; không phụ thuộc endpoint nội dung.
- **Kiểm tra:** PDF ba trang mở đúng trang 2; lỗi quyền/file không tồn tại có thể mô phỏng.
- **File dự kiến:** src/features/documents/DocumentViewer.tsx; src/features/documents/content.ts.

### FE04 — Wireframe luồng login → courses → workspace

- [x] Hoàn thành FE04 trong phạm vi frontend demo
- **Ước tính:** 2 giờ.
- **Phụ thuộc:** FE02.
- **Đầu ra / nghiệm thu:** Có S01–S06 và trạng thái rỗng/lỗi; cột nguồn/chat/citation rõ.
- **Kiểm tra:** Đi hết kịch bản demo trên wireframe và kiểm tra hành động quay lại.
- **File dự kiến:** docs/wireframes.md.

### FE05 — Theme, component cơ bản và app navigation

- [x] Hoàn thành FE05 trong phạm vi frontend demo
- **Ước tính:** 2 giờ.
- **Phụ thuộc:** FE01, FE04.
- **Đầu ra / nghiệm thu:** Có Button/Input/Dialog/ScreenState tối thiểu và route ba màn chính.
- **Kiểm tra:** Tab/focus/dialog hoạt động; cửa sổ mặc định Windows giữ được resize.
- **File dự kiến:** src/styles/tokens.css; src/app/router.tsx; các component cần dùng.

### FE06 — API client và auth guard

- [x] Hoàn thành FE06 trong phạm vi frontend demo
- **Ước tính:** 1.5 giờ.
- **Phụ thuộc:** FE02, FE05.
- **Đầu ra / nghiệm thu:** Chung base URL/token/error; guard chờ kiểm tra phiên rồi mới mở dữ liệu.
- **Kiểm tra:** 401/timeout trả trạng thái phù hợp; không tự retry POST.
- **File dự kiến:** src/lib/api.ts; src/app/AuthGuard.tsx.

### FE07 — Màn đăng nhập và quản lý phiên

- [x] Hoàn thành FE07 trong phạm vi frontend demo
- **Ước tính:** 2 giờ.
- **Phụ thuộc:** FE06.
- **Đầu ra / nghiệm thu:** Form login, lỗi, pending, hiện/ẩn mật khẩu; thành công mở danh sách môn.
- **Kiểm tra:** Login sai/đúng; double click; IME; token không xuất hiện trong log.
- **File dự kiến:** src/features/auth/LoginScreen.tsx; src/features/auth/session.ts.

### FE08 — Màn đăng ký và logout

- [x] Hoàn thành FE08 trong phạm vi frontend demo
- **Ước tính:** 1.5 giờ.
- **Phụ thuộc:** FE07.
- **Đầu ra / nghiệm thu:** Đăng ký theo trường API, lỗi email trùng; logout xóa trạng thái riêng tư.
- **Kiểm tra:** Đăng ký→login; logout→tài khoản khác không còn dữ liệu cũ.
- **File dự kiến:** src/features/auth/RegisterScreen.tsx; src/features/auth/UserMenu.tsx; session.ts.

### FE09 — Danh sách môn và thẻ môn học bằng mock

- [x] Hoàn thành FE09 trong phạm vi frontend demo
- **Ước tính:** 2 giờ.
- **Phụ thuộc:** FE07, FE02.
- **Đầu ra / nghiệm thu:** Tên/mô tả/cập nhật; count chỉ khi có dữ liệu; loading/empty/error khác nhau.
- **Kiểm tra:** Danh sách mock; tệp tên dài/card title dài không vỡ; một card mở đúng ID.
- **File dự kiến:** src/features/courses/CoursesScreen.tsx; src/features/courses/CourseCard.tsx.

### FE10 — Tìm kiếm và sắp xếp môn

- [x] Hoàn thành FE10 trong phạm vi frontend demo
- **Ước tính:** 1 giờ.
- **Phụ thuộc:** FE09.
- **Đầu ra / nghiệm thu:** Search không giả vờ toàn bộ nếu chỉ tải một trang; clear filter và no-results rõ.
- **Kiểm tra:** Tìm tiếng Việt, kết quả rỗng, đổi sort theo khả năng API.
- **File dự kiến:** src/features/courses/CourseToolbar.tsx; src/features/courses/api.ts.

### FE11 — Dialog tạo/sửa/xóa môn

- [x] Hoàn thành FE11 trong phạm vi frontend demo
- **Ước tính:** 2 giờ.
- **Phụ thuộc:** FE09.
- **Đầu ra / nghiệm thu:** Form giữ giá trị khi lỗi; menu không kích hoạt card; xóa nêu đúng tên/tác động.
- **Kiểm tra:** Hủy không thay đổi; tạo thành công về danh sách; API lỗi không làm mất môn.
- **File dự kiến:** src/features/courses/CourseForm.tsx; src/features/courses/CourseActions.tsx; api.ts.

### FE12 — Workspace ba cột theo course_id

- [x] Hoàn thành FE12 trong phạm vi frontend demo
- **Ước tính:** 2 giờ.
- **Phụ thuộc:** FE05, FE09.
- **Đầu ra / nghiệm thu:** Header tên môn/back; panels nguồn/chat/viewer; course invalid có màn phục hồi.
- **Kiểm tra:** Resize; từ môn A về danh sách chọn B đúng dữ liệu; panel đóng/mở giữ ngữ cảnh.
- **File dự kiến:** src/features/courses/CourseWorkspace.tsx; src/styles/workspace.css.

### FE13 — Danh sách nguồn và chọn file

- [x] Hoàn thành FE13 trong phạm vi frontend demo
- **Ước tính:** 2 giờ.
- **Phụ thuộc:** FE12, FE02.
- **Đầu ra / nghiệm thu:** Nguồn có trạng thái, checkbox và menu; picker kiểm tra giới hạn theo API.
- **Kiểm tra:** Tệp dài tên, hủy picker, sai loại, quá lớn; nguồn chưa ready không chọn được.
- **File dự kiến:** src/features/documents/SourceList.tsx; src/features/documents/UploadDialog.tsx.

### FE14 — Chọn file và mô phỏng upload/xử lý

- [x] Hoàn thành FE14 trong phạm vi frontend demo
- **Ước tính:** 2 giờ.
- **Phụ thuộc:** FE13, FE06.
- **Đầu ra / nghiệm thu:** Chọn được file; service mock mô phỏng sending/accepted/processing/ready/failed; timer dừng khi rời course; ghi rõ chưa upload thật.
- **Kiểm tra:** queued→processing→ready/failed; mất mạng; response muộn của môn cũ bị bỏ qua.
- **File dự kiến:** src/features/documents/api.ts; src/features/documents/useDocuments.ts.

### FE15 — Chọn nguồn và thao tác xóa/retry

- [x] Hoàn thành FE15 trong phạm vi frontend demo
- **Ước tính:** 1.5 giờ.
- **Phụ thuộc:** FE14.
- **Đầu ra / nghiệm thu:** Bộ đếm khớp; chọn tất cả chỉ nguồn ready; xóa có xác nhận; retry theo API.
- **Kiểm tra:** Bỏ hết khóa gửi; nguồn mới không tự đổi request đang chạy; xóa lỗi có phục hồi.
- **File dự kiến:** src/features/documents/SourceActions.tsx; src/features/documents/useSourceSelection.ts.

### FE16 — Chat và composer bằng dữ liệu mẫu

- [x] Hoàn thành FE16 trong phạm vi frontend demo
- **Ước tính:** 2 giờ.
- **Phụ thuộc:** FE12, FE15.
- **Đầu ra / nghiệm thu:** Empty/no-source/pending/answer/error; draft theo course; cuộn không giật.
- **Kiểm tra:** Enter/Shift+Enter/IME; đổi panel giữ draft; câu hỏi gợi ý gửi qua cùng luồng.
- **File dự kiến:** src/features/chat/ChatPanel.tsx; src/features/chat/MessageList.tsx; src/features/chat/Composer.tsx.

### FE17 — Chat mock và quản lý phiên demo

- [x] Hoàn thành FE17 trong phạm vi frontend demo
- **Ước tính:** 2.5 giờ.
- **Phụ thuộc:** FE16, FE02.
- **Đầu ra / nghiệm thu:** Đúng conversation và tập nguồn demo tại lúc gửi; chống double submit; câu trả lời/citation mẫu có dữ liệu khớp, không giả phân tích file mới chọn.
- **Kiểm tra:** Hỏi có/không đủ bằng chứng; timeout đối soát theo khả năng API; không tự gọi LLM.
- **File dự kiến:** src/features/chat/api.ts; src/features/chat/useConversation.ts; src/features/chat/useSendMessage.ts.

### FE18 — Citation và panel xem nguồn

- [x] Hoàn thành FE18 trong phạm vi frontend demo
- **Ước tính:** 2.5 giờ.
- **Phụ thuộc:** FE17, FE03.
- **Đầu ra / nghiệm thu:** Citation có cấu trúc, excerpt và đúng locator; file bị xóa/hết quyền có trạng thái.
- **Kiểm tra:** Ba citation từ hai tệp; đóng panel còn chat; DOCX không bịa trang.
- **File dự kiến:** src/features/chat/Citation.tsx; src/features/documents/SourcePanel.tsx; DocumentViewer.tsx.

### FE19 — Drawer lịch sử và chat mới

- [x] Hoàn thành FE19 trong phạm vi frontend demo
- **Ước tính:** 2 giờ.
- **Phụ thuộc:** FE17.
- **Đầu ra / nghiệm thu:** Danh sách theo course, tải đúng message/citation; empty/error; chính sách chuyển phiên lúc gửi rõ.
- **Kiểm tra:** Mở hai phiên; tải cũ không trùng; tạo chat mới không đổi course.
- **File dự kiến:** src/features/chat/HistoryDrawer.tsx; src/features/chat/useHistory.ts.

### FE20 — Điều hướng và phục hồi xuyên màn

- [x] Hoàn thành FE20 trong phạm vi frontend demo
- **Ước tính:** 2 giờ.
- **Phụ thuộc:** FE08, FE18, FE19.
- **Đầu ra / nghiệm thu:** Đổi course/logout chặn response cũ; back giữ filter hợp lý; draft/cache không lẫn tài khoản.
- **Kiểm tra:** Request A trả muộn sau khi mở B; logout lúc polling; hết phiên; timeout upload/chat.
- **File dự kiến:** src/app/providers.tsx; hooks/session/cache hiện có; các service liên quan.

### FE21 — Bàn phím, DPI và thu gọn panels

- [ ] FE21 — Đã có bàn phím/focus/thu gọn và kiểm tra resize; chưa nghiệm thu đầy đủ mọi DPI và trình đọc màn hình
- **Ước tính:** 2 giờ.
- **Phụ thuộc:** FE20, FE10, FE11.
- **Đầu ra / nghiệm thu:** Focus rõ, Escape trả focus; 100/125/150% và cửa sổ nhỏ không che composer.
- **Kiểm tra:** Toàn luồng bằng bàn phím; resize/maximize; tên tiếng Việt dài.
- **File dự kiến:** src/styles/workspace.css; component dialog/menu/composer hiện có.

### FE22 — Kiểm tra renderer và nội dung không tin cậy

- [x] Hoàn thành FE22 trong phạm vi frontend demo
- **Ước tính:** 2 giờ.
- **Phụ thuộc:** FE21.
- **Đầu ra / nghiệm thu:** Text/markdown không chạy script; link không mở native tùy ý; không chứa secrets.
- **Kiểm tra:** Fixture answer có HTML/script/link lạ không được thực thi; auth/file cache được dọn theo thiết kế.
- **File dự kiến:** renderer config; chat renderer; PDF cleanup và session hiện có.

### FE23 — Test hành vi và nghiệm thu frontend demo

- [x] Hoàn thành FE23 trong phạm vi frontend demo
- **Ước tính:** 3 giờ.
- **Phụ thuộc:** FE22.
- **Đầu ra / nghiệm thu:** Các luồng chính chạy không cần server; typecheck/lint/test theo repo qua; ghi rõ mock.
- **Kiểm tra:** Login→courses→upload→chat→citation→history→course khác; thử lỗi và logout trên app Windows.
- **File dự kiến:** tests theo repo; docs/acceptance-results.md.

### FE24 — Bàn giao frontend và demo Windows

- [x] Hoàn thành FE24 trong phạm vi frontend demo
- **Ước tính:** 1.5 giờ.
- **Phụ thuộc:** FE23.
- **Đầu ra / nghiệm thu:** README, mock/API config, build theo shell có sẵn hoặc phối hợp nhóm, hạn chế/blocker rõ.
- **Kiểm tra:** Người khác chạy hướng dẫn và demo 5–7 phút; không trình bày mock như RAG thật.
- **File dự kiến:** README.md; .env.example; docs/demo.md; docs/known-issues.md.

## Công việc nối API để sau — không phải blocker của frontend

- [ ] Auth và cấu trúc lỗi.
- [ ] CRUD course, document_count/search/pagination nếu dùng.
- [ ] Upload/status/delete, retry nếu có.
- [ ] Nội dung PDF có auth và locator citation.
- [ ] Chat/history, source selection, thiếu bằng chứng và chống gửi trùng.

Danh sách trên là nhu cầu nhận API cho giai đoạn tích hợp sau, không thuộc điều kiện hoàn thành frontend demo và không giao bạn viết backend.

## P1 ngoài lịch MVP

- [ ] Ghi chú nếu có API.
- [ ] Dark mode, resize panel kéo thả.
- [ ] Đổi tên/xóa hội thoại nếu được yêu cầu.
- [ ] Streaming và dừng sinh khi API hỗ trợ.

Audio, quiz, flashcard, mind map và chia sẻ chỉ lập kế hoạch riêng khi có yêu cầu/chức năng backend.

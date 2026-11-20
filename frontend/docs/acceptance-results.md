# Kết quả kiểm tra frontend RAG Course

Ngày kiểm tra: 29–30/10 và 13/11/2026. Phạm vi: frontend demo trên Windows x64; chưa tích hợp API/RAG.

## Sửa lỗi sau rà soát — 13/11/2026

- Xóa môn học giải phóng tệp và bộ nhớ workspace của môn đó; tệp và bản nháp của môn khác vẫn giữ nguyên.
- Chuyển lịch sử chat mở tại tin nhắn cuối, kể cả khi hai cuộc có cùng số tin nhắn. Tin nhắn mới trong cuộc đang đọc vẫn giữ vị trí cuộn; gửi câu đầu tiên vẫn giữ focus ô nhập.
- Hai bài kiểm tra mới tái hiện lỗi trước khi sửa và đều qua sau sửa. Toàn bộ 4 bài logic, 17 bài giao diện, TypeScript và bản build đều qua.
- Bản Windows đã cập nhật được thử ngoại tuyến bằng dữ liệu tạm riêng: lịch sử/chat mới, bản nháp, kéo/thu gọn cột, tìm nguồn, PDF và cửa sổ hẹp đều qua; không ghi nhận lỗi renderer/console. Nội dung đóng gói khớp bản build từ mã nguồn đã kiểm tra.
- README được cập nhật theo bản 1.1.6 và bố cục lịch sử/chat/nguồn hiện tại.

## Kiểm tra bố cục workspace — 13/11/2026

- Áp dụng ảnh được chọn: lịch sử chat thật của môn ở trái, trò chuyện ở giữa, nguồn/PDF ở phải. Chat mới nằm trong cột lịch sử; các cuộc chat được nhóm theo ngày và đánh dấu cuộc đang mở. Giữ màu, phông, nội dung chat, hiệu ứng chuyển môn 1,25 giây và các thao tác tài liệu hiện có.
- Hai cột tiếp tục kéo chỉnh bằng chuột/bàn phím và thu gọn/mở lại. Cửa sổ hẹp mở mỗi lần một cột phủ. Đóng PDF trở về danh sách nguồn, giữ tìm kiếm nguồn và bản nháp.
- 4 bài logic, 15 bài giao diện, TypeScript và Vite qua. Bản Windows đã cập nhật được thử ngoại tuyến bằng hồ sơ riêng: vị trí cột, lịch sử/chat mới, khóa chuyển chat khi đang trả lời, kéo cột bằng bàn phím, bản nháp, tìm tài liệu, PDF và cửa sổ 800px qua; không ghi nhận lỗi renderer/console trong các luồng thử.
- Bản cũ được lưu tại `outputs/backups/workspace-before-history-left-2026-11-13`. Chỉ cập nhật bố cục workspace và bản chạy tương ứng; giữ các giới hạn frontend demo/API/RAG đã ghi bên dưới.

Bản 1.0.1 bổ sung thu gọn/mở lại cột bên phải, mở citation tự hiện PDF, và trả focus về nút mở lại khi đóng.

Bản 1.0.2 sửa trải nghiệm trong phạm vi frontend hiện có: giữ bộ lọc và kiểu xem môn học trong phiên, đóng menu tài khoản/môn học bằng bấm ra ngoài hoặc Escape, thử lại chat bị dừng, thông báo đầy đủ khi chọn tài liệu và báo lỗi sao chép. Không đổi cấu trúc dữ liệu lưu, phụ thuộc, API hoặc giao diện chính.

## Kiểm tra bản 1.1.6 — 30/10/2026

Phạm vi: chỉ thêm hiệu ứng “Nối liền tên môn” 1,25 giây giữa danh sách môn học và workspace theo bản mô phỏng đã được chọn.

- Dùng View Transition API của nền tảng và `flushSync` để nối biểu tượng/tên môn ở hai màn hình; quay lại giữ vị trí cuộn. Hủy chuyển cảnh cũ khi đổi hướng nhanh. Chế độ giảm chuyển động hoặc nền tảng không hỗ trợ chuyển trang trực tiếp.
- 4 bài logic và 14 bài giao diện qua, gồm kiểm tra mới về hiệu ứng 1,25 giây, biểu tượng/tên môn, chiều quay lại, vị trí cuộn, bản nháp, giảm chuyển động và đường dự phòng khi API chuyển cảnh không có. Các kiểm tra thao tác chờ chuyển cảnh kết thúc trước khi kéo chuột.
- TypeScript, Vite và đóng gói Windows x64 thành công. Bản Windows thử ngoại tuyến bằng hồ sơ riêng: hiệu ứng, bản nháp, kéo cột bằng bàn phím, quay lại/tiến tới liên tiếp và giảm chuyển động qua; không có lỗi renderer/console. Đối chiếu trực tiếp với gói 1.1.5: kích thước, vị trí, phông và màu của các vùng chính ở danh sách/workspace giữ nguyên.
- Không thêm phụ thuộc hoặc thay dữ liệu, nội dung, quyền Electron, đăng nhập, chat, tài liệu hay bố cục. Chỉ bốn tệp nguồn được sửa cho chuyển cảnh, kèm bài kiểm tra và thông tin đóng gói bản mới.

## Kiểm tra bản 1.1.5 — 30/10/2026

Phạm vi: khôi phục phong cách workspace theo ảnh người dùng chọn, thay cho hướng tối giản ở 1.1.4. Tận dụng markup/CSS của giao diện gốc trong dự án, giữ logic và các sửa lỗi hiện có.

- Nền trắng ngà, xanh trầm, Segoe UI cho nội dung và Cambria cho tiêu đề. Hiện lại điều hướng ứng dụng, tên tài khoản, phần chào môn học, ba gợi ý trong phần chào và cột Khám phá nguồn có minh họa. Ô nhập và cột nguồn theo mẫu; vẫn có tìm nguồn, kéo chỉnh độc lập và thu gọn/mở lại hai cột.
- Giữ validation tải tệp, báo lỗi, trạng thái xử lý, bản nháp, lịch sử, chat bị dừng/thử lại, clipboard và xem PDF. Tệp tự thêm vẫn ghi chưa phân tích ở hàng nguồn; khi chỉ chọn tệp tự thêm, phần chào và Khám phá nguồn cũng nêu giới hạn này. Câu hỏi gợi ý vẫn gắn với nguồn đang chọn, không xuất hiện khi chưa chọn nguồn.
- `pnpm test`: 4 bài logic qua. `tests/frontend-smoke.cjs`: 13 bài qua. Các kiểm tra hình thức được cập nhật theo yêu cầu mới: điều hướng ứng dụng hiện lại, tiêu đề có chân, gợi ý nằm trong phần chào, cột Khám phá nguồn và mật độ nguồn theo ảnh; giữ các kiểm tra thao tác và dữ liệu. Sau điều chỉnh chữ phụ và giữ style PDF, hai bài liên quan môn trống/nguồn/PDF được chạy lại và qua.
- TypeScript, Vite và đóng gói Windows x64 1.1.5 thành công. Đã đối chiếu ảnh ở 1440×1000 với mẫu được chọn, xem ảnh hội thoại/môn trống/320px. Các bài bố cục 320/768/1024/1440/1920px qua; màn môn trống vừa vùng đọc ở 1366×600 sau khi rút gọn nội dung lặp ở cửa sổ thấp. Chín mẫu tương phản chữ/nút đạt 4.77–11.92:1.
- Windows thử bằng hồ sơ riêng, ngoại tuyến: điều hướng, phông native, nút thêm tài liệu, hướng dẫn, kéo chuột/bàn phím hai cột, giữ độ rộng/bản nháp, nhập nhiều dòng, tìm nguồn, PDF và mở lại Khám phá nguồn hoạt động. Kéo thả/xử lý, chờ trả lời và giảm chuyển động qua; zoom nội dung 100/125/150% không tràn ngang, ô nhập còn trong cửa sổ sau khi bố cục cập nhật. Không thấy lỗi renderer/console trong các luồng thử; renderer không có Node.
- Giữ style phần xem PDF của bản trước để tránh hồi quy khi khôi phục giao diện. Không đổi đăng nhập, trang môn học, cấu trúc dữ liệu, phụ thuộc hoặc quyền Electron; không đặt lại dữ liệu người dùng.
- Ảnh: `outputs/frontend-preview/31-classic-empty.png` đến `35-classic-windows.png`.

Các giới hạn API/AI, tệp cục bộ chưa phân tích, PDF lớn/mã hóa, trình đọc màn hình đầy đủ, DPI hệ điều hành và macOS giữ nguyên.

## Kiểm tra bản 1.1.4 — 30/10/2026

Phạm vi: sửa cấu trúc thị giác workspace theo phản hồi giao diện quá rập khuôn; giữ luồng, dữ liệu demo, phông, hiệu ứng nhẹ, API và quyền Electron.

- Nút thêm tài liệu nằm cạnh tiêu đề Nguồn; tìm kiếm và chọn tất cả gọn hơn, tên tệp xuống tối đa hai dòng, lời nhắc kéo thả nằm sau danh sách. Các thao tác chọn, tải, xóa, thử lại và xem tài liệu giữ nguyên.
- Tên môn chỉ xuất hiện ở thanh trên; tiêu đề phần đọc là chủ đề nguồn đang chọn. Bỏ biểu tượng sách trang trí, tiêu đề chủ đề lặp và các nhãn mẫu dạng badge trong phần giới thiệu/tổng quan; nguồn gốc dữ liệu mẫu vẫn được nêu bằng chữ.
- Cột nguồn có nền nhẹ; vùng đọc trắng, cột tổng quan phẳng có đường phân cách. Giảm bo góc; độ rộng ban đầu nguồn/tổng quan là 288/280px, vẫn kéo độc lập và tự giới hạn theo cửa sổ.
- Gợi ý dạng chữ ngắn, giữ câu hỏi đầy đủ theo nguồn trong lời nhắc khi di chuột và bản nháp sau khi bấm. Ô nhập gọn theo chiều ngang, vẫn tự tăng chiều cao; hướng dẫn xuống dòng chuyển xuống bên dưới.
- `pnpm test`: 4 bài logic qua. 13 bài giao diện hiện có qua; cập nhật kiểm tra theo bố cục được yêu cầu, bao gồm tên môn xuất hiện một lần, tiêu đề theo nguồn, bỏ biểu tượng trang trí, vị trí nút thêm tài liệu và giữ câu hỏi theo chủ đề. Sau chỉnh tên truy cập của nút gợi ý, kiểm tra liên quan được chạy lại và qua.
- TypeScript/Vite/đóng gói Windows x64 1.1.4 thành công. Đã xem ảnh nguồn mẫu, hội thoại, môn trống, cửa sổ 320px và bản Windows. Các kiểm tra bố cục 320/768/1024/1440/1920px và cửa sổ thấp 1366×600 qua; năm mẫu tương phản đạt 5.05–14.61:1.
- Bản Windows thử với hồ sơ riêng: nút thêm tài liệu mới mở được hộp chọn; phông ngoại tuyến, kéo thả/xử lý, chờ trả lời/giảm chuyển động, kéo cột bằng chuột/bàn phím, giữ độ rộng/bản nháp, nhập nhiều dòng, tìm nguồn, PDF/tổng quan và môn trống qua. Zoom nội dung 100/125/150% không tràn ngang, ô nhập còn trong cửa sổ sau khi bố cục cập nhật. Không thấy lỗi renderer/console trong các luồng thử; renderer không có Node.
- Ảnh: `outputs/frontend-preview/26-layout-empty.png` đến `30-layout-windows.png`. Không đặt lại dữ liệu người dùng.

Các giới hạn API/AI, tệp cục bộ chưa phân tích, PDF lớn/mã hóa, trình đọc màn hình đầy đủ, DPI hệ điều hành và macOS giữ nguyên.

## Kiểm tra bản 1.1.3 — 30/10/2026

Phạm vi: áp dụng có chọn lọc ý tưởng tương tác từ video tham khảo; giữ nguyên bố cục NotebookLM hiện có, đăng nhập, danh sách môn học, xử lý dữ liệu demo và quyền Electron. Không thêm thư viện.

- Workspace dùng Be Vietnam Pro (400/500/600/700), kèm tệp phông và giấy phép OFL. Đăng nhập/danh sách môn giữ phông hiện có. Bốn độ đậm tải thành công qua `app://local` khi bản Windows được thử ở chế độ ngoại tuyến.
- Nguồn được chọn có vạch xanh nhẹ; nút có phản hồi khi nhấn. Vùng kéo thả đổi nền và lời nhắc khi nhận tệp, trở về bình thường khi rời hoặc thả. Trạng thái xử lý dùng vệt sáng không biểu thị phần trăm; hàng xử lý có `aria-busy` và vẫn khóa chọn.
- Chờ trả lời có ba chấm nhấp sáng nhẹ; câu trả lời hiện dần 180ms. Các hiệu ứng mới tắt theo `prefers-reduced-motion`. Không thêm hiệu ứng nền hoặc thay đổi nội dung câu trả lời.
- Chỉnh giới hạn co hàng nguồn để nút tùy chọn không bị cắt khi đổi phông hoặc thu cột về độ rộng nhỏ nhất.
- `pnpm test`: 4 bài logic qua. `tests/frontend-smoke.cjs`: 13 bài qua, giữ 12 bài trước; bài mới kiểm tra tải phông thực, phạm vi phông, nút nguồn ở cột hẹp, kéo thả/rời/thả, xử lý → sẵn sàng, giữ bản nháp và giảm chuyển động khi trả lời. Bài mới thất bại trên bản 1.1.2 trước khi triển khai.
- TypeScript, Vite và đóng gói Windows x64 1.1.3 thành công. Đã xem ảnh môn trống, nguồn mẫu, hội thoại, cửa sổ 320px và bản Windows; môn trống vẫn vừa vùng đọc ở 1366×600. Các bài kiểm tra bố cục 320/768/1024/1440/1920px qua; năm mẫu tương phản chữ/nút đạt 5.15–14.36:1.
- Bản Windows thử với hồ sơ riêng: tải phông ngoại tuyến, kéo thả/xử lý, chờ trả lời và giảm chuyển động; kéo hai cột bằng chuột/bàn phím, giữ độ rộng/bản nháp, ô nhập tự tăng chiều cao, tìm nguồn, PDF/tổng quan và môn trống qua. Zoom nội dung 100/125/150% không tràn ngang, ô nhập vẫn trong cửa sổ sau khi bố cục cập nhật. Không thấy lỗi renderer/console trong các luồng thử; trang không có `window.require` hoặc `window.process`.
- Ảnh: `outputs/frontend-preview/21-polish-empty.png` đến `25-polish-windows.png`. Không dùng hoặc đặt lại dữ liệu người dùng.

Các giới hạn API/AI, tệp cục bộ chưa phân tích, PDF lớn/mã hóa, trình đọc màn hình đầy đủ, DPI hệ điều hành và macOS vẫn giữ nguyên.

## Kiểm tra bản 1.1.2 — 30/10/2026

Phạm vi: trình bày workspace dựa trên ảnh NotebookLM người dùng cung cấp; giữ nguyên luồng và dữ liệu frontend hiện có.

- Phần giữa bỏ khung và màn chào chatbot; tên môn căn trên, giới thiệu dùng đoạn trích và một ý từ nguồn mẫu đang chọn. Cột phải giữ các ý còn lại, tránh lặp đoạn văn. Tệp tự thêm vẫn báo chưa phân tích, không tạo tổng quan giả.
- Câu hỏi gợi ý chuyển xuống gần ô nhập; ẩn khi chưa chọn nguồn hoặc đã bắt đầu chat. Tạo chat mới hiện lại gợi ý phù hợp.
- Hai cột trắng trên nền trung tính, trạng thái chọn/focus xanh lam; phản hồi hover không dịch chuyển bố cục. Hiệu ứng hiện nội dung 180ms tắt theo `prefers-reduced-motion`.
- `pnpm test`: 4 bài logic qua. `pnpm package`: TypeScript, Vite và bản Windows x64 1.1.2 thành công.
- `tests/frontend-smoke.cjs`: 12 bài qua, giữ 11 bài cũ và thêm bài kiểm tra trang đọc theo nguồn, vị trí gợi ý, ẩn/hiện theo chat và giảm chuyển động. Bài mới thất bại trên 1.1.1; cố ý cho gợi ý hiện lúc không chọn nguồn cũng bị bài này phát hiện. Kiểm tra tệp tự thêm bao phủ cả trang giữa và cột phải.
- Đã xem ảnh môn trống, nguồn mẫu, hội thoại và 320px; so sánh môn trống với trạng thái trống trong ảnh người dùng. Môn trống vừa vùng hiển thị ở 1366×600/720. Bố cục, ô nhập và thanh kéo vẫn qua các bài kiểm tra 320/768/1024/1440/1920px; màu chữ/nút được đo mẫu đạt 5.15–14.36:1, không coi là chứng nhận toàn bộ khả năng truy cập.
- Bản Windows chạy từ `E:\dưan` bằng hồ sơ thử riêng: nội dung mẫu, gợi ý cạnh ô nhập, kéo hai cột bằng chuột/bàn phím, giữ bản nháp/độ rộng, ô nhập nhiều dòng, tìm nguồn, PDF và zoom nội dung 100/125/150% qua. Không có lỗi renderer/console ở các luồng này; renderer không có Node.
- Ảnh trong `outputs/frontend-preview/`: `16-notebook-empty.png`, `17-notebook-ready.png`, `18-notebook-chat.png`, `19-notebook-320.png`, `20-notebook-windows.png`.

Không đổi đăng nhập, danh sách môn học, phụ thuộc, logic/domain, cấu trúc lưu dữ liệu, resizer hoặc Electron. Các giới hạn API/AI, PDF lớn/mã hóa, trình đọc màn hình đầy đủ, DPI hệ điều hành và macOS giữ nguyên. Kiểm thử không dùng hoặc đặt lại dữ liệu cá nhân.

## Kiểm tra bản 1.1.1 — 30/10/2026

Phạm vi: tinh chỉnh giao diện workspace hiện có; giữ nguyên đăng nhập, danh sách môn, logic demo, dữ liệu lưu, Electron và phụ thuộc.

- Môn chưa có tài liệu: hành động chính là thêm PDF/DOCX ở giữa; ẩn tìm kiếm, chọn tất cả và câu hỏi gợi ý chưa dùng được. Có tài liệu nhưng chưa chọn nguồn thì hướng dẫn chọn; không xóa bản nháp.
- Màu nền trung tính, màu xanh đậm cho hành động chính; thanh công cụ và nội dung chào gọn hơn, giảm thông tin lặp. Tên môn là tiêu đề trang ở thanh trên. Tổng quan vẫn ghi rõ nội dung mẫu và chưa phân tích tệp tự thêm.
- Ô nhập dùng CSS `field-sizing: content` của Chromium đi kèm Electron để tự giãn theo nhiều dòng; không thêm phụ thuộc hoặc phép đo JavaScript.
- `pnpm test`: 4 bài logic qua. `pnpm package`: TypeScript, Vite và bản Windows x64 1.1.1 thành công.
- `tests/frontend-smoke.cjs`: 11 bài giao diện qua, gồm 10 bài cũ và một bài cho luồng môn trống → chọn tệp từ nút giữa → chọn nguồn → nhập nhiều dòng → bỏ chọn nguồn mà giữ bản nháp. Bài mới thất bại trên 1.1.0; đảo điều kiện chọn nguồn cũng bị bài này phát hiện.
- Các kiểm tra cũ về kéo cột độc lập bằng chuột/bàn phím, giới hạn cột, giữ độ rộng/bản nháp, tìm nguồn, PDF, retry và clipboard vẫn qua. Cập nhật bộ chọn kiểm thử tiêu đề theo cấu trúc heading mới; không bỏ bài kiểm tra.
- Bản Windows 1.1.1 chạy từ `E:\dưan` bằng hồ sơ riêng: thanh trên/hướng dẫn, kéo cột độc lập, giữ độ rộng/bản nháp, ô nhập nhiều dòng, trạng thái môn trống, tìm nguồn, PDF và tổng quan hoạt động. Zoom nội dung 100/125/150% không tràn ngang, ô nhập nằm trong cửa sổ; không có lỗi renderer/console ở các luồng này và không lộ Node trong renderer. Ảnh: `15-workspace-polish-windows.png`.
- Đo mẫu tương phản chữ phụ/nút chính: 4.83–7.49:1. Đây là phép đo một số vị trí, không phải chứng nhận toàn bộ khả năng truy cập.
- Ảnh trình duyệt: `11-workspace-polish-empty.png`, `12-workspace-polish-ready.png`, `13-workspace-polish-chat.png`, `14-workspace-polish-320.png` trong `outputs/frontend-preview/`.
- Bố cục môn trống không tràn ngang ở 320/768/1024/1366/1440px; nội dung chào vừa vùng hiển thị ở 1366×600 và 1366×720. Cửa sổ hẹp vẫn cho phép cuộn và mở từng cột phủ.

Các giới hạn API/AI, dữ liệu mẫu, PDF, trình đọc màn hình đầy đủ, DPI hệ điều hành và macOS giữ nguyên như các bản trước. Kiểm tra dùng hồ sơ riêng, không đặt lại dữ liệu của người dùng.

## Kiểm tra bản 1.1.0 — 30/10/2026

Phạm vi: gọn thanh điều khiển workspace; danh sách nguồn gọn và tìm được theo tên; chỉnh chữ/tương phản/khoảng cách; tổng quan và gợi ý theo nguồn mẫu. Bổ sung kéo chỉnh hai cột bên theo yêu cầu. Đăng nhập, danh sách môn học, logic dữ liệu demo, Electron và các phụ thuộc giữ nguyên.

- `pnpm test`: 4 bài kiểm tra logic qua. `pnpm package`: TypeScript, Vite và đóng gói Windows x64 thành công.
- `tests/frontend-smoke.cjs`: 10 bài kiểm tra giao diện qua, bao gồm 5 luồng bản trước và kiểm tra nâng cấp. Bốn bài kiểm tra nâng cấp ban đầu đã thất bại trên 1.0.2 trước khi triển khai.
- Workspace còn một thanh điều khiển. Tài khoản, thiết lập demo, lịch sử, chat mới và quay lại môn học dùng được; hướng dẫn được chuyển vào menu tài khoản trong workspace. Các nút khi chỉ hiện biểu tượng vẫn có tên cho công cụ hỗ trợ.
- Thanh kéo hai cột: kéo chuột độc lập; phím ←/→, Shift, Home/End; giới hạn nhỏ/lớn theo cửa sổ; giữ bản nháp và độ rộng khi thu gọn/mở lại hoặc quay về môn học trong cùng phiên. Chat còn ít nhất 320px ở phép thử kéo sát giới hạn rồi thu cửa sổ về 1181px.
- Độ rộng chỉ giữ trong phiên đăng nhập. Trên 1180px có thể chỉnh cả hai cột; ở 851–1180px cột phải mở dạng phủ và chỉ cột nguồn còn thanh kéo. Từ 850px trở xuống các thanh kéo ẩn, mỗi lần mở một cột phủ. Không có thay đổi cấu trúc lưu dữ liệu người dùng.
- Nguồn: hàng gọn, vùng kéo thả nhỏ hơn; tìm không phân biệt hoa/thường, xóa tìm kiếm, trạng thái không có kết quả. Tìm kiếm không thay đổi nguồn đã chọn; xem PDF vẫn hoạt động.
- Tổng quan lấy từ nguồn mẫu sẵn sàng đang chọn, ghi nhãn nội dung mẫu; câu hỏi gợi ý theo chủ đề nguồn. Khi chỉ chọn tệp tự thêm, giao diện báo chưa phân tích và không hiển thị tổng quan mẫu như thể đã đọc tệp.
- Bố cục ở 320/768/1024/1440/1920px không tràn ngang, ô nhập nằm trong cửa sổ. Tiêu đề workspace dùng phông không chân. Bốn điểm chữ phụ được đo tương phản đạt khoảng 5.39–5.88:1; đây là phép kiểm tra mẫu, không phải chứng nhận toàn bộ khả năng truy cập.
- Cửa sổ thấp 1440×600: màn chào bắt đầu từ đầu; chat mới trở lại đầu màn chào, câu trả lời mới vẫn tự cuộn xuống khi người dùng đang theo dõi cuối cuộc trò chuyện. Bài kiểm tra này thất bại trước khi sửa.
- Bản Windows 1.1.0 được chạy bằng hồ sơ thử riêng: một thanh điều khiển/hướng dẫn, kéo chuột và bàn phím cho hai cột, giữ độ rộng/bản nháp, tìm nguồn, PDF/tổng quan, màn chào và zoom nội dung 100/125/150% hoạt động; không thấy lỗi renderer/console trong các luồng này.
- Ảnh: `outputs/frontend-preview/08-workspace-upgrade.png`, `09-workspace-upgrade-320.png`, `10-workspace-upgrade-windows.png`.

Chưa kiểm tra lại toàn bộ các luồng lịch sử bên dưới. Các giới hạn về API/AI, PDF lớn/mã hóa, DPI hệ điều hành, nhiều màn hình, trình đọc màn hình và macOS vẫn giữ nguyên.

## Kiểm tra bản 1.0.2 — 30/10/2026

- `pnpm test`: 4 bài kiểm tra logic đều qua. `pnpm package`: TypeScript, Vite và đóng gói Windows x64 thành công.
- `tests/frontend-smoke.cjs`: 5 bài kiểm tra UI đều qua bằng Chrome/Playwright, hồ sơ riêng. Cả 5 đã thất bại trên bản 1.0.1 trước khi sửa.
- Bộ lọc: tìm kiếm, sắp xếp và kiểu danh sách giữ nguyên sau khi mở môn học rồi quay lại.
- Menu tài khoản/môn học: Escape đóng và trả focus về nút mở; bấm vùng trống đóng menu.
- Tài liệu: 12 tệp gồm 8 hợp lệ, 1 sai loại, 1 rỗng và 2 vượt giới hạn được báo trong cùng thông báo; chỉ 8 tệp được thêm. Thông báo chứa tên tệp dài không tràn ngang ở 320/768/1024/1440px.
- Chat: rời workspace lúc đang chờ → quay lại thấy trạng thái đã dừng → thử lại có đúng 1 câu hỏi và 1 câu trả lời; giữ bản nháp mới. Không có nguồn thì khóa thử lại. Citation vẫn mở được PDF.
- Clipboard: giả lập quyền sao chép bị từ chối có thông báo; lần sao chép thành công tiếp theo hoạt động bình thường.
- Bản Windows 1.0.2: đã kiểm tra thực tế giữ bộ lọc, Escape/focus menu, chat bị dừng/thử lại/bản nháp, thông báo vượt giới hạn, lỗi clipboard, citation/PDF và đóng/mở cột phải. Zoom nội dung 100/125/150% không tràn ngang, ô nhập nằm trong cửa sổ. Không có lỗi renderer/console trong các luồng này.
- Ảnh Windows: `outputs/frontend-preview/07-interrupted-chat-windows.png`. Dữ liệu thử nằm trong hồ sơ tạm, không dùng hoặc đặt lại dữ liệu demo của người dùng.

Các kiểm tra bên dưới được thực hiện ở bản 1.0.0/1.0.1; không coi là đã kiểm tra lại toàn bộ trên 1.0.2. Vẫn chưa nghiệm thu DPI hệ điều hành, nhiều màn hình, trình đọc màn hình đầy đủ, PDF lớn/mã hóa hoặc macOS.

## Đã chạy

| Nhóm | Kết quả thực tế |
| --- | --- |
| TypeScript và bản build | Thành công; PDF.js tách thành phần chỉ tải khi xem nguồn |
| Logic | 4 bài kiểm tra bằng Node test runner đều qua: validation, lọc nguồn, đọc state lỗi, nguồn gốc trích dẫn |
| Luồng chính | Đăng nhập nhanh → môn học → chat mẫu → citation → PDF → chuyển trang 2/3 → lịch sử/chat mới |
| Auth demo | Đăng ký sai xác nhận, đăng ký đúng, lỗi login mẫu, logout; tải lại app trở về login |
| Môn học | Tạo, sửa, tìm không có kết quả, xóa có xác nhận, môn rỗng khóa gửi |
| Tài liệu | Từ chối loại không hỗ trợ; chọn PDF thật; processing khóa chọn; xem PDF cục bộ; chỉ tệp tự thêm không tạo trích dẫn AI giả |
| Kịch bản lỗi | Processing thất bại → thử lại; chat báo lỗi theo thiết lập demo |
| Điều hướng và nhập | Enter/Shift+Enter/IME; draft riêng theo môn; chuyển môn khi chờ không nhận nhầm phản hồi; account mới không thấy môn tùy chỉnh của account cũ |
| Bàn phím | Hộp thoại đặt focus vào form; Escape đóng và trả focus về nút mở |
| Bố cục | 1440, 1024, 768, 320px: không tràn ngang trang; nguồn thu gọn hoặc hiện dạng panel phủ ở cửa sổ hẹp |
| Bản Windows đóng gói | Mở được file .exe, login/chat/citation/PDF chạy qua `app://local` không cần Vite |
| Phóng to trong desktop | 100%, 125%, 150%: ô nhập vẫn trong cửa sổ, trang không tràn ngang; đây là zoom của nội dung, không thay đổi DPI hệ điều hành |
| Renderer Windows | `sandbox=true`, `contextIsolation=true`, `nodeIntegration=false`; trang không có `window.require` hoặc `window.process` |
| Console | Không có lỗi JavaScript/console trong các luồng UI và bản desktop đã kiểm tra |
| Phụ thuộc | `pnpm audit --json`: 0 lỗ hổng được cơ sở dữ liệu audit báo cáo tại thời điểm kiểm tra |

Kiểm tra UI dùng Playwright đi kèm môi trường làm việc, Chrome với hồ sơ riêng và Electron với dữ liệu thử riêng trong `work/`. Không dùng phiên trình duyệt cá nhân. Ảnh kết quả nằm trong `outputs/frontend-preview/`.

## Phạm vi nghiệm thu

Không coi đăng nhập demo là xác thực thật. Không gửi tài liệu tới server hoặc gọi LLM. Các PDF mẫu ba trang được đóng gói cùng app; các đoạn trích mẫu có nội dung khớp trang đầu. Mỗi câu trả lời mẫu có một nguồn trích dẫn; chưa làm nhiều citation/locator từ dịch vụ RAG.

Tài liệu người dùng chọn ở trong phiên, metadata môn và chat demo được lưu trên máy. DOCX có thể được chọn để minh họa xử lý nhưng chưa có trình đọc DOCX. Chưa kiểm tra với tập PDF lớn, PDF mã hóa, toàn bộ trình đọc màn hình hoặc mọi cấu hình DPI/Windows. Ảnh desktop được kiểm tra trên cấu hình màn hình hiện tại; không thay đổi thiết lập Windows của người dùng.

Khi nhóm có backend, cần kiểm tra lại xác thực/quyền truy cập, upload, lỗi mạng, citation thực và câu trả lời thực. Những việc này không thuộc kết quả frontend demo hiện tại.

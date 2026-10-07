# Rà soát và cải tiến — 03/10/2026

Phạm vi: frontend WPF độc lập, giữ service demo và dữ liệu hiện có. Không thêm API, backend, AI hoặc thay database.

## Độ ổn định

- Chặn yêu cầu đọc cũ cập nhật hoặc báo lỗi sang màn hình vừa chuyển. Có kiểm tra hồi quy với service chậm và trả lỗi muộn.
- Các thao tác ghi giữ cancellation token của phiên đã bắt đầu; đăng xuất/đóng cửa sổ hủy công việc của phiên đó.
- Chặn kéo thả tệp khi không ở workspace hoặc đã đăng xuất.
- Kiểm tra JSON có đúng cấu trúc: danh sách null, ID trùng, quan hệ môn/tài liệu/hội thoại sai, nguồn trỏ sang môn khác. Dữ liệu lỗi được giữ nguyên để khôi phục, không tự tạo lại mẫu đè lên.
- Tách đối tượng trả về khỏi cache: sửa một model ngoài transaction không làm dữ liệu trong bộ nhớ khác dữ liệu trên đĩa.
- Cấu hình null/sai JSON trả thông báo rõ ràng. Chặn đường dẫn chứa alternate data stream hoặc vượt vùng tài liệu quản lý.
- Tệp sao chép bị mất không còn được liệt kê là sẵn sàng, và không được dùng cho câu hỏi.
- Lỗi dọn bản sao upload không che mất lỗi gốc của thao tác tải tệp.

## Độ mượt

- Chuyển clone/serialize/kiểm tra dữ liệu và thao tác tệp sang worker thread; vẫn tuần tự hóa đọc/ghi bằng semaphore để không tạo xung đột.
- Đồng bộ các hàng thay đổi thay vì xóa và tạo lại cả danh sách. Hàng không đổi giữ nguyên instance.
- Thêm tin nhắn vào cuối cuộc trò chuyện thay vì tạo lại toàn bộ transcript sau mỗi câu hỏi, giúp giữ chọn văn bản và vị trí đọc.
- Bật virtualization/recycling và cuộn theo pixel cho ListBox.
- Ô tìm kiếm môn/tài liệu chờ ngắn 180 ms sau khi gõ để giảm số lần lọc.

## Giao diện và thao tác

- Giữ thanh tiêu đề và nút Windows chuẩn; kiểm tra native window styles và vị trí caption trong GUI smoke.
- Lưu kích thước cửa sổ, trạng thái phóng to và độ rộng danh sách tài liệu qua lần mở ứng dụng; luôn giới hạn kích thước mở trong màn hình.
- Danh sách môn gọn hơn; tài liệu có đường phân cách, trạng thái chữ rõ ràng, tên dài có tooltip, dung lượng B/KB/MB chính xác.
- Keyboard focus không làm nút đổi kích thước, tránh nhảy bố cục khi dùng Tab.
- Có câu hỏi gợi ý bấm được trong hai môn mẫu; chỉ điền vào ô nhập, không tự gửi.
- Có phản hồi sau sao chép, nút tải lại/F5, thông báo lỗi có thể đóng và vùng lỗi có giới hạn chiều cao.
- Phân biệt môn/tài liệu trống với không có kết quả tìm kiếm. Tìm kiếm không dấu xử lý cả đ/d.
- Giữ bản nháp theo môn/hội thoại trong phiên, xóa khi đăng xuất. Cuộc trò chuyện mới luôn có ô nhập trống.

## Giới hạn được giữ rõ

Xác thực, xử lý nội dung và trả lời vẫn là demo có nhãn. Không đưa ra cam kết “hết mọi lỗi”: kết quả kiểm tra bao phủ các luồng và tình huống nêu trong TESTING.md; chưa chứng minh mọi cấu hình Windows, screen reader, nhiều màn hình/DPI hay dữ liệu cực lớn. Dữ liệu vẫn là JSON cục bộ; chưa có streaming AI, installer hoặc chức năng dọn bản sao cũ.

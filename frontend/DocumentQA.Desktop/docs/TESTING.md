# Kiểm tra và nghiệm thu

## Đăng nhập tài khoản kiểm thử — 05/10/2026

- Tài khoản cố định: `test@documentqa.local` / `Test1234!`.
- Đã bỏ đăng ký, nút vào ứng dụng không cần mật khẩu và các nhãn chế độ demo khỏi giao diện.
- Tài khoản được kiểm tra cục bộ; ứng dụng chưa có backend xác thực. Dữ liệu môn/tài liệu vẫn dùng nội dung mẫu và tài liệu người dùng thêm chưa được phân tích.
- Solution build Release thành công, 0 warning và 0 error sau thay đổi. Theo yêu cầu phiên này, chưa chạy test suite.

Ghi chú dọn thư mục ngày 05/10/2026: ảnh render và dữ liệu kiểm thử sinh ra trong `artifacts/tests/` đã được xóa sau khi rà soát. Các đường dẫn thời điểm bên dưới là ghi nhận lịch sử, không còn là tệp hiện có. Chạy lại lệnh kiểm tra để sinh dữ liệu mới. Bản publish chính `artifacts/publish/win-x64` được giữ.

## Cập nhật giao diện — 04/10/2026

- Build Release: 0 warning, 0 error; 100/100 kiểm tra tự động đạt, không có lỗi binding trong các màn hình render.
- Ảnh render của đợt kiểm tra này đã được dọn; bộ test trước đó có render nội dung dài và 144 DPI.
- Thay đổi gồm bảng màu xanh lá, thẻ môn học/lịch sử, phân cấp chữ, điều hướng và template ô nhập/nút bo góc.
- Không chạy lại GUI smoke trong lần sửa giao diện. Lần rà soát trước đó cùng ngày bị dừng ở tự động hóa ô tên tệp OpenFileDialog; không coi kết quả GUI lịch sử là kết quả cho giao diện mới.
- Hai lỗi logic xác nhận trong `REVIEW-2026-10-04.md` chưa được sửa trong thay đổi này.

## Kết quả trước đó — 03/10/2026

- **100 kiểm tra tự động đạt**: service, ViewModel, render WPF và hồi quy lỗi. Kết quả cuối tại `artifacts/tests/20261003-212944/`.
- **16 kiểm tra GUI đạt** trên cửa sổ Windows thật, gồm hộp thoại chọn tệp, native caption/minimize/maximize, đóng và lưu bố cục. Ảnh GUI tại `artifacts/tests/20261003-212654/gui-1024x720.png`.
- Không ghi nhận lỗi binding trong các màn hình được render. Đã kiểm tra nội dung dài, danh sách 40 tệp, cửa sổ nhỏ và render 144 DPI.
- Build Release và publish framework-dependent x64; bản chạy hiện tại là `artifacts/publish/win-x64/DocumentQA.exe`. ZIP phân phối: `artifacts/DocumentQA-Windows-x64.zip`.
- Đã khởi động trực tiếp EXE publish, xác nhận cửa sổ `Document Q&A` phản hồi và đóng bình thường. Không đăng nhập hoặc thay đổi dữ liệu môn/tài liệu trong phép kiểm tra này.
- Kiểm tra mới bao gồm tách cache khỏi đối tượng trả về, công việc lưu trữ ngoài UI thread, JSON đúng cú pháp nhưng sai cấu trúc, cấu hình null, tìm không dấu, draft riêng, yêu cầu cũ thất bại sau khi chuyển môn, upload lẫn tệp lỗi, giữ instance hàng/tin nhắn và tệp sao chép bị mất.

Các kết quả ngày 28/09 dưới đây là lịch sử kiểm tra, không phải đường dẫn bản chạy mới nhất. Không khẳng định đã loại trừ mọi lỗi trên mọi máy; các giới hạn phía cuối vẫn áp dụng.

## Kết quả thực hiện ngày 28/09/2026

- Môi trường Windows, SDK 10.0.300, Desktop Runtime 10.0.8.
- Build solution Release thành công, **0 warning, 0 error**.
- Kiểm tra service/ViewModel/render WPF: **69 kiểm tra**. Có render ở 1440×860 và 1024×680 (vùng client tương ứng cửa sổ mục tiêu), render 144 DPI, tên tệp dài và câu trả lời dài. Không ghi nhận lỗi binding trong các màn hình đã render.
- GUI smoke trên cửa sổ Windows thật: **13 kiểm tra đạt**, bao gồm `OpenFileDialog` thực sự chọn tệp, copy/xử lý demo, dialog tạo/xóa, thu nhỏ/phóng to/đóng và đăng xuất. Tự động hóa dùng Enter trong ô tên tệp để tương thích bộ chọn tệp Windows 11.
- Đã publish bản **win-x64 framework-dependent** tại `artifacts/publish/win-x64/DocumentQA.exe`. Bản này cần .NET 10 Desktop Runtime; chưa publish bản self-contained hay installer.
- GUI smoke tạo `gui-1024x720.png` và dữ liệu riêng trong `artifacts/tests/20260928-172705/`. Ảnh render của test tự động nằm trong thư mục từng lần chạy tương tự.

Các kết quả trên không bao gồm backend thật, kiểm thử bảo mật xác thực, screen reader hoặc chuyển DPI giữa nhiều màn hình. Xem checklist thủ công bên dưới.

## Lệnh kiểm tra

Bổ sung sửa kích thước cửa sổ lúc khởi động: 71 kiểm tra tự động đạt, bao gồm xác nhận native caption/resize được bật và toàn bộ khung cửa sổ nằm trong work area. Bản sửa publish tại `artifacts/publish/win-x64-fixed/` vì bản `win-x64` đang chạy và khóa DLL. Chưa chạy lại GUI smoke sau thay đổi này.

```powershell
dotnet build DocumentQA.slnx -c Release
dotnet run --project DocumentQA.Tests/DocumentQA.Tests.csproj -c Release
dotnet run --project DocumentQA.Tests/DocumentQA.Tests.csproj -c Release -- --gui
dotnet publish DocumentQA/DocumentQA.csproj -c Release -r win-x64 --self-contained false -o artifacts/publish/win-x64
```

Test runner dùng thư mục riêng trong `artifacts/tests`, không dùng dữ liệu AppData của ứng dụng. Nó trả exit code 1 nếu có lỗi. Các ảnh PNG là render từ cây control WPF, không phải mockup.

## Phạm vi kiểm tra tự động

- Validation email, mật khẩu, xác nhận và tên môn chỉ có khoảng trắng.
- Ba môn mẫu, môn trống, trạng thái ready/processing/failed/unknown và hai hội thoại.
- Nội dung đoạn trích khớp chính xác với tệp mẫu, nguồn không thể truy cập qua môn khác.
- Không gắn hội thoại vào môn khác; câu hỏi không có tài liệu sẵn sàng bị từ chối.
- Câu hỏi không khớp kịch bản và tệp người dùng thêm không tạo nguồn giả.
- Chọn extension, giới hạn dung lượng, tệp rỗng, tên trùng, upload và processing tách biệt.
- Xóa tài liệu/môn giữ nguyên tệp nguồn. Nguồn đã xóa vô hiệu hóa, lịch sử vẫn giữ đoạn trích.
- Môn và hội thoại tồn tại sau tạo lại store. Không lưu mật khẩu.
- Đường dẫn vượt thư mục bị chặn; ghi lỗi không thay đổi dữ liệu đã commit; JSON lỗi không tự reset.
- Hủy câu hỏi, ngăn gửi trùng, phản hồi muộn khi chuyển môn.
- Tạo môn từ danh sách đang lọc, tìm kiếm rỗng, mở lại lịch sử, đăng xuất và vào lại demo.
- Khởi tạo và render tất cả màn hình, nguồn, nội dung dài, 40 tên tệp dài, kích thước nhỏ và 144 DPI; lắng nghe lỗi binding.
- GUI smoke: cửa sổ thật, hộp thoại tạo môn và chọn tệp Windows, upload, đổi kích thước, maximize/minimize/close, xác nhận xóa và bảo toàn tệp gốc.

## Kiểm tra thủ công bổ sung

1. Khởi động bản publish, đăng nhập bằng tài khoản kiểm thử ghi ở đầu tài liệu. Tạo môn và khởi động lại ứng dụng: môn vẫn còn.
2. Kiểm tra Tab, Enter, mật khẩu sai/đúng và focus sau khi đăng nhập.
3. Chọn cùng lúc PDF, DOCX và TXT hợp lệ; chọn lại một tệp trùng tên. Kéo thả nhiều tệp có một định dạng không hỗ trợ: những tệp hợp lệ vẫn được thêm.
4. Xem trạng thái tải/xử lý; không có phần trăm xử lý giả. Tệp trống/quá giới hạn báo lỗi rõ tên.
5. Trong Cơ sở dữ liệu, hỏi về khóa chính. Bấm nguồn, mở TXT trong ứng dụng mặc định; nội dung khớp. Xóa nguồn rồi mở lại lịch sử: không mở nhầm tệp.
6. Soạn nội dung nhiều dòng bằng Shift+Enter, gửi bằng Enter. Khi đọc tin cũ, nội dung mới không kéo mất vị trí đọc.
7. Ctrl+N, Ctrl+O, Ctrl+F, Esc; thử bằng bàn phím và kiểm tra focus nhìn thấy.
8. Cửa sổ 1440×900 và 1024×720; thử bật/tắt vùng tài liệu và điều hướng, kéo splitter, xem nguồn. Nút Gửi và ô nhập phải sử dụng được.
9. Kiểm tra Windows scaling 125%, 150%, 200%, chuyển giữa màn hình có DPI khác nhau. Render 144 DPI trong test chỉ là một phần kiểm tra này.
10. Kiểm tra quyền ghi AppData, tệp nguồn bị khóa/mất và JSON lỗi. Không được tự thay dữ liệu hiện có bằng mẫu mới.

## Giới hạn đã biết

- Chưa có API/backend/AI thật; toàn bộ xác thực và xử lý nội dung là demo có nhãn.
- Bản demo có một tài khoản cố định, không phải mô hình bảo mật nhiều người dùng.
- Không có trình đọc PDF nội bộ; mở tệp nguồn bằng ứng dụng mặc định của Windows.
- Chỉ hỗ trợ một phần Markdown; không có bảng/code nâng cao.
- Bản nháp chỉ giữ trong phiên; đăng xuất hoặc đóng ứng dụng sẽ không giữ bản nháp chưa gửi. Kích thước cửa sổ và độ rộng vùng tài liệu đã được lưu qua các lần chạy từ bản 03/10.
- Bản sao tài liệu bị xóa vẫn còn trong vùng quản lý và backup; chưa có thao tác dọn dữ liệu.
- Chưa kiểm chứng với screen reader, nhiều màn hình/DPI chuyển động, hàng nghìn hội thoại hoặc bộ tài liệu rất lớn.

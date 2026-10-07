# Document Q&A — ứng dụng Windows

Frontend desktop **C# / WPF / XAML / MVVM**, giao diện tiếng Việt. Cửa sổ Windows chuẩn, hộp thoại chọn nhiều tệp của Windows, điều hướng bằng chuột và bàn phím. Không dùng trình duyệt hoặc WebView.

Repository ban đầu trống, không có backend, contract API, schema hội thoại hay mã nguồn để tái sử dụng. Ứng dụng hiện có một tài khoản đăng nhập kiểm thử cố định; tài khoản được xác thực cục bộ và không có đăng ký hay backend xác thực. Xử lý tài liệu và câu trả lời vẫn dùng nội dung mẫu, chưa có backend AI.

## Bản cập nhật 05/10/2026

Màn hình đăng nhập chỉ còn một tài khoản kiểm thử: **`test@documentqa.local` / `Test1234!`**. Đã bỏ nút dùng thử bỏ qua đăng nhập, đăng ký và nhãn chế độ demo khỏi giao diện. Tài khoản này chỉ dành cho kiểm thử cục bộ; không dùng mật khẩu này cho dữ liệu nhạy cảm.

Giao diện dùng tông xanh lá trầm, nền sáng, thẻ môn học riêng, biểu tượng tài liệu, nút và ô nhập bo góc. Màn hình đăng nhập để trống, không điền sẵn email hay mật khẩu. Build Release thành công. Bộ test gần nhất trước thay đổi đăng nhập đạt 100 kiểm tra; ảnh kiểm tra đã được dọn khỏi thư mục artifacts.

Bản chạy hiện tại: **`artifacts/publish/win-x64/DocumentQA.exe`**. Có bản đóng gói tại `artifacts/DocumentQA-Windows-x64.zip` — giải nén toàn bộ trước khi chạy.

Đã dọn các bản build trung gian (`bin`, `obj`), dữ liệu kiểm thử sinh ra và bản publish cũ vào ngày 04/10/2026. Các thư mục build/test sẽ tự tạo lại khi chạy lệnh tương ứng. Mã nguồn, mã kiểm thử, bản chạy hiện tại và dữ liệu ứng dụng trong AppData được giữ nguyên.

Đã cải thiện xử lý bất đồng bộ, giữ bản nháp khi chuyển màn hình, tìm tiếng Việt không dấu, cập nhật danh sách không dựng lại toàn bộ, lưu bố cục cửa sổ, kiểm tra dữ liệu hỏng và tệp bị mất. Xem [báo cáo cải tiến](docs/IMPROVEMENTS.md) và [kết quả kiểm tra](docs/TESTING.md).

## Môi trường và chạy

- Windows 10/11, .NET **10 SDK** để phát triển; có Windows Desktop targeting pack (Visual Studio với workload “.NET desktop development” cũng phù hợp).
- Máy chạy bản framework-dependent cần **.NET 10 Desktop Runtime**, đúng kiến trúc của bản publish.
- Không dùng package NuGet bên thứ ba. .NET 10 thuộc nhánh LTS; xem [chính sách hỗ trợ của Microsoft](https://dotnet.microsoft.com/en-us/platform/support/policy).

Từ thư mục repository, mở PowerShell:

```powershell
dotnet build DocumentQA.slnx -c Release
dotnet run --project DocumentQA/DocumentQA.csproj
```

Đăng nhập bằng tài khoản kiểm thử ở trên. Dữ liệu cài đặt mới có ba môn mẫu là Cơ sở dữ liệu, Hệ điều hành và Phân tích dữ liệu. Mở **Lịch sử trò chuyện** để xem hai cuộc trò chuyện mẫu, hoặc mở môn rồi bắt đầu hỏi.

Ví dụ kịch bản:

- Cơ sở dữ liệu: “Khóa chính và khóa ngoại khác nhau thế nào?”
- Hệ điều hành: “Bộ nhớ ảo hoạt động như thế nào?”
- “Thời tiết ra sao?”: trả lời chưa tìm được căn cứ, không gắn nguồn.
- Phân tích dữ liệu chưa có tài liệu, không cho gửi câu hỏi.

## Build và publish Windows

Bản gọn, dùng Desktop Runtime đã cài trên máy:

```powershell
dotnet publish DocumentQA/DocumentQA.csproj -c Release -r win-x64 --self-contained false -o artifacts/publish/win-x64
& .\artifacts\publish\win-x64\DocumentQA.exe
```

Chép **toàn bộ thư mục publish**, bao gồm DLL, JSON và EXE, sang máy đích. Không chỉ chép riêng EXE.

Bản chứa runtime để phân phối cho máy chưa cài .NET (cần tải runtime pack khi publish):

```powershell
dotnet publish DocumentQA/DocumentQA.csproj -c Release -r win-x64 --self-contained true -o artifacts/publish/win-x64-selfcontained
```

Có thể thay `win-x64` bằng `win-arm64` khi build cho Windows ARM64. Không bật trimming cho WPF. Chưa tạo installer, ký mã hay tự động cập nhật; các bước đó nằm ngoài phạm vi frontend.

## Các luồng đã triển khai

- Đăng nhập cục bộ bằng một tài khoản kiểm thử cố định; không có đăng ký, backend xác thực hay lưu mật khẩu. Đăng xuất xóa trạng thái phiên.
- Tạo môn bằng hộp thoại có focus, tìm theo tên/mô tả, mở, xóa có xác nhận tên và ảnh hưởng. Tạo xong xóa bộ lọc tìm kiếm và mở ngay môn mới.
- Thêm nhiều tệp bằng `OpenFileDialog` hoặc kéo thả. Kiểm tra loại tệp/dung lượng, sao chép bất đồng bộ, tên lưu riêng bằng GUID, không ghi đè khi trùng tên. Từng lỗi được hiển thị cùng tên tệp; các tệp hợp lệ còn lại vẫn được thêm.
- Phân biệt trạng thái đã tải lên, đang xử lý, sẵn sàng, thất bại và trạng thái không biết. Công việc đang xử lý được tiếp tục khi mở lại môn. Không hiển thị phần trăm giả.
- Hỏi trong tài liệu sẵn sàng của môn, lưu hội thoại, nguồn bấm được, sao chép câu trả lời, đọc lại lịch sử toàn bộ hoặc theo môn. Không gửi rỗng/trùng; giữ bản nháp khi gửi lỗi. Phản hồi cũ không được gắn sang môn mới.
- Nguồn gồm tên tệp, mục và đoạn trích. Hai nguồn mẫu thực sự tồn tại trên máy. Khi xóa tài liệu, đoạn trích cũ vẫn được giữ, nhưng nút mở nguồn bị vô hiệu hóa và có giải thích.
- Câu trả lời hỗ trợ đoạn văn, danh sách và chữ đậm bằng bộ hiển thị văn bản an toàn; chọn/copy được. Chưa triển khai bảng/code Markdown, HTML hoặc liên kết thực thi.
- Giao diện sáng, điều hướng 232 DIP, danh sách tài liệu kéo đổi độ rộng. Bảng nguồn nằm cạnh chat; ở cửa sổ nhỏ tự ẩn vùng tài liệu khi xem nguồn. Kích thước cửa sổ, trạng thái phóng to và chiều rộng tài liệu được lưu qua các lần mở ứng dụng.
- Tìm môn/tài liệu/lịch sử bằng tiếng Việt có dấu hoặc không dấu. Bản nháp câu hỏi giữ riêng theo môn và hội thoại trong phiên; đăng xuất sẽ xóa bản nháp. Chủ động bấm “Cuộc trò chuyện mới” mở ô nhập trống.
- Cửa sổ khởi động vừa vùng làm việc của màn hình chính theo tỷ lệ hiển thị Windows, giữ thanh tiêu đề và các nút thu nhỏ/phóng to/đóng trong màn hình. Có thể kéo sang màn hình khác sau khi mở.

## Phím tắt

Mục **Môn học gần đây** ở thanh bên có thể bấm tiêu đề để mở/thu gọn. Mặc định thu gọn; ứng dụng nhớ lựa chọn khi đóng và mở lại. Có thể dùng Tab rồi Space để bật/tắt.

| Phím | Thao tác |
| --- | --- |
| `Ctrl+O` | Thêm tài liệu trong môn đang mở |
| `Ctrl+N` | Cuộc trò chuyện mới trong môn |
| `Ctrl+F` | Focus tìm kiếm của màn hình hiện tại |
| `F5` | Tải lại danh sách hiện tại |
| `Enter` | Gửi câu hỏi hoặc gửi biểu mẫu đăng nhập |
| `Shift+Enter` | Xuống dòng trong câu hỏi |
| `Esc` | Đóng bảng nguồn hoặc hủy hộp thoại |
| `Tab`, `Shift+Tab` | Di chuyển focus qua control |

## Cấu hình và giả định

Sửa `DocumentQA/appsettings.json` trước build, hoặc `appsettings.json` cạnh EXE sau publish:

```json
{
  "Mode": "Demo",
  "MaxUploadMegabytes": 25,
  "AllowedExtensions": [".pdf", ".docx", ".txt"]
}
```

- PDF, DOCX, TXT; mặc định tối đa 25 MiB/tệp, không nhận tệp rỗng. Có thể giảm danh sách định dạng; không cho thêm định dạng thực thi.
- Đăng nhập bằng tài khoản kiểm thử cố định `test@documentqa.local` / `Test1234!`. Xác thực diễn ra trong ứng dụng và không phải backend bảo mật; không dùng cho dữ liệu nhạy cảm. Mật khẩu không được lưu vào tệp dữ liệu.
- Một cuộc trò chuyện thuộc một môn; `QuestionScope` chỉ chọn tài liệu `Ready` của môn đó.
- Tệp được thêm hiện chỉ được sao chép và lưu trên máy, **chưa được phân tích**. Trả lời có nguồn chỉ dùng nội dung mẫu đi kèm; nội dung khác trả về chưa có căn cứ.
- Nguồn mẫu dùng TXT để có thể kiểm chứng bằng tệp thật mà không cần dependency tạo/đọc PDF. Không tạo PDF giả.
- Chỉ một instance chạy trên mỗi tài khoản Windows, tránh hai tiến trình cùng ghi dữ liệu demo.
- `Mode` khác `Demo` làm ứng dụng báo lỗi cấu hình và dừng; **không âm thầm chuyển sang mock**.

## Dữ liệu trên máy

Dữ liệu ứng dụng mặc định nằm tại:

```text
%LOCALAPPDATA%\DocumentQA\demo-student\
  demo.json       # môn, tài liệu, hội thoại và nguồn
  demo.json.bak   # phiên bản dữ liệu trước lần ghi gần nhất
  files\         # mẫu đi kèm và bản sao tài liệu
```

Ghi JSON qua tệp tạm rồi thay thế nguyên tử. Nếu ghi thất bại, dữ liệu đã commit không bị thay đổi. Dữ liệu lỗi không bị tự động reset; ứng dụng báo lỗi và giữ tệp để khôi phục. Khi cần khôi phục thủ công, đóng ứng dụng, sao lưu thư mục này, kiểm tra rồi thay `demo.json` bằng bản `.bak` phù hợp.

Tùy chọn bố cục nằm riêng tại `%LOCALAPPDATA%\DocumentQA\window.json`. Nếu tệp tùy chọn hỏng, ứng dụng dùng kích thước mặc định; dữ liệu môn/tài liệu/hội thoại không bị ảnh hưởng. Khi mở, cửa sổ luôn được giới hạn trong vùng làm việc màn hình chính.

Xóa môn/tài liệu là xóa metadata đang dùng; **không xóa tệp gốc**. Các bản sao trong `files` và dữ liệu backup được giữ để tránh xóa một phần khi ghi lỗi; chưa có chức năng dọn rác. Nguồn đã xóa không được mở lại qua ứng dụng dù bản sao còn trên đĩa. Dữ liệu cục bộ chưa mã hóa; chỉ nên dùng dữ liệu phù hợp với chế độ demo.

Để trở về mẫu ban đầu: đóng ứng dụng, sao lưu rồi đổi tên toàn bộ thư mục `demo-student`; lần chạy tiếp theo sẽ tạo mẫu mới. Không cần sửa source hoặc database.

## Kiến trúc và kết nối backend thật

```text
DocumentQA/
  Views/          XAML, focus, keyboard, kéo thả và trình bày văn bản
  ViewModels/     trạng thái màn hình, command, điều phối bất đồng bộ
  Models/         model frontend; không có password_hash
  Services/       interface, demo, lưu dữ liệu, hộp thoại Windows
  Resources/      màu, typography và style control dùng chung
DocumentQA.Tests/ kiểm tra service, ViewModel, render WPF và GUI smoke
```

Điểm thay thế tại `App.xaml.cs`: `IAuthService`, `ICourseService`, `IDocumentService`, `IChatService`. `IDesktopService` chỉ phụ trách tương tác với Windows.

Chưa có endpoint nào được xác nhận nên không tạo adapter HTTP hoặc URL giả. Khi có backend:

1. Xác nhận contract đăng ký/đăng nhập, định danh người dùng, DTO môn/tài liệu, multipart upload, giới hạn tệp và tập trạng thái thực tế.
2. Xác nhận API hội thoại/trích dẫn: phạm vi môn, định dạng nội dung, phân trang, chính sách nguồn đã xóa. `Conversation`, `ChatMessage`, `SourceCitation` hiện là **model frontend đề xuất**, không phải khẳng định về bảng backend.
3. Viết các service HTTP theo interface; thêm `ApiBaseUrl` vào cấu hình và chọn Real rõ ràng tại composition root. Không fallback sang demo khi mạng lỗi.
4. Dùng `HttpClient` và cancellation; ánh xạ timeout, 401/403, lỗi validation và trạng thái lạ sang thông báo tiếng Việt. Cơ chế xử lý tài liệu thực tế có thể dùng polling/event; không dùng delay mô phỏng trong adapter thật.
5. Backend phải kiểm tra quyền sở hữu môn/tài liệu/hội thoại; lọc giao diện không thay thế phân quyền. Không gửi `password_hash` ra UI hoặc đóng gói khóa AI trong client. Nếu lưu token, sử dụng cơ chế bảo vệ credential của Windows.
6. Nguồn nhận về phải được giải quyết bằng ID qua service và một bản sao an toàn. Không thực thi đường dẫn, URL hoặc lệnh từ văn bản câu trả lời.

## Kiểm tra

Không cần test framework hay dependency mạng. Test runner trả mã thoát khác 0 nếu có lỗi:

```powershell
dotnet run --project DocumentQA.Tests/DocumentQA.Tests.csproj -c Release
```

Tạo dữ liệu kiểm thử biệt lập và ảnh render tại `artifacts/tests/<thời điểm>/`, không chạm AppData demo của người dùng. Kiểm tra isolation theo môn, nguồn thật, xóa không mất tệp gốc, đồng bộ ghi thất bại, persistence, validation, race khi chuyển môn, WPF binding, nội dung dài, cửa sổ nhỏ và render 144 DPI. Render DPI cao không thay thế kiểm tra chuyển giữa màn hình có DPI khác nhau.

GUI smoke test thực sự mở cửa sổ và hộp thoại Windows, tự thao tác rồi đóng (chạy trên phiên Windows có desktop tương tác):

```powershell
dotnet run --project DocumentQA.Tests/DocumentQA.Tests.csproj -c Release -- --gui
```

Kết quả thực tế và phần cần kiểm tra thủ công nằm trong [docs/TESTING.md](docs/TESTING.md).

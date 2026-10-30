# RAG Course — Frontend Windows

App học tập tiếng Việt: **đăng nhập demo → danh sách môn học → workspace nguồn / trò chuyện / xem trích dẫn**. Giao diện lấy cảm hứng từ cách tổ chức của NotebookLM, dùng nhận diện riêng.

## Mở app

Nhấp đúp `start-rag-course.cmd` ở thư mục gốc, hoặc mở `outputs/windows-app/RAG Course-1.1.5-win32-x64/RAG Course.exe`.

Giữ nguyên cả thư mục `RAG Course-1.1.5-win32-x64` khi chép app sang máy Windows x64 khác. Không cần cài Node, chạy server hay có mạng để dùng bản đã đóng gói.

Bấm **Khám phá với tài khoản demo**. Nếu muốn thử form: `demo@ragcourse.local` / `demo123`. Đăng nhập và đăng ký chỉ mô phỏng; không dùng mật khẩu thật.

Bản 1.1.5 đưa workspace về mẫu người dùng chọn: nền trắng ngà, xanh trầm, tiêu đề có chân, phần chào môn học với ba câu hỏi gợi ý và cột Khám phá nguồn có minh họa. Thanh điều hướng ứng dụng được hiển thị lại. Giữ tìm tài liệu, kéo chỉnh hai cột, bản nháp, phản hồi kéo thả và các sửa lỗi trước đó. Chữ nội dung dùng Segoe UI, tiêu đề dùng Cambria trên Windows; không tải phông từ mạng.


## Chức năng đã có

- Đăng nhập/đăng ký mẫu, kiểm tra dữ liệu nhập, hiện/ẩn mật khẩu, đăng xuất.
- Sáu môn mẫu; tạo, sửa, xóa, tìm kiếm, sắp xếp, xem lưới/danh sách.
- Nguồn riêng cho từng môn; chọn/bỏ chọn, thêm PDF/DOCX qua hộp chọn hoặc kéo thả, xóa và thử lại xử lý mô phỏng.
- Chat với gợi ý câu hỏi, trạng thái đang trả lời/lỗi/thiếu bằng chứng, sao chép, lịch sử và chat mới.
- Trích dẫn mở đúng tài liệu PDF mẫu, chuyển trang và xem PDF cục bộ.
- Thu gọn/mở lại cột nguồn và cột bên phải bằng các nút trên giao diện; mở citation tự hiện trình đọc. Bố cục thay đổi theo kích thước cửa sổ; hỗ trợ bàn phím, Escape và nhập tiếng Việt.
- Menu tài khoản có thiết lập demo **bình thường / chậm / lỗi** và đặt lại dữ liệu.
- Giữ tìm kiếm, sắp xếp và kiểu xem môn học khi quay về từ workspace trong cùng phiên đăng nhập; menu tài khoản/môn học đóng khi bấm ra ngoài hoặc nhấn Escape.
- Workspace có thanh điều hướng ứng dụng và thanh thao tác môn học theo mẫu đã chọn. Danh sách nguồn có tìm theo tên; gợi ý giữ nội dung câu hỏi theo nguồn đang chọn. Cột Khám phá nguồn hướng dẫn đối chiếu trích dẫn; tệp tự thêm vẫn báo chưa được phân tích.
- Kéo thanh dọc giữa nguồn/chat và chat/cột phải để chỉnh độ rộng ở cửa sổ rộng. Có thể Tab tới thanh rồi dùng ←/→, Home/End (Shift tăng bước chỉnh). Độ rộng giữ trong phiên đăng nhập, tự giới hạn theo cửa sổ để chat còn đủ chỗ. Khi cửa sổ hẹp, cột bên mở dạng bảng phủ; thanh kéo ẩn ở cột đang phủ.
- Câu trả lời bị dừng khi rời workspace có nút thử lại, giữ bản nháp và không lặp câu hỏi. Thêm tài liệu báo cả số tệp vượt giới hạn và lý do từ chối; sao chép thất bại có thông báo.

## Dữ liệu và giới hạn

Đây là frontend hoàn chỉnh cho luồng demo, chưa có xác thực server, upload thật, RAG hay AI. Câu trả lời là nội dung chuẩn bị sẵn cho tài liệu mẫu. Tài liệu tự thêm không được AI phân tích; DOCX chưa xem được nội dung trong app.

Mỗi lần thêm tối đa 10 tệp PDF/DOCX, 20 MB/tệp. Tệp nằm trong bộ nhớ của phiên; đóng app hoặc đăng xuất thì cần chọn lại. Metadata môn học và nội dung trò chuyện demo được lưu trên thiết bị, tách theo email demo. Mật khẩu không được lưu. Đăng ký mẫu không tạo tài khoản server; mọi email hợp lệ đều có thể đăng nhập với mật khẩu demo dài ít nhất 6 ký tự, trừ `error@example.com` dùng để thử lỗi.

## Phát triển

Yêu cầu Node.js 24 LTS và pnpm 11.25.0. React + TypeScript + Vite dựng giao diện; Electron bọc thành app Windows; PDF.js hiển thị PDF. Phiên bản được chốt trong `package.json` và `pnpm-lock.yaml`.

```powershell
pnpm install --frozen-lockfile --ignore-scripts
node node_modules/electron/install.js
pnpm start
```

Chỉ mở giao diện trình duyệt: `pnpm dev`. Kiểm tra và tạo bản phát hành:

```powershell
pnpm test
pnpm package
```

`pnpm package` kiểm tra TypeScript, build giao diện rồi đóng gói. Có thể dùng riêng `pnpm build` khi chỉ cần kiểm tra bản web. Electron tải bộ chạy trong lần cài đầu. Bản đã đóng gói dùng các tài nguyên cục bộ qua `app://local`, không chạy Vite. Nếu đang dùng kho pnpm cục bộ `work/pnpm-store` như môi trường bàn giao, thêm `--store-dir work/pnpm-store` vào lệnh cài; sau đó các lệnh chạy dùng cùng kho đã cài.

Kiểm tra giao diện tùy chọn: mở `pnpm dev`, rồi chạy `pnpm test:ui` ở cửa sổ lệnh khác. Cần Chrome và Playwright có sẵn trong môi trường kiểm tra, để Node tìm thấy qua `node_modules` hoặc `NODE_PATH`. Playwright không được thêm vào phụ thuộc của ứng dụng. Bộ kiểm tra dùng hồ sơ trình duyệt tạm riêng, không dùng tài khoản hay dữ liệu đang mở của bạn.

## Cấu trúc và quy ước tên

```text
electron/                 Cửa sổ Windows, quyền và tải tài nguyên
public/fixtures/          PDF mẫu đóng gói cùng app
public/fonts/             Tài nguyên phông và giấy phép đã có
scripts/                  Chạy dev desktop và đóng gói
src/
  app/App.tsx             Điều hướng, phiên demo, lưu dữ liệu
  components/             Thành phần dùng chung: Brand, Modal
  features/
    auth/                 Đăng nhập và đăng ký mẫu
    courses/              Danh sách môn và bố cục workspace
    documents/            Nguồn tài liệu và trình đọc PDF
    chat/                 Tin nhắn và ô nhập câu hỏi
  lib/demo-domain.ts      Kiểu dữ liệu, fixture, validation, trả lời mẫu
  styles/                 tokens.css, global.css, workspace.css
tests/domain.test.ts      Kiểm tra logic bằng Node test runner
tests/frontend-smoke.cjs  Kiểm tra các luồng giao diện bằng Chrome/Playwright
outputs/                  Kế hoạch, ảnh giao diện, bản chạy Windows
work/                     Tài nguyên tạm khi phát triển; không phát hành
```

Thư mục chức năng dùng tên tiếng Anh số nhiều khi là tập đối tượng (`courses`, `documents`). Component React dùng **PascalCase.tsx**; hàm/biến dùng **camelCase**; file hỗ trợ, script và CSS dùng **kebab-case**. Kiểu dữ liệu dùng **PascalCase**. Tài nguyên mẫu đặt theo ID môn, ví dụ `database.pdf`. CSS class dùng **kebab-case**, màu và trạng thái lấy từ bộ tên thống nhất. Thành phần chỉ đưa vào `components/` khi dùng chung; mã thuộc chức năng nào đặt trong chức năng đó.

## Nối backend sau

Giữ các kiểu `Course`, `SourceDocument`, `Conversation`, `Message`, `Citation` trong `src/lib/demo-domain.ts` làm điểm đối chiếu với nhóm. Thay đăng nhập mẫu, các thao tác cập nhật state, bộ hẹn giờ xử lý và `createDemoAnswer` bằng API thật sau khi có hợp đồng API. Chưa tạo lớp API hay endpoint giả chưa được thống nhất.

Nguồn nội dung và citation phải được backend kiểm tra quyền theo người dùng/môn học; thay `fixture`/`File` bằng cách tải PDF có xác thực. Giữ các trạng thái loading, error và không đủ bằng chứng đang có. Không dùng login demo hoặc email làm cơ chế bảo vệ dữ liệu thật.

Kết quả kiểm tra: `docs/acceptance-results.md`. Kế hoạch gốc và bảng đối chiếu: `outputs/rag-course-frontend/tasks/`.

# RAG Course — Frontend (web + desktop Windows)

Giao diện học tập tiếng Việt kết nối backend FastAPI: **đăng nhập → danh sách môn học → workspace: lịch sử chat (trái) / trò chuyện (giữa) / nguồn tài liệu & PDF (phải)**. Bố cục lấy cảm hứng từ NotebookLM, dùng nhận diện riêng; giao diện workspace lấy từ bản thiết kế 1.1.6 (`E:\dưan`), đã bỏ phần demo.

Frontend **chỉ chạy với backend thật** (không còn chế độ demo/offline). Mặc định gọi backend đã deploy `https://api.doicanh.tech` (cả web lẫn app đóng gói). Muốn dùng backend ở máy thì đặt `VITE_API_BASE_URL=http://127.0.0.1:8000` khi chạy `pnpm dev`.

## Chạy

Cách nhanh nhất: chạy `start-all.bat` ở thư mục gốc dự án (mở backend, Vite và cửa sổ desktop).

Chạy riêng frontend (cần backend đang chạy):

```powershell
pnpm install
node node_modules/electron/install.js   # lần đầu: tải electron.exe (pnpm chặn script cài đặt)
pnpm dev                                 # giao diện web tại http://127.0.0.1:5173
pnpm start                               # cửa sổ desktop (tự mở Vite nếu chưa chạy)
```

Ở chế độ dev, Vite chuyển tiếp `/api/*` sang backend `127.0.0.1:8000` (xem `vite.config.ts`). Bản desktop đã đóng gói chạy ở `app://local` và gọi thẳng `http://127.0.0.1:8000`; có thể đổi bằng biến `VITE_API_BASE_URL` lúc build.

## Chức năng

- Đăng ký (xác thực OTP qua email), đăng nhập, quên/đặt lại mật khẩu, tự khôi phục phiên, tự về màn đăng nhập khi token hết hạn.
- Môn học: tạo, sửa, xóa, tìm kiếm, sắp xếp, xem lưới/danh sách; thẻ môn hiện số tài liệu và số cuộc trò chuyện; màu và biểu tượng lưu trên thiết bị theo từng tài khoản (backend không lưu).
- Nguồn tài liệu: thêm PDF/DOCX/TXT/MD (tối đa 10 tệp/lần, 40 MB/tệp) qua hộp chọn hoặc kéo thả; tải lên rồi index (ChromaDB + BM25) trên máy chủ; trạng thái Đã index / Đang index / Chưa index / Không đọc được; nút **Index lại**; xóa tài liệu.
- Chỉ tài liệu đã index mới chọn được để hỏi; câu hỏi chỉ tìm trong các tài liệu đang chọn.
- Chat với Gemini: bấm gợi ý là hỏi luôn, trạng thái đang trả lời/lỗi kèm nút thử lại, sao chép; nguồn được trích từ `[Nguồn: ...]` trong câu trả lời.
- Lịch sử chat ở cột trái, nhóm theo Hôm nay / Hôm qua / 7 ngày qua / Trước đó; chat mới; xóa cuộc trò chuyện (có xác nhận).
- Xem trước PDF từ máy chủ bằng PDF.js, có phóng to/thu nhỏ và nút quay về danh sách nguồn (các định dạng khác chỉ dùng để hỏi đáp).
- Thu gọn/mở lại, kéo chỉnh độ rộng cột lịch sử và cột nguồn; cửa sổ hẹp thì cột bên mở dạng phủ, Escape để đóng; hỗ trợ bàn phím và bộ gõ tiếng Việt.
- Xác nhận trước khi đăng xuất; thông báo lỗi có màu riêng.

## Kiểm tra & đóng gói

```powershell
pnpm typecheck   # kiểm tra TypeScript
pnpm test        # kiểm tra quy tắc dữ liệu (src/lib/domain.ts) bằng Node test runner
pnpm build       # build bản web vào dist/
pnpm package     # typecheck + build + đóng gói app Windows vào outputs/windows-app/
```

Chưa có test giao diện tự động cho luồng gọi backend; sau khi sửa nên thử tay: đăng nhập, tạo môn, upload, index, chat, xóa.

## Cấu trúc

```text
electron/                 Cửa sổ Windows, quyền và tải tài nguyên (app://local)
public/fonts/             Phông chữ và giấy phép
scripts/                  Chạy dev desktop và đóng gói
src/
  app/App.tsx             Đăng nhập/phiên, điều hướng, khung ứng dụng
  components/             Thành phần dùng chung: Brand, Modal, menu
  features/
    auth/                 Đăng nhập, đăng ký, OTP, quên mật khẩu
    courses/              Danh sách môn và workspace
    documents/            Danh sách nguồn và trình xem PDF
    chat/                 Tin nhắn, ô nhập câu hỏi, cột lịch sử chat
  lib/api.ts              Client gọi REST API của backend
  lib/domain.ts           Kiểu dữ liệu, quy tắc kiểm tra, màu/biểu tượng môn học
  lib/mappers.ts          Chuyển dữ liệu API sang kiểu giao diện, tách nguồn trích dẫn
  styles/                 tokens.css, global.css, workspace.css
tests/domain.test.ts      Test cho lib/domain.ts
```

Quy ước tên: component React **PascalCase.tsx**; hàm/biến **camelCase**; file hỗ trợ, script, CSS class **kebab-case**; kiểu dữ liệu **PascalCase**. Chỉ đưa vào `components/` khi dùng chung; mã thuộc chức năng nào đặt trong thư mục chức năng đó.

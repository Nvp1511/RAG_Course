# Kế hoạch frontend Windows — RAG Course

Phiên bản 5 · 29/10/2026 · Phạm vi: frontend Windows bằng dữ liệu giả lập, chưa tích hợp API.

**Trạng thái hiện tại:** đã triển khai trong thư mục làm việc bằng React + TypeScript + Vite + Electron; có bản Windows x64 trong `outputs/windows-app/`. Thư mục người dùng xác nhận chỉ có tài liệu kế hoạch, không có mã ứng dụng RAG_Course để tái sử dụng. Xem `README.md`, `docs/acceptance-results.md` và `todo.md` để biết chức năng, kết quả và giới hạn thực tế. Các phần dưới giữ vai trò thiết kế tham chiếu; không phải khẳng định đã có API hoặc tất cả kịch bản tích hợp đã được kiểm tra.

## 1. Mục tiêu và phạm vi

**Luồng chính: Đăng nhập → Danh sách môn học → Chọn môn → Workspace kiểu NotebookLM.**

Ứng dụng dành cho sinh viên học với tài liệu của từng môn. Mỗi môn có nguồn và lịch sử hỏi đáp riêng. Frontend giúp người dùng thao tác đầy đủ với môn học, nguồn, chat và citation trên dữ liệu demo. Luồng API thật sẽ tích hợp trong giai đoạn sau.

Bạn chỉ phụ trách frontend Windows: màn hình, điều hướng, component, trạng thái, chọn tệp, gọi API, hiển thị câu trả lời/citation và kiểm thử giao diện. Auth server, database, lưu tệp, xử lý PDF/DOCX, RAG, ChromaDB và LLM thuộc nhóm backend/RAG.

Không khẳng định cấu trúc hoặc endpoint của kho GitHub riêng tư. Cấu trúc mã thực tế đã ghi trong README; những mô tả API dưới đây là đề xuất để đối chiếu với nhóm backend.

### Điều kiện hoàn thành ở giai đoạn hiện tại

**Không cần có API để nghiệm thu frontend.** Mọi luồng dưới đây chạy qua service giả lập trong app. Các mô tả hợp đồng/backend là chuẩn bị cho tương lai, không phải yêu cầu hoàn thành backend hoặc chờ nhóm cung cấp API.

- Đăng nhập/đăng ký là mô phỏng để thử màn hình và điều hướng, không phải cơ chế xác thực thật. Dùng tài khoản demo; không yêu cầu nhập mật khẩu đang sử dụng ngoài đời và không lưu mật khẩu.
- Tạo/sửa/xóa môn, tìm kiếm, lịch sử và chat mới hoạt động trên dữ liệu demo. Có thể lưu metadata demo không nhạy cảm ở localStorage; token, mật khẩu và nội dung tệp riêng tư không lưu theo cách này.
- Chọn PDF thực sự bằng file picker; app có thể xem tệp cục bộ. Upload và ingestion chỉ mô phỏng theo trạng thái có kiểm soát, hiển thị rõ “Chế độ demo — chưa gửi tới server”. Tệp người dùng chọn giữ trong phiên; sau khi mở lại app có thể cần chọn lại.
- Câu trả lời và citation mẫu chỉ trỏ tới tài liệu demo có nội dung/locator đã chuẩn bị khớp. Không tuyên bố đã đọc hoặc phân tích tài liệu bất kỳ vừa chọn; với tệp đó, báo rõ hỏi đáp thật chưa khả dụng khi chưa nối RAG.
- Có cách tái hiện loading, empty, failed, expired và thiếu bằng chứng bằng fixtures; có nút đặt lại dữ liệu demo trong khu vực phát triển.
- Người xem có thể đi hết luồng mà không cần server, API key hoặc mạng. Tài nguyên demo cốt lõi phải được đóng gói cục bộ.
- Hoàn thành frontend khi layout, tương tác, validation, điều hướng, viewer và trạng thái hoạt động trên app Windows; không đòi login thật, upload server thật hoặc LLM thật.

## 2. Những quyết định đã chốt và còn mở

| Nội dung | Quyết định |
|---|---|
| Sản phẩm | App Windows, giao diện tiếng Việt |
| Điểm vào sau login | Danh sách môn học, không nhảy thẳng vào chat |
| Phạm vi workspace | Một môn học đang chọn; dữ liệu giữa các môn tách biệt |
| Bố cục chính | Nguồn ở trái, Chat ở giữa, Xem nguồn/citation ở phải |
| Tham khảo | NotebookLM về bố cục và tương tác; tên/logo riêng của nhóm |
| Công nghệ nếu chưa có | React + TypeScript + Vite, Electron làm khung desktop |
| Nếu repo đã có khung | Dùng lại khung của nhóm; không tự chuyển framework |
| Trình đọc | PDF viewer hiện có; thử PDF.js nếu cần auth/nhảy trang mà viewer cũ không đáp ứng |
| Tính năng sau MVP | Ghi chú, dark mode, streaming, quiz/audio/mind map |
| Cần để bắt đầu xây UI | Repo/branch frontend, khung Windows hiện có và deadline; chưa cần API |
| Chuẩn bị cho giai đoạn sau | Auth, giới hạn file, locator citation và API thật |

Chưa cần thư viện state toàn cục hoặc thư viện UI lớn. Dùng React state, CSS Grid/Flexbox và API client mỏng; giữ dependency có sẵn của repo khi đủ dùng.

## 3. Bản đồ màn hình và điều hướng

```mermaid
flowchart TD
  START[Mở ứng dụng] --> AUTH{Có phiên hợp lệ?}
  AUTH -->|Không| LOGIN[Đăng nhập]
  LOGIN --> REGISTER[Đăng ký]
  REGISTER --> LOGIN
  AUTH -->|Có| COURSES[Danh sách môn học]
  LOGIN -->|Thành công| COURSES
  COURSES --> CREATE[Tạo môn học]
  CREATE -->|Thành công| COURSES
  COURSES -->|Chọn một môn| WS[Workspace của môn]
  WS --> SOURCES[Nguồn tài liệu]
  WS --> CHAT[Chat và lịch sử]
  CHAT -->|Bấm citation| VIEW[Xem đoạn trích và tài liệu]
  WS -->|Quay lại| COURSES
  COURSES -->|Đăng xuất| LOGIN
  WS -->|Đăng xuất| LOGIN
```

Route dự kiến: `/login`, `/register`, `/courses`, `/courses/:courseId`. Conversation/document được mở trong workspace hiện tại; không tạo cửa sổ rời nếu không cần. Chọn router phù hợp cách shell nạp renderer; với file-based shell có thể dùng hash routing hoặc cơ chế URL đã có.

Quy tắc:

- Màn khôi phục phiên hiển thị loading trước khi quyết định route, tránh lóe dữ liệu cũ.
- Người chưa login không vào được màn courses/workspace; backend vẫn phải kiểm tra quyền thật.
- Course không tồn tại hoặc không có quyền: hiện thông báo và nút về danh sách, không đứng ở màn trống.
- Quay lại danh sách giữ ô tìm kiếm/vị trí cuộn trong cùng phiên khi hợp lý.
- Khi đổi môn, dừng polling/request màn cũ và bỏ qua response muộn; không để câu trả lời môn A xuất hiện trong môn B.
- Mỗi môn giữ draft và nguồn chọn trong bộ nhớ theo course_id; logout xóa toàn bộ trạng thái riêng tư. Lịch sử lâu dài lấy từ server.

## 4. Thiết kế từng màn hình

### S01 — Đăng nhập

Bố cục: thương hiệu nhỏ của app, tiêu đề, email, mật khẩu, nút hiện/ẩn mật khẩu, nút Đăng nhập, liên kết Đăng ký. Có thể dùng phần minh họa giới thiệu ở bên trái khi cửa sổ rộng; không để trang trí lấn form.

Hành vi:

- Validate trường bắt buộc/email; thông báo ngay vị trí nhập phù hợp.
- Enter gửi form khi không composing; disable submit khi đang gửi.
- Login thành công luôn mở danh sách môn học trong luồng thông thường.
- Login sai/mất mạng/hết thời gian đều có thông báo khác nhau và giữ email đã nhập.
- Nếu backend không có refresh/lưu phiên, đóng app sẽ cần login lại; không hiển thị tùy chọn “Ghi nhớ” không hoạt động.
- Chỉ thêm quên mật khẩu khi backend có luồng tương ứng.

Nghiệm thu: chưa đăng nhập không xem được dữ liệu môn; đăng nhập đúng vào courses; logout/đổi tài khoản không thấy lại dữ liệu cũ.

### S02 — Đăng ký

Các trường theo API nhóm: tên người dùng nếu cần, email, mật khẩu, xác nhận mật khẩu. Hiển thị quy tắc mật khẩu đã chốt với backend, không tự đặt yêu cầu khác.

Đăng ký thành công quay về login với thông báo; nếu backend có đăng nhập tự động thì điều chỉnh theo hợp đồng. Có trạng thái email trùng, validation, lỗi mạng và đang gửi. Chưa thêm OAuth/Google Sign-in.

### S03 — Danh sách môn học

```text
┌────────────────────────────────────────────────────────────────────┐
│ RAG Course                                      Tài khoản ▾       │
│ Môn học của tôi                                  [+ Tạo môn học]   │
│ [ Tìm theo tên môn...                  ]         Sắp xếp ▾         │
│                                                                    │
│ ┌──────────────────┐ ┌──────────────────┐ ┌──────────────────┐     │
│ │ Cơ sở dữ liệu  ⋮ │ │ Mạng máy tính ⋮ │ │ Nhập môn AI   ⋮ │     │
│ │ Mô tả ngắn       │ │ Mô tả ngắn       │ │ Mô tả ngắn       │     │
│ │ 4 tài liệu       │ │ 2 tài liệu       │ │ Chưa có tài liệu │     │
│ │ Cập nhật ...     │ │ Cập nhật ...     │ │ Cập nhật ...     │     │
│ └──────────────────┘ └──────────────────┘ └──────────────────┘     │
└────────────────────────────────────────────────────────────────────┘
```

Mỗi thẻ có tên, mô tả ngắn, số tài liệu nếu API cung cấp và thời gian cập nhật. Bấm thẻ mở workspace đúng ID. Menu Sửa/Xóa không kích hoạt sự kiện mở môn. Không hiển thị số tài liệu giả hoặc gọi thêm một API cho từng thẻ chỉ để đếm.

Tạo môn bằng dialog: tên bắt buộc, mô tả tùy chọn; giới hạn theo API. Sau khi tạo thành công, đóng dialog, thêm/refetch thẻ mới và làm nổi bật; người dùng chọn thẻ để vào workspace. Tránh tự đổi route bất ngờ khi đang thao tác danh sách.

Sửa bằng dialog điền sẵn; xóa có tên môn trong câu xác nhận và mô tả tác động theo chính sách backend. Ở bản frontend demo, cập nhật khi service mock trả thành công; kịch bản lỗi giữ dữ liệu và cho thử lại. Khi nối API thật sẽ dùng xác nhận server.

Tìm kiếm có thể lọc local nếu đã tải toàn bộ tập môn nhỏ. Nếu danh sách phân trang, tìm kiếm phải qua server hoặc ghi rõ chỉ lọc trang hiện tại; không khiến người dùng tưởng đã tìm toàn bộ. Sắp xếp mặc định cập nhật gần nhất; chỉ thêm lựa chọn server hỗ trợ hoặc có đủ dữ liệu local.

Trạng thái: skeleton lúc tải; chưa có môn thì nút Tạo môn đầu tiên; không khớp tìm kiếm thì nút xóa bộ lọc; lỗi thì nút tải lại. Form tạo đang có lỗi không bị đóng hoặc mất nội dung.

Nghiệm thu: login → thấy môn của mình → tạo/sửa/xóa → chọn thẻ → mở đúng môn; tìm kiếm rỗng và loading/error được kiểm tra.

### S04 — Workspace môn học kiểu NotebookLM

```text
┌────────────────────────────────────────────────────────────────────┐
│ ← Danh sách môn    Cơ sở dữ liệu        Lịch sử  Chat mới   User ▾   │
├───────────────────┬──────────────────────────┬─────────────────────┤
│ NGUỒN             │ TRÒ CHUYỆN                │ XEM NGUỒN           │
│ [+ Thêm tài liệu] │ Dựa trên 2 nguồn đã chọn  │ Bài giảng 1.pdf     │
│ ☑ Chọn tất cả     │                          │ Trang 7             │
│ ☑ Bài giảng 1.pdf │ Bạn: ...                 │ Đoạn trích ...      │
│ ☑ Bài giảng 2.pdf │ Trợ lý: ... [1] [2]      │ [Mở tài liệu]       │
│ ◌ Bài 3: xử lý    │                          │                     │
│ ⚠ Bài 4: lỗi     │                          │ PDF / locator       │
│                   ├──────────────────────────┤                     │
│                   │ [Nhập câu hỏi...] [Gửi] │                     │
└───────────────────┴──────────────────────────┴─────────────────────┘
```

Thanh trên: nút về danh sách, tên môn, mở lịch sử, tạo chat mới, menu tài khoản. Tên dài được rút gọn có cách xem đầy đủ.

Bố cục rộng: trái khoảng 280px, phải khoảng 340px, giữa linh hoạt. Ba vùng cuộn độc lập khi cần; composer không trôi khỏi tầm nhìn. Khi cửa sổ hẹp hoặc Windows scale cao, vùng xem nguồn thành drawer; tiếp theo cho thu gọn cột nguồn. Không ép chữ nhỏ để giữ ba cột.

Môn mới: trái hiện hướng dẫn thêm tài liệu; giữa giải thích “Thêm tài liệu để bắt đầu hỏi”; phải hướng dẫn “Chọn trích dẫn để xem bằng chứng”. Nút gửi bị khóa với lý do. Không tạo câu trả lời mẫu trông như kết quả RAG thật.

#### S04-A — Nguồn

- Thêm bằng chọn file; kéo thả là tiện ích nếu thời gian cho phép.
- Hàng nguồn: tên, loại/kích thước khi có, trạng thái, checkbox, menu xem/xóa/thử lại nếu API hỗ trợ.
- App kiểm tra nhanh định dạng/kích thước để hỗ trợ người dùng; backend là nơi kiểm tra cuối cùng.
- Phân biệt đang upload với queued/processing trên server; ready mới được chọn để hỏi. Không bịa phần trăm xử lý.
- Poll theo hợp đồng, ví dụ 3–5 giây trong workspace đang dùng và còn nguồn chưa kết thúc; dừng khi rời môn/đăng xuất, refetch khi quay lại.
- Chọn tất cả chỉ tác động nguồn ready. Nguồn mới sẵn sàng không tự thay phạm vi câu hỏi đang chạy. Bộ đếm và danh sách được chọn phải khớp.
- Upload thất bại có thông báo cụ thể; timeout không tự gửi lại file mù. Xóa phải xác nhận và phản ánh deleting nếu server bất đồng bộ.

#### S04-B — Chat

- Tin nhắn phân biệt người dùng/trợ lý; hiện trạng thái đang trả lời và phản hồi lỗi.
- Có câu hỏi gợi ý tĩnh như “Giải thích khái niệm chính trong tài liệu”; chúng đi qua cùng luồng gửi bình thường.
- Enter gửi, Shift+Enter xuống dòng; không gửi trong lúc gõ tiếng Việt/IME composing.
- Chặn câu hỏi rỗng, chưa chọn nguồn, nguồn chưa ready và gửi lặp. Giới hạn độ dài theo API.
- Gửi đúng course/conversation và ảnh chụp tập document_ids tại lúc gửi; client_message_id dùng theo cơ chế backend nếu có.
- Giữ draft khi đổi panel/lỗi mạng; chỉ xóa khi đã có xác nhận server nhận câu hỏi theo hợp đồng.
- Không tự cuộn xuống khi đang đọc tin cũ; có nút quay về tin mới.
- Nội dung được render an toàn, citation lấy từ dữ liệu có cấu trúc; không tự suy diễn source từ tên file trong answer.
- Nếu backend trả thiếu bằng chứng, hiện lời giải thích và không gắn citation giả. Nếu lỗi server, không thay bằng mock âm thầm.
- MVP dùng response JSON; streaming và nút dừng chỉ thêm khi API hỗ trợ. Hủy request UI không có nghĩa server/LLM đã dừng.

#### S04-C — Citation và xem tài liệu

Bấm [n] mở panel phải với tên nguồn, trang hoặc mục/đoạn, excerpt và nút mở tài liệu. Giữ ngữ cảnh chat và cho đóng panel. PDF tới đúng trang backend cung cấp; kiểm tra trang đếm từ đâu. DOCX dùng bản PDF chuyển đổi hoặc định vị mục/đoạn; không bịa số trang.

Có trạng thái tải, lỗi quyền, tệp bị xóa, URL hết hạn và định vị không còn hợp lệ. Nếu không thể mở trang chính xác, báo rõ và vẫn cho xem excerpt có nguồn; không giả vờ đã mở đúng trang. File riêng tư tải qua API auth hoặc URL ký có hạn.

### S05 — Lịch sử hội thoại

Mở bằng nút Lịch sử trong workspace, dưới dạng drawer/dialog. Danh sách theo môn đang chọn, có tiêu đề và thời gian. Bấm phiên sẽ tải đúng messages/citations; chat mới giữ phạm vi môn nhưng có conversation mới theo API.

Không chuyển phiên âm thầm khi đang có request trả lời. Đề xuất MVP khóa chuyển phiên ngắn trong lúc gửi và giải thích; khi lỗi/timeout cho đối soát rồi chuyển. Nếu nhóm cần chạy nền nhiều phiên thì lập riêng tính năng này sau.

Chưa có lịch sử có hướng dẫn bắt đầu chat. Phân trang giữ thứ tự ổn định và không nhân đôi message. Đổi tên/xóa phiên là P1 nếu ngoài API hiện tại.

### S06 — Tài khoản và đăng xuất

Menu nhỏ: tên/email và Đăng xuất. Logout dừng request/polling, xóa token/cache/draft/source selection và file tạm thuộc phiên theo khả năng kiểm soát; quay về login. Không làm trang profile/settings lớn nếu nhóm chưa yêu cầu.

## 5. Bộ trạng thái phải thiết kế trước khi code

| Khu vực | Các trạng thái bắt buộc |
|---|---|
| Phiên | checking, signed-out, signing-in, signed-in, expired |
| Danh sách môn | loading, empty, data, no-search-results, error |
| Dialog môn | idle, invalid, submitting, success, server-error |
| Upload | no-file, validating, sending, accepted, failed, result-unknown |
| Nguồn | queued, processing, ready, failed, deleting theo enum thật của backend |
| Chat | no-ready-source, no-selection, empty, sending, answered, insufficient-evidence, failed, result-unknown |
| Citation | idle, loading, excerpt-ready, document-ready, unavailable/error |
| Lịch sử | loading, empty, data, loading-older, error |

“Result unknown” nghĩa là request timeout nhưng server có thể đã nhận. Frontend đối soát bằng ID/hội thoại/danh sách trước khi gửi lại. Đây là yêu cầu phối hợp, không giả định backend đã có chống trùng.

## 6. Nguyên tắc giao diện Windows

Dùng font hệ thống Segoe UI, tiếng Việt rõ, body khoảng 14–16px; một hệ spacing 4/8/12/16/24. Nền sáng trung tính, surface trắng, một màu hành động chính, trạng thái lỗi rõ. Dùng icon đồng bộ và nhãn cho nút chỉ có icon.

Tab/Shift+Tab đi theo thứ tự đọc; focus hiện rõ; Escape đóng dialog và trả focus. Dialog có focus management. Không chỉ dùng màu để nói lỗi. Test Ctrl+C/copy nội dung bình thường; không chiếm phím tắt Windows tùy tiện.

Kiểm tra ở cửa sổ 1280×800 và 1440×900 làm mốc tham khảo, maximize và resize nhỏ; thử scale 100%, 125%, 150%. Breakpoint dựa trên không gian renderer thực tế, không chỉ kích thước màn hình vật lý. Chưa cần custom title bar hoặc panel kéo giãn phức tạp.

## 7. Hợp đồng dự kiến để tích hợp sau — không chặn frontend

| Nhóm | Dữ liệu/hành vi cần chốt | Frontend dùng ở |
|---|---|---|
| Auth | register/login/me, loại token/cookie, hạn phiên, logout/refresh nếu có | S01, S02, S06 |
| Courses | CRUD, ID, name, description, updated_at, document_count nếu có, search/pagination | S03 |
| Documents | upload multipart, list/status, enum, lỗi, giới hạn, retry/delete | S04-A |
| Nội dung | URL/content có auth, MIME, PDF bytes, locator; DOCX conversion nếu có | S04-C |
| Chat | conversation_id, question, document_ids, client_message_id nếu hỗ trợ; answer/status | S04-B |
| Citations | citation_index, document_id, filename, page/section/paragraph, excerpt | S04-C |
| History | conversation list, messages có citation/status, sort và pagination | S05 |
| Errors | HTTP status + code/message; 401/403/404/413/422/429/timeout | Tất cả |

Tên endpoint theo repo, không đổi backend vì bản kế hoạch. Nếu FastAPI validation có dạng riêng, API client chuẩn hóa một lần. Chốt empty document_ids nghĩa gì; UI mặc định gửi tập ID cụ thể để người dùng biết phạm vi.

Với Electron, nhóm thống nhất renderer origin, auth/CORS, API base URL cho dev/build. Không tắt webSecurity hay bỏ kiểm tra chứng chỉ để chữa lỗi.

Token chỉ lưu bộ nhớ cho MVP nếu không có cơ chế lưu phiên an toàn. Không đặt token trong localStorage hoặc để key LLM/database trong app. Nếu bổ sung ghi nhớ, dùng cơ chế bảo vệ bởi hệ điều hành đã được nhóm thống nhất.

Shell nếu phải tạo: nodeIntegration false, contextIsolation true, sandbox bật; chỉ bridge native nhỏ có kiểm tra đầu vào khi thật cần. Không mở tùy ý URL từ câu trả lời hoặc cấp quyền shell/filesystem cho renderer. Dùng title bar hệ điều hành trước.

## 8. Chế độ triển khai chính: service mock, không phụ thuộc API

Tạo fixtures theo hợp đồng: ít nhất hai môn, một môn rỗng, nguồn ready/processing/failed, phiên chat có citation, trường hợp thiếu bằng chứng và hết phiên. Giữ mock ở lớp service; màn hình không biết mock hay API thật.

Mock là nguồn dữ liệu chính của bản giao diện hiện tại; phải ghi rõ chế độ demo UI. Dùng cùng kiểu dữ liệu và chữ ký service cho bản mock và bản API sau này. Khi chuyển sang backend vẫn phải làm adapter và kiểm thử hợp đồng; không hứa chỉ đổi một cấu hình là tự tích hợp được. Không dựng backend thay cho phần của nhóm.

Cache/query key có tài khoản + course + conversation khi phù hợp. Mọi response muộn phải được đối chiếu phạm vi; logout và đổi tài khoản xóa dữ liệu cũ. Trạng thái chọn nguồn/draft không dùng một biến global chung cho mọi môn.

## 9. Tổ chức mã dự kiến

```text
src/
  app/            điều hướng, auth guard, providers
  components/     Button, Input, Dialog, ScreenState
  features/
    auth/         login, register, session menu
    courses/      course list, card, course form
    documents/    source list, upload, status, viewer
    chat/         message list, composer, citations, history
  lib/            API client, shared types và errors
  styles/         tokens.css, global.css
  mocks/          fixtures/services giả lập
```

Tận dụng thư viện/cấu trúc repo hiện có. Chỉ thêm dependency khi một nhu cầu cụ thể không được nền tảng hoặc thư viện sẵn có đáp ứng. Không tạo trước file trống cho audio/quiz hoặc framework plugin riêng.

## 10. Lộ trình triển khai

Khoảng 12 ngày làm việc, 4–5 giờ tập trung/ngày. Đây là ước lượng, chưa phải deadline nhóm. Checklist task có tổng giờ riêng; chừa khoảng 10 giờ cho tích hợp/PDF/shell. API chưa có không ảnh hưởng lịch frontend; học framework hoặc sửa khung Windows hiện có có thể làm lịch kéo dài.

| Ngày | Đầu ra chính |
|---|---|
| 1 | Chạy repo/shell Windows; định nghĩa mock types; thử viewer PDF cục bộ sớm |
| 2 | Wireframe đủ login → courses → workspace; theme và navigation |
| 3 | Login/register/logout và guard; kiểm tra phiên |
| 4 | Danh sách môn: thẻ, empty/error, tìm kiếm/sort theo API |
| 5 | Dialog tạo/sửa/xóa; chọn môn và điều hướng đúng workspace |
| 6 | Cột nguồn, picker/upload, trạng thái tài liệu |
| 7 | Chọn/xóa nguồn, polling và luồng lỗi; tích hợp upload mô phỏng |
| 8 | Chat/composer có mock, tạo phiên và trạng thái pending/error |
| 9 | Chat mock, citation mẫu, panel PDF đúng trang |
| 10 | Lịch sử, back navigation, draft và phục hồi sau lỗi/đổi môn |
| 11 | Test hành vi, bàn phím, IME, DPI/resize, sửa lỗi |
| 12 | Demo qua shell Windows, README và bàn giao frontend |

Checkpoint A: login demo → courses chạy được. B: courses → nguồn và mô phỏng upload/status. C: chat mẫu → citation → tài liệu demo đúng trang. D: lịch sử/đổi môn/đổi tài khoản demo không lẫn dữ liệu. E: nghiệm thu Windows không cần server.

Phần packaging cuối dùng cấu hình shell có sẵn hoặc phối hợp người phụ trách; không mặc định bạn phải phát hành/cấp chứng thư ký app.

## 11. Kiểm thử và tiêu chí nghiệm thu

| Ca kiểm tra | Mong đợi |
|---|---|
| Chưa login mở workspace | Về login; không lóe dữ liệu cũ |
| Login đúng/sai, đăng ký email trùng | Route đúng và lỗi rõ ràng |
| Môn học trống / không có kết quả tìm kiếm | Hai trạng thái khác nhau, có hành động phù hợp |
| Tạo/sửa/xóa môn | Card và route đúng; hủy dialog không đổi dữ liệu |
| Chọn môn A rồi môn B | Nguồn, chat, draft và citation đúng môn; response cũ không ghi đè |
| Upload file hợp lệ/quá lớn/sai loại | Thông báo đúng; chỉ nguồn server báo ready được chọn |
| App rời workspace lúc ingestion | Poll cũ dừng, quay lại lấy trạng thái mới |
| Chọn tất cả/bỏ hết | Bộ đếm đúng; bỏ hết khóa gửi có lý do |
| Gõ tiếng Việt và Shift+Enter | Không gửi sớm trong composition, xuống dòng đúng |
| Gửi hai lần / timeout | UI chặn lặp; đối soát server trước thử lại |
| Câu trả lời có/thiếu bằng chứng | Hiện đúng trạng thái backend; không tạo citation giả |
| Citation nhiều nguồn, tệp bị xóa | Đúng file/trang hoặc báo không còn truy cập được |
| Mở lại phiên chat | Message và citation giữ thứ tự, không trùng |
| Logout rồi login tài khoản khác | Không thấy cache, draft hoặc tài liệu tài khoản trước |
| Keyboard/resize/DPI | Đủ thao tác, focus thấy được, composer không bị che |
| Nội dung HTML/link không tin cậy | Không thực thi hoặc mở quyền native tùy ý |

Tự động hóa các hành vi có rủi ro: auth guard, form, source selection, đổi môn khi request đang chạy, gửi trùng, citation locator và cache logout. Chạy typecheck/lint/test theo repo, kèm smoke test trong Electron/khung Windows thật. Browser test renderer không thay thế thử app đóng gói.

Frontend hoàn thành khi các màn trên dùng được, các luồng chính chạy bằng mock không phụ thuộc server, chế độ demo được ghi rõ, các kiểm tra liên quan qua và người khác chạy được theo README. Chất lượng câu trả lời và tính đúng của quyền backend cần nhóm RAG/backend kiểm thử riêng.

## 12. Demo và bàn giao

Demo 5–7 phút: login demo → danh sách môn → tạo/chọn môn → chọn PDF và xem mô phỏng trạng thái → mở môn chứa tài liệu demo → chọn nguồn demo → hỏi câu mẫu → citation/PDF → lịch sử → về danh sách → mở môn khác. Thêm ca lỗi mô phỏng hoặc thiếu bằng chứng. Có bộ dữ liệu cục bộ và nút reset; không cần server.

Bàn giao: mã frontend/branch đúng repo, README dev/build, biến môi trường mẫu không chứa secrets, cấu hình mock/API, checklist nghiệm thu, ảnh hoặc video demo và danh sách API/blocker. Không trình bày dữ liệu mock như kết quả RAG thật.

## 13. Phạm vi giai đoạn sau

P1 khi MVP ổn và có API: lưu ghi chú từ câu trả lời, đổi tên/xóa hội thoại, streaming, dark mode, kéo giãn panel. P2: audio overview, quiz, flashcard, mind map, chia sẻ. Không thêm chức năng chỉ để giao diện nhìn giống NotebookLM hơn trong khi nút chưa dùng được.

Giai đoạn nối API sẽ lập riêng sau khi frontend được nghiệm thu; hiện không tính là blocker. Các hành vi server mô tả ở trên dùng để thiết kế trạng thái và hợp đồng giả lập, không được trình bày như khả năng bảo mật/RAG đã thực hiện.

Danh sách task có đầu ra và bước kiểm tra: [todo.md](todo.md).

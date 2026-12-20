# Học tiếng Trung – Luyện TOCFL

Ứng dụng web hỗ trợ học từ vựng tiếng Trung phồn thể và luyện tập theo định hướng TOCFL. Giao diện tiếng Việt, ưu tiên trải nghiệm đơn giản trên máy tính và điện thoại.

**Ứng dụng:** https://votand6.github.io/hoc-tieng-trung/  
**Mã nguồn:** https://github.com/votand6/hoc-tieng-trung

## Tính năng

### Từ vựng
- Tải danh sách từ từ file `tu-vung-TOCFL.csv`.
- Tìm kiếm theo chữ Hán, pinyin hoặc nghĩa.
- Lọc theo chủ đề, cấp độ và trạng thái ghi nhớ.
- Thêm từ thủ công hoặc nhập danh sách dạng văn bản.

### Luyện tập
- **Flashcard:** lật thẻ để xem pinyin, nghĩa và ví dụ; tự đánh dấu đã thuộc hoặc chưa thuộc.
- **Trắc nghiệm:** chọn nghĩa hoặc đáp án phù hợp.
- **Gõ chữ Hán:** nhập chữ phồn thể dựa trên nghĩa tiếng Việt, có gợi ý theo từng bước.
- **Nghe chọn:** nghe phát âm tiếng Trung rồi chọn đáp án.
- Có thể đặt thời gian cho mỗi câu ở những chế độ có hỗ trợ.

### Ôn tập ngắt quãng và tiến độ
- Lịch ôn được điều chỉnh theo kết quả trả lời.
- Từ trả lời sai được ưu tiên đưa trở lại lịch ôn sớm.
- Theo dõi số từ đã thuộc và lịch sử luyện tập.

### AI học tập
Khi kết nối backend, ứng dụng có thể yêu cầu tạo:
- Bài đọc và câu hỏi đọc hiểu.
- Bài nghe dạng hội thoại/văn bản và câu hỏi.
- Bộ câu hỏi trắc nghiệm độc lập.
- Mini đề luyện tổng hợp.

Có thể tùy chỉnh cấp độ, chủ đề, độ dài, số câu, dạng câu hỏi, phạm vi từ vựng và hướng dẫn bổ sung. Nội dung AI tạo ra là tài liệu luyện tập tham khảo, không phải đề thi TOCFL chính thức.

## Phím tắt trên máy tính

| Phím | Tác vụ |
|---|---|
| `1–4` | Chọn đáp án trong câu hỏi trắc nghiệm/nghe chọn |
| `Enter` | Lật flashcard; kiểm tra câu gõ chữ Hán; hoặc sang câu tiếp theo sau khi trả lời sai |
| `Space` | Lật flashcard |
| `← / →` | Lùi hoặc chuyển flashcard |
| `1 / 2` | Đánh dấu flashcard chưa thuộc / đã thuộc (sau khi lật thẻ) |
| `S` | Phát âm từ hiện tại |
| `H` | Mở gợi ý trong chế độ gõ chữ Hán |
| `Esc` | Thoát phiên luyện tập (có xác nhận) |

Phím tắt không can thiệp khi đang nhập nội dung vào ô văn bản, ngoại trừ `Enter` để kiểm tra câu trả lời trong ô gõ chữ Hán.

## Chạy ứng dụng

### Cách nhanh: GitHub Pages
Mở đường dẫn ứng dụng ở đầu README. Trình duyệt tải giao diện và file từ vựng CSV trực tiếp từ GitHub Pages.

### Chạy trên máy tính
Do ứng dụng tải CSV bằng `fetch()`, hãy chạy qua máy chủ web cục bộ thay vì mở trực tiếp file `index.html`.

Ví dụ với Python:

```bash
python -m http.server 8000
```

Sau đó mở http://localhost:8000.

## Cấu trúc repository

```text
.
├── index.html             # Cấu trúc trang và logic ứng dụng
├── style.css              # Toàn bộ giao diện, responsive và theme sáng/tối\n├── scripts/\n│   └── check-contrast.cjs # Kiểm tra tương phản các token màu
├── tu-vung-TOCFL.csv      # Dữ liệu từ vựng
├── worker.js              # Backend Cloudflare Workers
├── wrangler.toml          # Cấu hình triển khai Worker
└── AI_BACKEND_SETUP.md    # Hướng dẫn cấu hình backend AI
```

## Kiểm tra tương phản màu\n\nChạy `node scripts/check-contrast.cjs` để tính tỷ lệ tương phản của các cặp chữ/nền và hai đầu gradient chính. Script chỉ phục vụ kiểm tra phát triển, không tham gia build hay chạy ứng dụng.\n\n## Cấu hình AI backend

Các chức năng AI cần backend riêng. Không đặt thông tin bí mật hoặc API key trong `index.html`, `style.css` hay file CSV.

Backend hiện được viết cho **Cloudflare Workers AI**, dùng binding `AI` và model `@cf/zai-org/glm-4.7-flash`.

1. Tạo Cloudflare Worker và triển khai nội dung `worker.js`.
2. Bật Workers AI và thêm binding có tên `AI` cho Worker theo cấu hình Cloudflare.
3. Kiểm tra endpoint:

   ```
   GET https://TEN-WORKER.workers.dev/api/health
   ```

   Phản hồi cần có `ok: true` và `configured: true`.
4. Trong ứng dụng, mở mục **AI học tập**, nhập URL Worker và kiểm tra kết nối.

Các endpoint được hỗ trợ:

| Phương thức | Endpoint | Chức năng |
|---|---|---|
| GET | `/api/health` | Kiểm tra backend |
| POST | `/api/generate/reading` | Tạo bài đọc |
| POST | `/api/generate/listening` | Tạo bài nghe |
| POST | `/api/generate/quiz` | Tạo bộ câu hỏi |
| POST | `/api/generate/exam` | Tạo mini đề tổng hợp |

Xem [AI_BACKEND_SETUP.md](./AI_BACKEND_SETUP.md) để biết cấu hình và ví dụ request/response chi tiết.

## Định dạng dữ liệu từ vựng

Mỗi dòng có thể dùng dấu gạch đứng `|` hoặc tab, theo thứ tự:

```text
Từ tiếng Trung | Pinyin | Loại từ | Nghĩa tiếng Việt | Ví dụ | Ghi chú | Chủ đề | Cấp độ
```

Ví dụ:

```text
機車 | jīchē | danh từ | xe máy | 我騎機車去學校。 | | 交通 | A1
```

Nên dùng chữ phồn thể Đài Loan để phù hợp mục tiêu học tập của ứng dụng.

## Giao diện sáng/tối\n\n- Giao diện mặc định tự theo chế độ sáng/tối của hệ điều hành.\n- Nút ở cuối thanh điều hướng cho phép chọn thủ công; lựa chọn được lưu trong `localStorage` bằng key `cn_theme` (`light` hoặc `dark`).\n- Chọn lại theo hệ điều hành bằng cách xóa giá trị `cn_theme` trong localStorage.\n\n## Lưu trữ dữ liệu và quyền riêng tư

- Từ vựng đã nhập, trạng thái học và lịch sử luyện tập được lưu trong `localStorage` của trình duyệt trên thiết bị hiện tại.
- Dữ liệu này không tự đồng bộ giữa các trình duyệt hoặc thiết bị.
- Backend AI nhận nội dung yêu cầu và danh sách từ vựng được gửi lên để tạo học liệu.
- Không nhập thông tin cá nhân nhạy cảm vào phần yêu cầu AI.

## Ghi chú

- Phát âm sử dụng Web Speech API của trình duyệt; giọng đọc và chất lượng phát âm tùy thuộc thiết bị, hệ điều hành và giọng tiếng Trung được cài đặt.
- Backend công khai cần có giới hạn tần suất và biện pháp chống lạm dụng phù hợp trước khi mở rộng sử dụng.
- Hạn mức Workers AI phụ thuộc gói Cloudflare và chính sách hiện hành.

## Đóng góp

Có thể tạo Issue để báo lỗi hoặc đề xuất tính năng. Khi gửi thay đổi, vui lòng giữ dữ liệu từ vựng, logic ôn tập và trải nghiệm trên điện thoại hoạt động ổn định.

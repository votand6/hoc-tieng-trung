# Học tiếng Trung – Luyện TOCFL

Ứng dụng web học tiếng Trung phồn thể theo ngữ cảnh Đài Loan, giao diện tiếng Việt. Ứng dụng kết hợp kho từ vựng cá nhân, luyện tập, ôn tập ngắt quãng và học liệu do AI tạo theo định hướng TOCFL.

- **Ứng dụng:** https://votand6.github.io/hoc-tieng-trung/
- **Mã nguồn:** https://github.com/votand6/hoc-tieng-trung

## Tính năng

### 1. Kho từ vựng
- Nhập từ thủ công hoặc tải dữ liệu từ `tu-vung-TOCFL.csv`.
- Hỗ trợ dữ liệu phân cách bằng dấu `|` hoặc tab.
- Tìm kiếm chữ Hán, pinyin và nghĩa tiếng Việt.
- Lọc theo chủ đề, cấp độ và trạng thái ghi nhớ.
- Lưu trạng thái từ đã thuộc trên trình duyệt.

### 2. Luyện tập
- **Flashcard:** lật thẻ để xem pinyin, nghĩa và ví dụ.
- **Trắc nghiệm:** chọn nghĩa hoặc đáp án phù hợp.
- **Gõ chữ Hán:** nhập chữ phồn thể từ nghĩa tiếng Việt, có gợi ý.
- **Nghe chọn:** nghe phát âm từ vựng rồi chọn nghĩa.
- Có bộ đếm thời gian tùy chọn cho các chế độ hỗ trợ.

### 3. Ôn tập và thống kê
- Lịch ôn ngắt quãng lưu mốc `last` và `due` dưới dạng ISO-8601 UTC; vẫn đọc được mốc thời gian số từ dữ liệu cũ.
- Câu trả lời sai được lên lịch ôn sớm hơn.
- Thống kê streak ngày học và số từ đã đến hạn ôn hôm nay (ngày học được tính theo UTC để không đổi khi thay múi giờ).
- Theo dõi số từ đã ghi nhớ và lịch sử luyện tập.

### 4. AI học tập
AI Studio có bốn dạng nội dung:
- **Bài đọc:** đoạn đọc và câu hỏi đọc hiểu.
- **Bài nghe:** lời thoại và câu hỏi nghe hiểu.
- **Trắc nghiệm:** câu hỏi ngôn ngữ độc lập.
- **Đề tổng hợp:** kết hợp nghe, đọc và ngôn ngữ.

Bài đã lưu được đưa vào **Bài tập**, nơi có thể xem trước, làm lại, lọc kho câu hỏi, tạo đề ngẫu nhiên từ nội dung đã lưu và xem lịch sử làm bài.

Trong phiên làm bài tập trung:
- Đáp án không hiện trong lúc đang làm.
- Có thể chuyển câu, đánh dấu câu và nộp bài.
- Sau khi nộp, phần kết quả hiển thị lựa chọn của người học, đáp án đúng và giải thích nếu dữ liệu AI có cung cấp.
- Bản dịch/giải thích có thể bật hoặc tắt ở màn hình kết quả.

**Lưu ý về bài nghe:** backend hiện tạo lời thoại dạng văn bản (không tạo tệp MP3/WAV). Trình duyệt đọc lời thoại bằng Web Speech API. Ứng dụng ưu tiên giọng `zh-TW`; nếu thiết bị không có, sẽ thử giọng tiếng Trung phồn thể hoặc Mandarin khác và thông báo tên giọng thay thế. Nếu không tìm thấy bất kỳ giọng tiếng Trung nào, trình phát sẽ báo rõ cách khắc phục thay vì im lặng. Danh sách giọng trên một số thiết bị có thể tải chậm, nên ứng dụng chờ một khoảng ngắn để trình duyệt cung cấp danh sách giọng. Nếu không nghe được, hãy thử Chrome/Edge mới nhất, kiểm tra âm lượng và cài giọng đọc tiếng Trung trong cài đặt hệ điều hành. Thanh tua là ước lượng theo văn bản, không phải thời gian của một tệp âm thanh thật.

Nội dung do AI tạo là tài liệu luyện tập tham khảo, không phải đề thi TOCFL chính thức.

## Phím tắt

| Phím | Tác vụ |
|---|---|
| `1–4` | Chọn đáp án trong phiên trắc nghiệm/nghe chọn |
| `Enter` | Kiểm tra chữ Hán hoặc chuyển câu sau khi đã trả lời sai |
| `Space` | Lật flashcard |
| `← / →` | Chuyển flashcard |
| `1 / 2` | Đánh dấu flashcard chưa thuộc / đã thuộc (sau khi lật) |
| `S` | Phát âm từ hiện tại trong chế độ luyện từ |
| `H` | Mở gợi ý trong chế độ gõ chữ Hán |
| `Esc` | Thoát phiên luyện tập (có xác nhận) |
| `A–D` | Chọn đáp án trong phiên AI tập trung |
| `← / →`, `Enter` | Di chuyển câu trong phiên AI |
| `F` | Đánh dấu/bỏ đánh dấu câu trong phiên AI |

Phím tắt không can thiệp khi con trỏ đang ở ô nhập liệu.

## Sử dụng ứng dụng

### GitHub Pages
Mở liên kết ứng dụng ở đầu README. Trang sẽ tải giao diện và CSV từ GitHub Pages.

### Chạy cục bộ
Không mở trực tiếp `index.html` bằng `file://`, vì trình duyệt có thể chặn việc tải CSV bằng `fetch()`. Chạy máy chủ web cục bộ:

```bash
python -m http.server 8000
```

Sau đó truy cập http://localhost:8000.

Không cần framework, package manager, build step hoặc bundler. Các tệp trong `js/` được nạp bằng script cổ điển theo thứ tự trong `index.html` để giữ tương thích với hệ thống biến/hàm dùng chung hiện tại; không đổi sang `type="module"` nếu chưa chuyển toàn bộ API dùng chung sang module exports/imports.

## Cấu trúc repository

```text
.
├── index.html                 # Khung trang và thứ tự nạp JavaScript
├── style.css                  # Giao diện responsive, theme sáng/tối
├── js/
│   ├── voice.js                # Web Speech API, chọn giọng zh-TW và cảnh báo thiếu giọng
│   ├── data.js                 # Dữ liệu từ vựng, tiện ích và cấu trúc render
│   ├── app.js                  # Điều hướng, render trang và giao diện chung
│   ├── srs.js                  # Lập lịch ôn tập ngắt quãng
│   ├── practice.js             # Flashcard, trắc nghiệm và các chế độ luyện tập
│   └── ai.js                   # AI Studio, kho bài, phiên làm bài và lịch sử
├── tu-vung-TOCFL.csv           # Dữ liệu từ vựng
├── worker.js                  # Cloudflare Worker tạo học liệu AI
├── wrangler.toml               # Cấu hình triển khai Worker
├── AI_BACKEND_SETUP.md         # Hướng dẫn cấu hình backend
└── scripts/
    └── check-contrast.cjs      # Kiểm tra tương phản màu
```

## Giao diện giấy note

Giao diện dùng hệ thiết kế giấy note ấm, với nền giấy kẻ ngang, thẻ vàng/kem/hồng/xanh sage, băng dính trang trí, nhãn và con dấu. Font giao diện là **Inter**; chữ Hán dùng **Noto Serif SC** (có fallback Noto Serif TC và font serif hệ thống).

Các design token được gom ở đầu phần Paper Notes trong `style.css`: màu nền/giấy, note pastel, chữ, viền, màu trạng thái, bóng đổ và font. Dark mode chuyển sang bảng màu nâu ấm. Các thẻ AI và màn làm bài tập trung giữ nền giấy phẳng, ít trang trí để không gây xao nhãng.

Pinyin được tách theo âm tiết và tô màu dựa trên dấu thanh hoặc số thanh:
- Thanh 1: đỏ son
- Thanh 2: xanh mực
- Thanh 3: xanh rêu
- Thanh 4: tím mận
- Thanh nhẹ: màu chữ phụ

Trên màn hình nhỏ, các góc nghiêng được tắt và băng dính được thu gọn. Giao diện cũng tôn trọng `prefers-reduced-motion`.

## AI backend

AI Studio dùng Cloudflare Worker cố định tại `https://raspy-grass-d0ee.votand6.workers.dev`. Frontend tự gắn URL này (ô URL chỉ đọc, không lấy URL tùy ý từ trình duyệt). Backend chỉ dùng **Cloudflare Workers AI** qua binding `AI`, model `@cf/zai-org/glm-4.7-flash`; không có API dự phòng.

### Triển khai
1. Tạo hoặc mở Cloudflare Worker.
2. Triển khai nội dung `worker.js`.
3. Trong Worker Settings → Bindings, thêm Workers AI binding tên chính xác là `AI`.
4. Deploy lại Worker.
5. Mở AI học tập trong ứng dụng. URL Worker đã được điền cố định; chọn **Kiểm tra kết nối**.

Kiểm tra trực tiếp bằng:

```text
GET https://raspy-grass-d0ee.votand6.workers.dev/api/health
```

Phản hồi thành công cần có `ok: true`, `configured: true`, `provider: "Cloudflare Workers AI"` và `fallback: false`.

### Endpoint

| Phương thức | Endpoint | Chức năng |
|---|---|---|
| GET | `/api/health` | Kiểm tra Worker và binding AI |
| POST | `/api/generate/reading` | Tạo bài đọc |
| POST | `/api/generate/listening` | Tạo bài nghe dạng lời thoại |
| POST | `/api/generate/quiz` | Tạo câu hỏi độc lập |
| POST | `/api/generate/exam` | Tạo đề tổng hợp |

Worker nhận cấp độ, chủ đề, hướng dẫn và danh sách từ vựng. Phạm vi dữ liệu từ vựng trên giao diện ánh xạ như sau:

| Lựa chọn | Giá trị cột cấp độ trong CSV |
|---|---|
| `1` | `Novice 1` |
| `2` | `Novice 2` |
| `A1` | `Level 1` |
| `A2` | `Level 2` |
| `B1` | `Level 3` |
| `B2` | `Level 4` |

Thiết lập mặc định trên giao diện: bài đọc 5 câu (dạng cụ thể có thể quy định số câu riêng), bài nghe 7 audio/7 câu (có thể chọn 1, 3, 5, 7 hoặc 10), trắc nghiệm 10 câu và đề tổng hợp 20 câu (5 nghe, 5 đọc, 10 ngôn ngữ). Gọi trực tiếp endpoint nghe mà không gửi `questionCount` thì Worker tạo 1 audio. Đây là cấu trúc luyện tập của ứng dụng, không phải đề thi chính thức.

Xem [AI_BACKEND_SETUP.md](./AI_BACKEND_SETUP.md) để biết thêm ví dụ request/response và hướng dẫn triển khai.

## Định dạng CSV từ vựng

Mỗi dòng gồm các cột theo thứ tự:

```text
Từ tiếng Trung | Pinyin | Loại từ | Nghĩa tiếng Việt | Ví dụ | Ghi chú | Chủ đề | Cấp độ
```

Ví dụ:

```text
機車 | jīchē | danh từ | xe máy | 我騎機車去學校。 | | 交通 | Level 1
```

Nên dùng chữ phồn thể Đài Loan. Cột cấp độ cần khớp chính xác với các giá trị được ánh xạ ở bảng trên để AI lấy đúng nhóm từ.

## Lưu trữ và quyền riêng tư

Ứng dụng lưu dữ liệu học tập trong `localStorage` của trình duyệt hiện tại, không tự đồng bộ giữa thiết bị hoặc trình duyệt.

Một số khóa lưu trữ chính:

- `cn_w`: từ vựng và trạng thái ôn tập.
- `cn_h`: lịch sử luyện từ.
- `cn_study_days`: các ngày có hoạt động học, lưu theo ngày UTC để tính streak.
- `cn_cfg`: thiết lập luyện tập.
- `cn_theme`: giao diện sáng/tối.
- `cn_worker_url`: URL Cloudflare Worker.
- `cn_ai_saved`: bài AI đã lưu.
- `cn_ai_attempts`: lịch sử làm bài AI.
- `cn_ai_scope`: phạm vi từ vựng AI đã chọn.

Backend nhận yêu cầu tạo bài và danh sách từ vựng được gửi từ trình duyệt. Không nhập thông tin cá nhân nhạy cảm vào phần hướng dẫn AI.

Không đưa API key hoặc thông tin bí mật vào `index.html`, `style.css`, CSV hay repository công khai. Worker chỉ dùng binding Workers AI tên `AI`; không cần API key cho model và frontend không chứa khóa bí mật. `OPENROUTER_API_KEY` không còn được code sử dụng; nếu secret này từng được thêm vào Cloudflare Worker, có thể xóa trong Settings → Variables and Secrets.

## Kiểm tra mã nguồn

- Kiểm tra cú pháp JavaScript trong `index.html` trước khi cập nhật.
- Kiểm tra cú pháp Worker trước khi triển khai.
- Chạy kiểm tra tương phản bằng:

```bash
node scripts/check-contrast.cjs
```

Các kiểm tra tĩnh không thay thế cho việc thử trực tiếp trên trình duyệt. Sau khi thay đổi, nên kiểm tra các luồng: tải CSV, luyện từ, tạo/lưu bài AI, xem bài, làm/nộp bài, xem lịch sử và phát lời thoại nghe.

## Đóng góp

Tạo Issue để báo lỗi hoặc đề xuất tính năng. Khi thay đổi mã nguồn, cần giữ tương thích dữ liệu `localStorage`, khả năng chạy trên GitHub Pages và trải nghiệm trên điện thoại.

# Cloudflare D1 — kho đề chung

Tính năng này lưu **đề dùng chung** trong Cloudflare D1. Đề cá nhân và lịch sử làm bài vẫn nằm riêng trong `localStorage` của từng trình duyệt.

## 1. Tạo database D1

1. Mở Cloudflare Dashboard → **Storage & databases → D1 SQL Database**.
2. Chọn **Create database**, đặt tên chính xác: `hoc-tieng-trung`.
3. Sao chép **Database ID** của database vừa tạo.
4. Mở `wrangler.toml`, thay `REPLACE_WITH_D1_DATABASE_ID` bằng Database ID thật.

Không commit Database ID nhầm sang database khác; đây là cấu hình định danh database, không phải secret.

## 2. Tạo bảng

Mở database trong Cloudflare Dashboard → **Console** và chạy nội dung file `migrations/0001_init.sql`.

Có thể dùng Wrangler CLI thay cho Dashboard:

```bash
npx wrangler d1 execute hoc-tieng-trung --remote --file=migrations/0001_init.sql
```

## 3. Tạo admin secret

Trong Worker `hoc-tieng-trung-ai` → **Settings → Variables and Secrets**, tạo secret:

- Name: `ADMIN_KEY`
- Value: một chuỗi ngẫu nhiên dài, khó đoán (khuyến nghị tối thiểu 32 ký tự).

Hoặc dùng Wrangler CLI:

```bash
npx wrangler secret put ADMIN_KEY
```

Không ghi giá trị này vào `worker.js`, `wrangler.toml`, GitHub, hoặc gửi trong tin nhắn công khai.

## 4. Deploy Worker

Sau khi đã điền Database ID và tạo secret:

```bash
npx wrangler deploy
```

Nếu mày deploy Worker bằng Dashboard thay vì Wrangler, hãy thêm D1 binding có:
- Variable name: `DB`
- D1 database: `hoc-tieng-trung`

## 5. Kiểm tra API

Thay `WORKER_URL` bằng URL Worker thực tế:

```bash
curl "WORKER_URL/api/health"
curl "WORKER_URL/api/decks"
```

- `GET /api/decks`: công khai, chỉ trả metadata và hỗ trợ `limit` / `offset`.
- `GET /api/decks/:id`: công khai, trả nội dung một đề.
- `POST /api/decks`: cần header `X-Admin-Key`.
- `DELETE /api/decks/:id`: cần header `X-Admin-Key`.

Frontend hỏi admin key khi đăng đề. Key được giữ trong `sessionStorage` của phiên trình duyệt hiện tại, không ghi vào mã nguồn hoặc `localStorage`. Nếu key sai, app xóa key phiên để có thể nhập lại.

## 6. Dữ liệu người học

- Đề cá nhân: `cn_ai_saved` trong localStorage.
- Lịch sử làm bài: `cn_ai_attempts` trong localStorage.
- Đề chung: Cloudflare D1.
- Không có dữ liệu cá nhân hoặc lịch sử làm bài nào được gửi lên D1 trong thay đổi này.

## 7. Giới hạn hiện tại

- Danh sách đề tải tối đa 50 mục mỗi lượt; nút **Tải thêm đề** lấy trang kế tiếp.
- Giao diện hiện hỗ trợ xem và làm đề chung; chưa có nút xóa đề chung.
- Cần cấu hình D1 binding và secret trước khi API kho đề hoạt động. Nếu chưa cấu hình, các tính năng đề cá nhân hiện có vẫn được giữ nguyên.

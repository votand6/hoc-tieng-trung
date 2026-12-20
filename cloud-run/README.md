# Cloud Run backend — Học tiếng Trung

Backend Node.js dùng Gemini Interactions API, tương thích với frontend hiện tại:
- GET /api/health
- POST /api/generate/reading
- POST /api/generate/listening
- POST /api/generate/quiz
- POST /api/generate/exam

## Deploy
1. Tạo Google Cloud project và bật Cloud Run.
2. Deploy thư mục này dưới dạng container lên Cloud Run.
3. Chọn region `asia-southeast1` (Singapore).
4. Cấu hình secret/environment variable `GEMINI_API_KEY` trong Cloud Run; không ghi API key vào GitHub.
5. Đặt `GEMINI_MODEL` là `gemini-3.5-flash-lite` nếu muốn đổi model sau này.
6. Sau khi deploy, lấy URL dạng `https://....run.app`; nhập URL đó vào ô URL backend trong ứng dụng. URL phải giữ nguyên các endpoint `/api/...`.

## Chi phí
Cloud Run có mức miễn phí hàng tháng nhưng cần Cloud Billing account. Vượt hạn mức miễn phí có thể phát sinh phí. Nên bật budget alert và giới hạn mức sử dụng. Người quản lý thanh toán/người lớn cần thực hiện phần thiết lập billing.

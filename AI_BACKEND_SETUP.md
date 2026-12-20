# Backend AI cho Học tiếng Trung

Backend sử dụng **Cloudflare Workers AI**. Frontend gọi Worker; không đặt API key trong `index.html`.

## Triển khai Worker

1. Mở Cloudflare Dashboard → Workers & Pages → chọn Worker của dự án.
2. Dán nội dung `worker.js` trong repository vào trình chỉnh sửa và Deploy.
3. Mở Settings → Bindings → Add binding → AI.
4. Đặt biến binding đúng tên **AI** (chữ hoa), lưu và Deploy lại nếu Cloudflare yêu cầu.

Worker hiện gọi model `@cf/zai-org/glm-4.7-flash` qua `env.AI.run()`. Không cần Gemini API key hay secret riêng.

## Kiểm tra

Mở:

```
https://TEN-WORKER.workers.dev/api/health
```

Kết quả mong đợi có `ok: true`, `configured: true` và provider là Cloudflare Workers AI.

## Bốn API tạo học liệu

- `POST /api/generate/reading` — bài đọc và câu hỏi đọc hiểu.
- `POST /api/generate/listening` — lời thoại nghe, pinyin, bản dịch và câu hỏi.
- `POST /api/generate/quiz` — bộ câu hỏi trắc nghiệm độc lập.
- `POST /api/generate/exam` — mini đề tổng hợp nghe, đọc và ngôn ngữ.

Ví dụ request:

```json
{
  "level": "TOCFL A1",
  "topic": "交通",
  "length": "150-250 chữ",
  "questionCount": 10,
  "questionType": "Chọn từ phù hợp để hoàn thành câu",
  "vocabularyMode": "strict",
  "instructions": "Ưu tiên từ Bài 1-15, dùng phồn thể Đài Loan.",
  "vocabulary": [
    {
      "word": "機車",
      "pinyin": "jīchē",
      "meaning": "xe máy",
      "example": "我騎機車去學校。"
    }
  ]
}
```

Response có dạng `{ ok, type, result, meta }`; nội dung nằm trong `result`.

## Lưu bài

Frontend lưu bài đã tạo vào `localStorage` trên trình duyệt, bằng khóa `cn_ai_saved`. Người dùng có thể lọc theo bốn loại, mở lại và xóa bài. Dữ liệu này chỉ có trên trình duyệt/thiết bị hiện tại; xóa dữ liệu trang web hoặc đổi thiết bị sẽ không đồng bộ bài đã lưu.

## Lưu ý

- Hạn mức Workers AI phụ thuộc gói và chính sách Cloudflare tại thời điểm sử dụng.
- CORS đang mở để GitHub Pages gọi được. CORS không phải cơ chế chống lạm dụng; nếu Worker công khai rộng rãi nên bổ sung rate limit.
- Worker không lưu từ vựng hay bài học; frontend lưu kho bài bằng `cn_ai_saved` và lịch sử làm bài bằng `cn_ai_attempts` trong localStorage.
- Phạm vi từ vựng frontend ánh xạ `1 → Novice 1`, `2 → Novice 2`, `A1 → Level 1`, `A2 → Level 2`, `B1 → Level 3`, `B2 → Level 4` theo cột cấp độ của CSV.
- Không đặt độ dài bài hoặc số câu thủ công trong giao diện. Worker tự áp dụng số câu mặc định theo dạng: đọc 5, nghe 5, trắc nghiệm 10, đề tổng hợp 20 (5 nghe + 5 đọc + 10 ngôn ngữ). Đây là cấu trúc luyện tập theo phong cách TOCFL, không phải đề thi chính thức.
- Bài nghe trả về lời thoại văn bản; trình duyệt phát bằng Web Speech API với ngôn ngữ zh-TW. Giọng đọc phụ thuộc thiết bị/trình duyệt.

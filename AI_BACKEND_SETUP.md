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
- Worker không lưu từ vựng hay bài học; việc lưu bài hiện do frontend thực hiện.
- Bài nghe trả về lời thoại văn bản; trình duyệt phát bằng Web Speech API với ngôn ngữ zh-TW. Giọng đọc phụ thuộc thiết bị/trình duyệt.

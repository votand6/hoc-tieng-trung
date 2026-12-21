# Backend AI cho Học tiếng Trung

Backend chỉ sử dụng **Cloudflare Workers AI**. Frontend gọi Worker cố định; không có Gemini hoặc OpenRouter fallback và không đặt API key của model trong frontend.

## Cấu hình Worker

Worker production của ứng dụng:

`https://raspy-grass-d0ee.votand6.workers.dev`

1. Mở Cloudflare Dashboard → Workers & Pages → chọn Worker `hoc-tieng-trung-ai`.
2. Cập nhật Worker bằng nội dung `worker.js` hiện tại trong repository rồi Deploy.
3. Mở Settings → Bindings, bảo đảm có Workers AI binding với tên chính xác `AI`.
4. Cấu hình D1 binding `DB` nếu dùng kho đề chung; TTS cần các biến Azure riêng như `AZURE_TTS_KEY`, `AZURE_TTS_REGION` và `ALLOWED_ORIGIN`.
5. Frontend đã khóa URL kết nối về địa chỉ production ở trên. Ô URL trong phần Cấu hình kết nối chỉ đọc.

Model tạo học liệu là `@cf/zai-org/glm-4.7-flash`, gọi trực tiếp qua `env.AI.run()`. Workers AI binding không cần API key riêng. Không còn nhánh code gọi OpenRouter; nếu secret `OPENROUTER_API_KEY` từng được tạo trên Cloudflare, có thể xóa tại Settings → Variables and Secrets vì Worker mới không đọc secret đó.

## Kiểm tra kết nối

Mở:

```text
https://raspy-grass-d0ee.votand6.workers.dev/api/health
```

Kết quả thành công cần có:

- `ok: true`
- `provider: "Cloudflare Workers AI"`
- `model: "@cf/zai-org/glm-4.7-flash"`
- `configured: true`
- `aiConfigured: true`
- `fallback: false`

Nếu `configured` hoặc `aiConfigured` là `false`, kiểm tra binding `AI` ở đúng Worker và đúng Cloudflare account.

## Bốn API tạo học liệu

- `POST /api/generate/reading` — bài đọc và câu hỏi đọc hiểu.
- `POST /api/generate/listening` — audio-script dạng văn bản và câu hỏi nghe; mỗi audio có một câu hỏi riêng.
- `POST /api/generate/quiz` — bộ câu hỏi ngôn ngữ độc lập.
- `POST /api/generate/exam` — mini đề tổng hợp nghe, đọc và ngôn ngữ.

Ví dụ request hợp lệ:

```json
{
  "level": "TOCFL A1",
  "topic": "交通",
  "format": "r_passage",
  "vocabularyScope": "A1 / Level 1",
  "vocabularyMode": "strict",
  "instructions": "Ưu tiên từ Bài 1–15, dùng phồn thể Đài Loan.",
  "avoid": {
    "titles": [],
    "openings": [],
    "words": [],
    "names": []
  },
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

Các trường được frontend gửi thêm khi cần:

- `questionCount`: số câu trắc nghiệm (5–30) hoặc số audio nghe (1–10).
- `format`: mã dạng bài được hỗ trợ trong endpoint tương ứng.
- `avoid`: tiêu đề, mở đầu, từ và tên nhân vật đã dùng gần đây để giảm lặp.

Giao diện hiện chọn mặc định 7 audio nghe và cho phép chọn 1, 3, 5, 7 hoặc 10. Nếu gọi endpoint nghe trực tiếp mà không gửi `questionCount`, Worker mặc định 1 audio. Trắc nghiệm mặc định 10 câu; đề tổng hợp có 20 câu (5 nghe + 5 đọc + 10 ngôn ngữ). Một số dạng bài đọc/nghe quy định số item theo cấu trúc của dạng đó. Không có tham số `length` cho người học; độ dài được quyết định theo dạng bài và cấp độ.

Response thành công có dạng `{ ok, type, result, meta }`. Khi lỗi, Worker trả `{ ok: false, error, code, provider, model, workerVersion }` để frontend hiển thị đúng nguyên nhân. Lỗi từ Cloudflare AI không bị thử lại nhiều lần như lỗi định dạng nội dung.

## Lưu bài

Frontend lưu bài đã tạo vào `localStorage` trên trình duyệt bằng khóa `cn_ai_saved`. Người dùng có thể mở lại, làm lại và xóa bài. Dữ liệu này chỉ nằm trên trình duyệt/thiết bị hiện tại; đổi thiết bị hoặc xóa dữ liệu trang web sẽ không tự đồng bộ bài đã lưu. Kho đề chung dùng D1 binding `DB`.

## Lưu ý về hạn mức và lỗi

Workers AI Free có hạn mức Neurons theo tài khoản Cloudflare. Hạn mức và cách tính có thể thay đổi; xem trang [Workers AI pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/).

Nếu Workers AI trả lỗi quota, Worker sẽ trả lỗi ngay, không gọi nhà cung cấp khác và không tự retry cùng một lỗi quota. Lỗi `4006` trong khi dashboard hiện `0/10,000` có thể là vấn đề đồng bộ/enforcement phía Cloudflare đã được người dùng khác báo cáo; code Worker không thể tự reset quota ở server Cloudflare.

## Lưu ý kỹ thuật

- CORS đang mở để GitHub Pages gọi được. CORS không phải cơ chế xác thực.
- Worker không lưu từ vựng cá nhân; frontend giữ kho học tập trên trình duyệt.
- Frontend ánh xạ cấp độ CSV: `1 → Novice 1`, `2 → Novice 2`, `A1 → Level 1`, `A2 → Level 2`, `B1 → Level 3`, `B2 → Level 4`.
- Bài nghe trả về lời thoại văn bản; trình duyệt đọc bằng Web Speech API với ưu tiên `zh-TW`.

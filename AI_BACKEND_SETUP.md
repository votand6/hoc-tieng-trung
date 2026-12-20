# Backend AI cho Học tiếng Trung

Backend chạy trên Cloudflare Workers và gọi Gemini Interactions API bằng secret phía server. Không đặt API key trong index.html.

## Cài đặt
1. Đăng nhập https://dash.cloudflare.com/ và tạo Worker tên hoc-tieng-trung-ai.
2. Mở Edit code, dán nội dung worker.js trong repository này rồi Deploy.
3. Vào Settings → Variables and Secrets → Add, chọn Secret:
   - Name: GEMINI_API_KEY
   - Value: API key tạo tại https://aistudio.google.com/app/apikey
4. Mã hiện dùng Gemini 3.5 Flash-Lite qua Interactions API; không cần tạo biến GEMINI_MODEL.

## Kiểm tra
GET https://TEN-WORKER.TEN-TENANT.workers.dev/api/health
Phải trả về ok:true và configured:true.

## API
- POST /api/generate/reading
- POST /api/generate/listening
- POST /api/generate/quiz
- POST /api/generate/exam

Ví dụ JSON body:
{"level":"TOCFL A1","topic":"交通","length":"150-250 chữ","questionCount":5,"instructions":"Ưu tiên từ trong danh sách, dùng phồn thể Đài Loan.","vocabulary":[{"word":"機車","pinyin":"jīchē","meaning":"xe máy","example":"我騎機車去學校。"}]}

Response có dạng { ok, type, result, meta }; nội dung được tạo nằm trong result.

## Gọi từ frontend
const API_BASE = 'https://TEN-WORKER.TEN-TENANT.workers.dev';
async function generateReading(vocabulary, options = {}) {
  const response = await fetch(API_BASE + '/api/generate/reading', {
    method: 'POST', headers: {'Content-Type':'application/json'},
    body: JSON.stringify({vocabulary, ...options})
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Không tạo được bài.');
  return data.result;
}

## Lưu ý
- Worker Free và Gemini Free có hạn mức, không phải vô hạn; hạn mức phụ thuộc model, tài khoản và khu vực.
- CORS mở để GitHub Pages gọi được. CORS không phải cơ chế bảo vệ API; trước khi công khai rộng rãi cần bổ sung rate limit/chống lạm dụng.
- Worker không lưu từ vựng, bài học hay API key.
- Bài nghe hiện tạo hội thoại dạng văn bản; frontend phát bằng Web Speech API với mã ngôn ngữ zh-TW. Giọng thực tế phụ thuộc trình duyệt/thiết bị.
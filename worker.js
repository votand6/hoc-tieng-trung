const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Content-Type": "application/json; charset=utf-8"
};
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: CORS_HEADERS });
const clean = (v, n = 500) => typeof v === "string" ? v.trim().slice(0, n) : "";
function normalizeWords(input) {
  if (!Array.isArray(input)) return [];
  return input.slice(0, 80).map(w => ({
    word: clean(w.word || w.w, 80), pinyin: clean(w.pinyin || w.p, 100),
    meaning: clean(w.meaning || w.m, 160), example: clean(w.example || w.ex, 240),
    topic: clean(w.topic || w.tp, 80), level: clean(w.level || w.lv, 50)
  })).filter(w => w.word && w.meaning);
}
function makePrompt(kind, body, words) {
  const vocab = words.map(w => [w.word,w.pinyin,w.meaning,w.example].filter(Boolean).join(" | ")).join("\n");
  const common = "Bạn là giáo viên tiếng Hoa Đài Loan, dùng chữ PHỒN THỂ và cách dùng tự nhiên tại Đài Loan.\n" +
    "Cấp độ: " + (clean(body.level,30) || "TOCFL A1") + ".\n" +
    "Chủ đề: " + (clean(body.topic,100) || "Đời sống hằng ngày") + ".\n" +
    "Độ dài: " + (clean(body.length,50) || "vừa") + ".\n" +
    "Yêu cầu thêm: " + (clean(body.instructions,1200) || "Viết tự nhiên, phù hợp trình độ.") + ".\n" +
    "Từ vựng ưu tiên (từ | pinyin | nghĩa | ví dụ):\n" + (vocab || "(không có)") + "\n" +
    "Ưu tiên dùng từ trong danh sách, không nhồi từ thiếu tự nhiên. Từ ngoài danh sách phải liệt kê. " +
    "Câu hỏi phải dựa trên nội dung, chỉ có một đáp án đúng. Dùng phồn thể, trả về JSON hợp lệ, không Markdown.";
  const count = Math.min(kind === "quiz" ? 40 : 30, Math.max(3, Number(body.questionCount) || 5));
  if (kind === "reading") return common + "\nTạo bài đọc mạch lạc. JSON: {title,text,pinyin,translation,usedWords:[...],extraWords:[...],questions:[{question,translation,options:[4 lựa chọn],answer:0,explanation}]} Có " + count + " câu hỏi. answer là chỉ số 0-3.";
  if (kind === "listening") return common + "\nTạo hội thoại nghe tự nhiên với phồn thể Đài Loan. JSON: {title,dialogue:[{speaker,text,pinyin,translation}],fullText,fullPinyin,translation,usedWords:[...],extraWords:[...],questions:[{question,translation,options:[4 lựa chọn],answer:0,explanation}]} Có " + count + " câu hỏi. Mỗi câu thoại ngắn để phát bằng speechSynthesis.";
  if (kind === "quiz") return common + "\nTạo câu hỏi kiểm tra từ vựng, đa dạng nghĩa và ngữ cảnh, không cần bài đọc. JSON: {title,questions:[{question,translation,options:[4 lựa chọn],answer:0,explanation,targetWord}]} Có " + count + " câu hỏi.";
  return common + "\nTạo đề tổng hợp gồm bài đọc, hội thoại và câu hỏi. JSON: {title,reading:{text,pinyin,translation},listening:{dialogue:[{speaker,text,pinyin,translation}]},usedWords:[...],extraWords:[...],questions:[{section,question,translation,options:[4 lựa chọn],answer:0,explanation}]} Có " + count + " câu hỏi.";
}
async function callGemini(env, prompt) {
  if (!env.GEMINI_API_KEY) throw new Error("Thiếu GEMINI_API_KEY trong Cloudflare Worker Secrets.");
  // Gemini 2.5 Flash đã ngừng khả dụng cho người dùng mới.
  const model = "gemini-3.5-flash-lite";
  const url = "https://generativelanguage.googleapis.com/v1beta/interactions";
  const response = await fetch(url, {
    method: "POST",
    headers: {"Content-Type":"application/json","x-goog-api-key":env.GEMINI_API_KEY},
    body: JSON.stringify({model, input:prompt})
  });
  const raw = await response.text();
  if (!response.ok) {
    let detail = raw;
    try { detail = JSON.parse(raw).error?.message || raw; } catch {}
    throw new Error("Gemini Interactions API (" + response.status + "): " + detail.slice(0,500));
  }
  const data = JSON.parse(raw);
  const text = (data.steps || [])
    .filter(step => step.type === "model_output")
    .flatMap(step => step.content || [])
    .filter(part => part.type === "text" && typeof part.text === "string")
    .map(part => part.text)
    .join("\\n").trim();
  if (!text) throw new Error("Gemini không trả về nội dung văn bản; trạng thái: " + (data.status || "không rõ") + ".");
  try {
    const cleaned = text.replace(/^\\s*\`\`\`(?:json)?\\s*/i, "").replace(/\\s*\`\`\`\\s*$/, "");
    return JSON.parse(cleaned);
  } catch {
    throw new Error("AI trả về JSON không hợp lệ. Hãy thử tạo lại.");
  }
}
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === "OPTIONS") return new Response(null,{headers:CORS_HEADERS});
    if (url.pathname === "/api/health" && request.method === "GET")
      return json({ok:true,service:"hoc-tieng-trung-ai",provider:"Gemini",configured:Boolean(env.GEMINI_API_KEY)});
    if (!url.pathname.startsWith("/api/generate/")) return json({error:"Không tìm thấy endpoint."},404);
    if (request.method !== "POST") return json({error:"Chỉ hỗ trợ POST."},405);
    try {
      const kind = url.pathname.split("/").pop();
      if (!["reading","listening","quiz","exam"].includes(kind)) return json({error:"Loại nội dung không hợp lệ."},404);
      const body = await request.json();
      if (JSON.stringify(body).length > 12000) return json({error:"Yêu cầu quá lớn. Hãy giảm số từ hoặc nội dung hướng dẫn."},413);
      const words = normalizeWords(body.vocabulary);
      if (!words.length) return json({error:"Chưa nhận được từ vựng hợp lệ. Hãy chọn hoặc tải CSV trước."},400);
      const result = await callGemini(env,makePrompt(kind,body,words));
      return json({ok:true,type:kind,result,meta:{inputWords:words.length,model:"gemini-3.5-flash-lite"}});
    } catch(error) {
      return json({error:error instanceof Error ? error.message : "Lỗi máy chủ không xác định."},500);
    }
  }
};
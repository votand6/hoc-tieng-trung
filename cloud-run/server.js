const http = require("node:http");

const PORT = Number(process.env.PORT || 8080);
const MODEL = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
const GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta/interactions";
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization"
};

const send = (res, status, data) => {
  res.writeHead(status, { ...CORS, "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(data));
};
const clean = (v, n = 500) => typeof v === "string" ? v.trim().slice(0, n) : "";

function normalizeWords(input) {
  if (!Array.isArray(input)) return [];
  return input.slice(0, 80).map(w => ({
    word: clean(w.word || w.w, 80),
    pinyin: clean(w.pinyin || w.p, 100),
    meaning: clean(w.meaning || w.m, 160),
    example: clean(w.example || w.ex, 240),
    topic: clean(w.topic || w.tp, 80),
    level: clean(w.level || w.lv, 50)
  })).filter(w => w.word && w.meaning);
}

function makePrompt(kind, body, words) {
  const vocab = words.map(w => [w.word, w.pinyin, w.meaning, w.example].filter(Boolean).join(" | ")).join("\n");
  const common = "Bạn là giáo viên tiếng Hoa Đài Loan, dùng chữ PHỒN THỂ và cách dùng tự nhiên tại Đài Loan.\n" +
    "Cấp độ: " + (clean(body.level, 30) || "TOCFL A1") + ".\n" +
    "Chủ đề: " + (clean(body.topic, 100) || "Đời sống hằng ngày") + ".\n" +
    "Độ dài: " + (clean(body.length, 50) || "vừa") + ".\n" +
    "Yêu cầu thêm: " + (clean(body.instructions, 1200) || "Viết tự nhiên, phù hợp trình độ.") + ".\n" +
    "Từ vựng ưu tiên (từ | pinyin | nghĩa | ví dụ):\n" + (vocab || "(không có)") + "\n" +
    "Ưu tiên dùng từ trong danh sách, không nhồi từ thiếu tự nhiên. Từ ngoài danh sách phải liệt kê. " +
    "Câu hỏi phải dựa trên nội dung, chỉ có một đáp án đúng. Dùng phồn thể, trả về JSON hợp lệ, không Markdown.";
  const count = Math.min(kind === "quiz" ? 40 : 30, Math.max(3, Number(body.questionCount) || 5));
  if (kind === "reading") return common + "\nTạo bài đọc mạch lạc. JSON: {title,text,pinyin,translation,usedWords:[...],extraWords:[...],questions:[{question,translation,options:[4 lựa chọn],answer:0,explanation}]} Có " + count + " câu hỏi. answer là chỉ số 0-3.";
  if (kind === "listening") return common + "\nTạo hội thoại nghe tự nhiên với phồn thể Đài Loan. JSON: {title,dialogue:[{speaker,text,pinyin,translation}],fullText,fullPinyin,translation,usedWords:[...],extraWords:[...],questions:[{question,translation,options:[4 lựa chọn],answer:0,explanation}]} Có " + count + " câu hỏi. Mỗi câu thoại ngắn để phát bằng speechSynthesis.";
  if (kind === "quiz") return common + "\nTạo câu hỏi kiểm tra từ vựng, đa dạng nghĩa và ngữ cảnh, không cần bài đọc. JSON: {title,questions:[{question,translation,options:[4 lựa chọn],answer:0,explanation,targetWord}]} Có " + count + " câu hỏi.";
  return common + "\nTạo đề tổng hợp gồm bài đọc, hội thoại và câu hỏi. JSON: {title,reading:{text,pinyin,translation},listening:{dialogue:[{speaker,text,pinyin,translation}]},usedWords:[...],extraWords:[...],questions:[{section,question,translation,options:[4 lựa chọn],answer:0,explanation}]} Có " + count + " câu hỏi.";
}

async function callGemini(prompt) {
  if (!process.env.GEMINI_API_KEY) throw new Error("Thiếu GEMINI_API_KEY trong Cloud Run environment variables/secrets.");
  const response = await fetch(GEMINI_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY },
    body: JSON.stringify({ model: MODEL, input: prompt })
  });
  const raw = await response.text();
  if (!response.ok) {
    let detail = raw;
    try { detail = JSON.parse(raw).error?.message || raw; } catch {}
    throw new Error("Gemini Interactions API (" + response.status + "): " + detail.slice(0, 500));
  }
  const data = JSON.parse(raw);
  const output = (data.steps || [])
    .filter(step => step.type === "model_output")
    .flatMap(step => step.content || [])
    .filter(part => part.type === "text" && typeof part.text === "string")
    .map(part => part.text)
    .join("\n").trim();
  if (!output) throw new Error("Gemini không trả về nội dung văn bản; trạng thái: " + (data.status || "không rõ") + ".");
  try { return JSON.parse(output); }
  catch { throw new Error("AI trả về JSON không hợp lệ. Hãy thử tạo lại."); }
}

const server = http.createServer(async (req, res) => {
  if (req.method === "OPTIONS") return send(res, 204, {});
  const url = new URL(req.url, "http://localhost");
  if (url.pathname === "/api/health" && req.method === "GET") {
    return send(res, 200, { ok: true, service: "hoc-tieng-trung-ai", provider: "Gemini", configured: Boolean(process.env.GEMINI_API_KEY), model: MODEL });
  }
  if (!url.pathname.startsWith("/api/generate/")) return send(res, 404, { error: "Không tìm thấy endpoint." });
  if (req.method !== "POST") return send(res, 405, { error: "Chỉ hỗ trợ POST." });

  try {
    let raw = "";
    for await (const chunk of req) {
      raw += chunk;
      if (raw.length > 20000) return send(res, 413, { error: "Yêu cầu quá lớn." });
    }
    const body = JSON.parse(raw || "{}");
    const kind = url.pathname.split("/").pop();
    if (!["reading", "listening", "quiz", "exam"].includes(kind)) return send(res, 404, { error: "Loại nội dung không hợp lệ." });
    const words = normalizeWords(body.vocabulary);
    if (!words.length) return send(res, 400, { error: "Chưa nhận được từ vựng hợp lệ. Hãy chọn hoặc tải CSV trước." });
    const result = await callGemini(makePrompt(kind, body, words));
    return send(res, 200, { ok: true, type: kind, result, meta: { inputWords: words.length, model: MODEL } });
  } catch (error) {
    const status = error instanceof SyntaxError ? 400 : 500;
    return send(res, status, { error: error instanceof Error ? error.message : "Lỗi máy chủ không xác định." });
  }
});

server.listen(PORT, "0.0.0.0", () => {
  console.log("Chinese learning API listening on " + PORT);
});

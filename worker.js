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
  const count = Math.min(kind === "quiz" ? 50 : 40, Math.max(1, Number(body.questionCount) || 10));
  const common = "Bạn là chuyên gia biên soạn học liệu tiếng Hoa Đài Loan và đề luyện TOCFL. Dùng chữ PHỒN THỂ, từ ngữ tự nhiên tại Đài Loan. Không dùng giản thể.\n" +
    "Cấp độ: " + (clean(body.level,30) || "TOCFL A1") + ".\n" +
    "Chủ đề: " + (clean(body.topic,100) || "Đời sống hằng ngày") + ".\n" +
    "Độ dài: " + (clean(body.length,50) || "vừa") + ".\n" +
    "Số câu: " + count + ".\n" +
    "Dạng câu hỏi: " + clean(body.questionType,100) + ".\n" +
    "Phạm vi từ vựng: " + clean(body.vocabularyScope,100) + ".\n" +
    "Cách dùng từ: " + (body.vocabularyMode === "strict" ? "Ưu tiên nghiêm ngặt từ danh sách; chỉ thêm từ chức năng thiết yếu." : "Tự nhiên: AI được chọn thêm từ ngoài danh sách ở mức cần thiết, nhưng ưu tiên từ danh sách.") + ".\n" +
    "Yêu cầu thêm: " + (clean(body.instructions,1600) || "Phù hợp trình độ.") + ".\n" +
    "Từ vựng nguồn (từ | pinyin | nghĩa | ví dụ):\n" + (vocab || "(không có)") + "\n" +
    "Bám sát phong cách bài luyện TOCFL Band A: chỉ dẫn ngắn, câu hỏi rõ, 4 lựa chọn A-D, một đáp án đúng duy nhất, phương án nhiễu hợp lý. Không tuyên bố đây là đề thi chính thức. Tất cả tiếng Hoa dùng phồn thể. Trả JSON hợp lệ, không Markdown.";
  if (kind === "reading") return common + "\nTạo một bài đọc và câu hỏi đọc hiểu theo TOCFL. JSON: {title,text,pinyin,translation,usedWords:[...],extraWords:[...],questions:[{question,translation,options:[4 lựa chọn],answer:0,explanation}]} Có đúng " + count + " câu. answer là chỉ số 0-3.";
  if (kind === "listening") return common + "\nTạo một bài nghe dạng hội thoại/độc thoại. JSON: {title,audioScript:[{speaker,text,pinyin,translation}],fullText,fullPinyin,translation,usedWords:[...],extraWords:[...],questions:[{question,translation,options:[4 lựa chọn],answer:0,explanation}]} Có đúng " + count + " câu. Hội thoại tự nhiên, câu thoại ngắn.";
  if (kind === "quiz") return common + "\nTạo bộ câu hỏi độc lập theo dạng TOCFL: " + (clean(body.questionType,100) || "chọn từ/cụm từ phù hợp để hoàn thành câu") + ". Không cần bài đọc. JSON: {title,questions:[{question,translation,options:[4 lựa chọn],answer:0,explanation,targetWord}]} Có đúng " + count + " câu.";
  return common + "\nTạo mini đề luyện tổng hợp TOCFL gồm nghe, đọc và câu hỏi ngôn ngữ. JSON: {title,listening:{audioScript:[{speaker,text,pinyin,translation}],questions:[{question,translation,options:[4 lựa chọn],answer:0,explanation}]},reading:{text,pinyin,translation,questions:[{question,translation,options:[4 lựa chọn],answer:0,explanation}]},languageQuestions:[{question,translation,options:[4 lựa chọn],answer:0,explanation}],usedWords:[...],extraWords:[...]}. Tổng số câu đúng " + count + ".";
}
async function callCloudflareAI(env, prompt) {
  if (!env.AI || typeof env.AI.run !== "function") {
    throw new Error("Chưa bật Workers AI binding. Hãy kiểm tra mục AI trong Cloudflare Worker Settings.");
  }
  const model = "@cf/zai-org/glm-4.7-flash";
  let output;
  try {
    output = await env.AI.run(model, {
      messages: [
        { role: "system", content: "Bạn là trợ lý tạo học liệu tiếng Hoa Đài Loan. Chỉ trả về một JSON object hợp lệ, không Markdown, không giải thích bên ngoài JSON." },
        { role: "user", content: prompt }
      ],
      response_format: { type: "json_object" },
      chat_template_kwargs: { enable_thinking: false },
      temperature: 0.2,
      max_completion_tokens: 4096
    });
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error("Cloudflare Workers AI: " + detail.slice(0, 500));
  }

  // Workers AI model responses may use different wrappers. Extract the actual
  // assistant text without assuming a single response shape.
  const getText = (value) => {
    if (typeof value === "string") return value;
    if (!value || typeof value !== "object") return "";
    if (typeof value.response === "string") return value.response;
    if (typeof value.generated_text === "string") return value.generated_text;
    if (typeof value.output_text === "string") return value.output_text;
    if (typeof value.text === "string") return value.text;
    if (typeof value.choices?.[0]?.message?.content === "string") return value.choices[0].message.content;
    if (typeof value.result?.response === "string") return value.result.response;
    if (typeof value.result?.generated_text === "string") return value.result.generated_text;
    if (Array.isArray(value.content)) {
      return value.content.filter(part => part && typeof part.text === "string").map(part => part.text).join("\n");
    }
    if (Array.isArray(value.output)) {
      return value.output.flatMap(item => Array.isArray(item?.content) ? item.content : [])
        .filter(part => part && (part.type === "text" || typeof part.text === "string"))
        .map(part => part.text || "").join("\n");
    }
    return "";
  };

  let text = getText(output).trim();
  const fence = String.fromCharCode(96).repeat(3);
  if (text.startsWith(fence)) {
    text = text.slice(3).replace(/^json/i, "").trimStart();
  }
  if (text.endsWith(fence)) text = text.slice(0, -3).trimEnd();
  if (!text) {
    const shape = output && typeof output === "object"
      ? "Các trường nhận được: " + Object.keys(output).join(", ")
      : "Kiểu dữ liệu nhận được: " + typeof output;
    throw new Error("Workers AI đã phản hồi nhưng không tìm thấy phần văn bản. " + shape + ". Hãy gửi ảnh lỗi/log để kiểm tra cấu trúc trả về.");
  }
  try {
    return JSON.parse(text);
  } catch {
    const first = text.indexOf("{");
    const last = text.lastIndexOf("}");
    if (first >= 0 && last > first) {
      try { return JSON.parse(text.slice(first, last + 1)); } catch {}
    }
    throw new Error("AI có trả nội dung nhưng JSON không hợp lệ. Hãy thử tạo lại.");
  }
}
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === "OPTIONS") return new Response(null,{headers:CORS_HEADERS});
    if (url.pathname === "/api/health" && request.method === "GET")
      return json({ok:true,service:"hoc-tieng-trung-ai",provider:"Cloudflare Workers AI",model:"@cf/zai-org/glm-4.7-flash",configured:Boolean(env.AI)});
    if (!url.pathname.startsWith("/api/generate/")) return json({error:"Không tìm thấy endpoint."},404);
    if (request.method !== "POST") return json({error:"Chỉ hỗ trợ POST."},405);
    try {
      const kind = url.pathname.split("/").pop();
      if (!["reading","listening","quiz","exam"].includes(kind)) return json({error:"Loại nội dung không hợp lệ."},404);
      const body = await request.json();
      if (JSON.stringify(body).length > 12000) return json({error:"Yêu cầu quá lớn. Hãy giảm số từ hoặc nội dung hướng dẫn."},413);
      const words = normalizeWords(body.vocabulary);
      if (!words.length) return json({error:"Chưa nhận được từ vựng hợp lệ. Hãy chọn hoặc tải CSV trước."},400);
      const result = await callCloudflareAI(env,makePrompt(kind,body,words));
      return json({ok:true,type:kind,result,meta:{inputWords:words.length,model:"@cf/zai-org/glm-4.7-flash"}});
    } catch(error) {
      return json({error:error instanceof Error ? error.message : "Lỗi máy chủ không xác định."},500);
    }
  }
};
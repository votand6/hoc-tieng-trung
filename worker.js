const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Admin-Key",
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
  const counts = { reading: 5, listening: 1, quiz: 10, exam: 20 };
  const count = kind === "quiz"
    ? Math.max(5, Math.min(30, Math.round(Number(body.questionCount) || 10)))
    : (counts[kind] || 10);
  const level = clean(body.level,30) || "TOCFL A1";
  const common = "Bạn là chuyên gia biên soạn học liệu tiếng Hoa Đài Loan và đề luyện TOCFL. Dùng chữ PHỒN THỂ, từ ngữ tự nhiên tại Đài Loan; tuyệt đối không dùng giản thể.\n" +
    "Cấp độ đề: " + level + ". Nội dung, ngữ pháp, độ dài câu và độ khó của từ ngoài danh sách phải phù hợp cấp độ này.\n" +
    "Chủ đề: " + (clean(body.topic,100) || "Đời sống hằng ngày") + ".\n" +
    "Phạm vi từ vựng được chọn: " + clean(body.vocabularyScope,100) + ". Chỉ sử dụng từ trong danh sách nguồn thuộc đúng phạm vi đã chọn; chỉ được thêm hư từ/chức năng thiết yếu để câu tự nhiên. Không đưa từ vựng cấp cao hơn vào phương án gây nhiễu.\n" +
    "Yêu cầu thêm: " + (clean(body.instructions,1600) || "Phù hợp trình độ.") + ".\n" +
    "Từ vựng nguồn (từ | pinyin | nghĩa | ví dụ):\n" + (vocab || "(không có)") + "\n" +
    "Biên soạn theo dạng bài luyện TOCFL: ngữ cảnh thực tế, chỉ dẫn ngắn, câu hỏi rõ, 4 lựa chọn A-D, chỉ một đáp án đúng, phương án nhiễu hợp lý và cùng cấp độ. Không sao chép đề thi có bản quyền, không tuyên bố đây là đề thi chính thức. Tất cả tiếng Hoa dùng phồn thể. Trả JSON hợp lệ, không Markdown.";
  if (kind === "reading") return common + "\nTạo một bài đọc hiểu theo phong cách TOCFL cấp " + level + ". Tự chọn độ dài đoạn đọc đủ tự nhiên và đủ thông tin để trả lời câu hỏi, không ép số chữ. JSON: {title,text,pinyin,translation,usedWords:[...],extraWords:[...],questions:[{question,translation,options:[4 lựa chọn],answer:0,explanation}]} Có đúng " + count + " câu. answer là chỉ số 0-3.";
  if (kind === "listening") return common + "\nTạo MỘT câu hỏi nghe hiểu độc lập theo đúng kiểu một item trong phần nghe TOCFL cấp " + level + ". Mỗi lượt phát audio chỉ đi kèm DUY NHẤT 1 câu hỏi và 4 lựa chọn A-D. Không tạo 5 câu hỏi cho cùng một audio, không chia một audio thành nhiều câu.\nĐộ dài audio phải đủ thông tin để trả lời câu hỏi, không được cụt hoặc quá ngắn: tạo hội thoại tự nhiên khoảng 3-4 lượt lời (hoặc một thông báo/độc thoại ngắn tương đương), có bối cảnh rõ, ít nhất 2 chi tiết thông tin có ích, độ dài tổng thể khoảng 35-65 chữ Hán ở A1/A2 và tăng tự nhiên theo cấp độ. Tránh lời thoại chỉ có một câu chào hỏi hoặc một câu trả lời đơn giản. Câu hỏi chỉ kiểm tra MỘT thông tin trọng tâm có thể nghe được trực tiếp (ví dụ: thời gian, địa điểm, người nói định làm gì, lý do, số lượng); đáp án phải được audio hỗ trợ rõ ràng. Các lựa chọn nhiễu hợp lý nhưng không mơ hồ.\nJSON: {title,audioScript:[{speaker,text,pinyin,translation}],fullText,fullPinyin,translation,usedWords:[...],extraWords:[...],questions:[{question,translation,options:[4 lựa chọn],answer:0,explanation}]}. Mảng questions phải có CHÍNH XÁC 1 phần tử; answer là chỉ số 0-3. Không thêm câu hỏi phụ.";
  if (kind === "quiz") return common + "\nTạo bộ câu hỏi ngôn ngữ độc lập theo các dạng thường gặp trong TOCFL cấp " + level + ": chọn từ/cụm từ phù hợp trong ngữ cảnh, hoàn thành hội thoại/câu, chọn câu dùng đúng ngữ pháp, chọn từ đồng nghĩa/trái nghĩa nếu phù hợp cấp độ, và hiểu cách dùng từ. Phân bố dạng câu đa dạng, không cần bài đọc. Mỗi câu phải có đúng 4 lựa chọn A-D, chỉ một đáp án đúng; các phương án nhiễu phải cùng loại từ/ngữ pháp và cùng cấp độ, không được dùng lựa chọn vô lý. Tránh lặp lại cùng một cấu trúc hỏi. JSON: {title,questions:[{question,translation,options:[4 lựa chọn],answer:0,explanation,targetWord}]} Có CHÍNH XÁC " + count + " câu; answer là chỉ số từ 0 đến 3.";
  return common + "\nTạo một mini đề tổng hợp theo phong cách TOCFL cấp " + level + ", gồm 3 phần: nghe hiểu, đọc hiểu và ngôn ngữ. Tự cân đối độ dài từng phần theo cấp độ; tổng cộng đúng " + count + " câu (5 nghe, 5 đọc, 10 ngôn ngữ). JSON: {title,listening:{audioScript:[{speaker,text,pinyin,translation}],questions:[{question,translation,options:[4 lựa chọn],answer:0,explanation}]},reading:{text,pinyin,translation,questions:[{question,translation,options:[4 lựa chọn],answer:0,explanation}]},languageQuestions:[{question,translation,options:[4 lựa chọn],answer:0,explanation}],usedWords:[...],extraWords:[...]}.";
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
      max_completion_tokens: 8192
    });
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error("Cloudflare Workers AI: " + detail.slice(0, 500));
  }

  // Normalize response shapes returned by Workers AI / chat-completion models.
  const contentText = (value) => {
    if (typeof value === "string") return value;
    if (Array.isArray(value)) {
      return value.map(part => {
        if (typeof part === "string") return part;
        if (!part || typeof part !== "object") return "";
        if (part.type === "thinking") return "";
        if (typeof part.text === "string") return part.text;
        if (typeof part.content === "string") return part.content;
        return "";
      }).filter(Boolean).join("\n");
    }
    return "";
  };
  const getText = (value, depth = 0) => {
    if (depth > 4 || value == null) return "";
    const direct = contentText(value);
    if (direct) return direct;
    if (typeof value !== "object") return "";
    const candidates = [
      value.response, value.generated_text, value.output_text, value.text,
      value.choices?.[0]?.message?.content,
      value.choices?.[0]?.delta?.content,
      value.message?.content,
      value.result?.response, value.result?.generated_text,
      value.result?.output_text, value.result?.text,
      value.result?.choices?.[0]?.message?.content
    ];
    for (const candidate of candidates) {
      const found = contentText(candidate);
      if (found) return found;
    }
    if (Array.isArray(value.output)) {
      const found = value.output.map(item => getText(item, depth + 1)).filter(Boolean).join("\n");
      if (found) return found;
    }
    if (value.result && typeof value.result === "object") return getText(value.result, depth + 1);
    return "";
  };

  let text = getText(output).trim();
  const fence = String.fromCharCode(96).repeat(3);
  if (text.startsWith(fence)) text = text.slice(3).replace(/^json/i, "").trimStart();
  if (text.endsWith(fence)) text = text.slice(0, -3).trimEnd();
  const finishReason = output?.choices?.[0]?.finish_reason || output?.finish_reason || "unknown";
  if (!text) {
    const shape = output && typeof output === "object"
      ? "Các trường nhận được: " + Object.keys(output).join(", ")
      : "Kiểu dữ liệu nhận được: " + typeof output;
    console.warn("[AI JSON] Empty model text", { finishReason, shape });
    throw new Error("Workers AI đã phản hồi nhưng Worker không tìm thấy phần văn bản JSON. " + shape + ".");
  }

  // Extract the first complete JSON object, respecting braces inside quoted strings.
  const extractObject = (source) => {
    const first = source.indexOf("{");
    if (first < 0) return "";
    let depth = 0, inString = false, escaped = false;
    for (let i = first; i < source.length; i++) {
      const ch = source[i];
      if (inString) {
        if (escaped) escaped = false;
        else if (ch === "\\") escaped = true;
        else if (ch === '"') inString = false;
        continue;
      }
      if (ch === '"') inString = true;
      else if (ch === "{") depth++;
      else if (ch === "}" && --depth === 0) return source.slice(first, i + 1);
    }
    return "";
  };

  try {
    return JSON.parse(text);
  } catch (fullError) {
    const objectText = extractObject(text);
    if (objectText) {
      try { return JSON.parse(objectText); } catch {}
    }
    console.warn("[AI JSON] Invalid model JSON", {
      finishReason,
      chars: text.length,
      startsWith: text.slice(0, 80),
      endsWith: text.slice(-120),
      parseError: fullError instanceof Error ? fullError.message : String(fullError)
    });
    if (finishReason === "length") {
      throw new Error("AI đã tạo nội dung quá dài và bị cắt trước khi JSON hoàn tất. Hãy giảm số câu hoặc thử tạo lại.");
    }
    throw new Error("AI trả về dữ liệu chưa phải JSON hoàn chỉnh (kết thúc: " + finishReason + "). Hãy thử tạo lại; nếu vẫn lỗi, kiểm tra Worker Logs.");
  }
}
function isAdmin(request,env){const supplied=request.headers.get("X-Admin-Key")||"",expected=env.ADMIN_KEY||"";if(!expected||!supplied||supplied.length!==expected.length)return false;let diff=0;for(let i=0;i<expected.length;i++)diff|=supplied.charCodeAt(i)^expected.charCodeAt(i);return diff===0}
function validDeckResult(kind,result){if(!result||typeof result!=="object"||Array.isArray(result))return false;const lists=kind==="exam"?[result.listening?.questions,result.reading?.questions,result.languageQuestions]:[result.questions];return lists.some(list=>Array.isArray(list)&&list.some(q=>{const question=typeof q?.question==="string"?q.question:typeof q?.text==="string"?q.text:"";const options=Array.isArray(q?.options)?q.options:Array.isArray(q?.choices)?q.choices:[];return question.trim().length>0&&options.length>=2}))}
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === "OPTIONS") return new Response(null,{headers:CORS_HEADERS});
    if (url.pathname === "/api/health" && request.method === "GET")
      return json({ok:true,service:"hoc-tieng-trung-ai",provider:"Cloudflare Workers AI",model:"@cf/zai-org/glm-4.7-flash",configured:Boolean(env.AI),database:Boolean(env.DB)});
    if (url.pathname === "/api/decks" && request.method === "GET") {
      if(!env.DB)return json({ok:false,error:"Chưa cấu hình D1 binding DB."},500);
      try{const limit=Math.min(50,Math.max(1,Number.parseInt(url.searchParams.get("limit")||"50",10)||50)),offset=Math.max(0,Number.parseInt(url.searchParams.get("offset")||"0",10)||0);const {results}=await env.DB.prepare("SELECT id, kind, title, level, topic, saved_at FROM decks ORDER BY saved_at DESC LIMIT ? OFFSET ?").bind(limit+1,offset).all();const rows=results||[],hasMore=rows.length>limit;if(hasMore)rows.pop();return json({ok:true,decks:rows,nextOffset:offset+rows.length,hasMore})}catch(e){return json({ok:false,error:"Không đọc được kho đề: "+(e instanceof Error?e.message:String(e))},500)}
    }
    if(url.pathname.startsWith("/api/decks/")&&request.method==="GET"){
      if(!env.DB)return json({ok:false,error:"Chưa cấu hình D1 binding DB."},500);
      try{const id=decodeURIComponent(url.pathname.slice("/api/decks/".length));if(!id||id.includes("/"))return json({ok:false,error:"Mã đề không hợp lệ."},400);const row=await env.DB.prepare("SELECT id, kind, title, level, topic, saved_at, result FROM decks WHERE id = ?").bind(id).first();if(!row)return json({ok:false,error:"Không tìm thấy đề."},404);let result;try{result=JSON.parse(row.result)}catch{return json({ok:false,error:"Dữ liệu đề trong kho bị lỗi."},500)}return json({ok:true,deck:{...row,result}})}catch(e){return json({ok:false,error:"Không tải được đề: "+(e instanceof Error?e.message:String(e))},500)}
    }
    if(url.pathname==="/api/decks"&&request.method==="POST"){
      if(!env.DB)return json({ok:false,error:"Chưa cấu hình D1 binding DB."},500);if(!isAdmin(request,env))return json({ok:false,error:"Không có quyền ghi đề. Kiểm tra ADMIN_KEY."},403);
      try{const raw=await request.text();if(raw.length>65000)return json({ok:false,error:"Đề quá lớn."},413);let body;try{body=JSON.parse(raw)}catch{return json({ok:false,error:"JSON không hợp lệ."},400)}if(!body||typeof body!=="object"||Array.isArray(body))return json({ok:false,error:"Dữ liệu đề không hợp lệ."},400);const kind=clean(body.kind,20);if(!["reading","listening","quiz","exam"].includes(kind))return json({ok:false,error:"Loại đề không hợp lệ."},400);const title=clean(body.title,200)||"Đề chung",level=clean(body.level,20)||"A1",topic=clean(body.topic,100)||"",result=body.result;if(!validDeckResult(kind,result))return json({ok:false,error:"Nội dung đề thiếu câu hỏi hoặc phương án hợp lệ."},400);const serialized=JSON.stringify(result);if(serialized.length>60000)return json({ok:false,error:"Đề quá lớn."},413);const id="deck_"+crypto.randomUUID().replace(/-/g,"").slice(0,20),savedAt=new Date().toISOString();await env.DB.prepare("INSERT INTO decks (id, kind, title, level, topic, saved_at, result, created_by) VALUES (?,?,?,?,?,?,?,?)").bind(id,kind,title,level,topic,savedAt,serialized,"admin").run();return json({ok:true,id,savedAt})}catch(e){return json({ok:false,error:"Lỗi lưu đề: "+(e instanceof Error?e.message:String(e))},500)}
    }
    if(url.pathname.startsWith("/api/decks/")&&request.method==="DELETE"){
      if(!env.DB)return json({ok:false,error:"Chưa cấu hình D1 binding DB."},500);if(!isAdmin(request,env))return json({ok:false,error:"Không có quyền xóa đề. Kiểm tra ADMIN_KEY."},403);
      try{const id=decodeURIComponent(url.pathname.slice("/api/decks/".length));if(!id||id.includes("/"))return json({ok:false,error:"Mã đề không hợp lệ."},400);const result=await env.DB.prepare("DELETE FROM decks WHERE id = ?").bind(id).run();return json({ok:true,deleted:result?.meta?.changes||0})}catch(e){return json({ok:false,error:"Lỗi xóa đề: "+(e instanceof Error?e.message:String(e))},500)}
    }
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
      if(kind==="quiz"){
        const expected=Math.max(5,Math.min(30,Math.round(Number(body.questionCount)||10)));
        if(!Array.isArray(result?.questions)||result.questions.length!==expected){
          throw new Error("AI tạo chưa đúng số câu yêu cầu ("+(Array.isArray(result?.questions)?result.questions.length:0)+"/"+expected+"). Hãy bấm tạo lại.");
        }
      }
      if(kind==="listening"&&(!Array.isArray(result?.questions)||result.questions.length!==1)){
        throw new Error("Bài nghe phải có đúng 1 câu hỏi cho mỗi audio. AI tạo "+(Array.isArray(result?.questions)?result.questions.length:0)+" câu; hãy bấm tạo lại.");
      }
      return json({ok:true,type:kind,result,meta:{inputWords:words.length,questionCount:kind==="quiz"?result.questions.length:undefined,model:"@cf/zai-org/glm-4.7-flash"}});
    } catch(error) {
      return json({error:error instanceof Error ? error.message : "Lỗi máy chủ không xác định."},500);
    }
  }
};
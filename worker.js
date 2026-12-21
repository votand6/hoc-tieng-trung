const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Admin-Key",
  "Content-Type": "application/json; charset=utf-8"
};
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: CORS_HEADERS });
const clean = (v, n = 500) => typeof v === "string" ? v.trim().slice(0, n) : "";
/* ---------------- Azure Neural TTS ---------------- */
const TTS_VOICES = ["zh-TW-HsiaoChenNeural", "zh-TW-YunJheNeural"];
const xmlEsc = value => String(value).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
async function sha256Hex(value) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2,"0")).join("");
}
function buildSSML(segments) {
  const body = segments.map((segment,index) => {
    const voice = TTS_VOICES[segment.speaker === 1 ? 1 : 0];
    const speech = xmlEsc(segment.text)
      .replace(/([，、,])/g,'$1<break time="180ms"/>')
      .replace(/([。！？!?；])/g,'$1<break time="380ms"/>');
    const gap = index < segments.length - 1 ? '<break time="650ms"/>' : "";
    return '<voice name="'+voice+'"><prosody rate="-12%">'+speech+'</prosody>'+gap+'</voice>';
  }).join("");
  return '<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="zh-TW">'+body+'</speak>';
}
async function handleTTS(request,env) {
  const origin=request.headers.get("Origin")||"";
  const allowedOrigin=String(env.ALLOWED_ORIGIN||"").replace(/\/$/,"");
  if(!allowedOrigin)return json({ok:false,error:"Chưa cấu hình ALLOWED_ORIGIN cho Azure TTS."},500);
  if(origin!==allowedOrigin)return json({ok:false,error:"Origin không được phép."},403);
  if(env.TTS_LIMITER){
    const ip=request.headers.get("CF-Connecting-IP")||"unknown";
    const {success}=await env.TTS_LIMITER.limit({key:ip});
    if(!success)return json({ok:false,error:"Quá nhiều yêu cầu giọng đọc, hãy thử lại sau."},429);
  }
  if(!env.AZURE_TTS_KEY||!env.AZURE_TTS_REGION)return json({ok:false,error:"Chưa cấu hình AZURE_TTS_KEY / AZURE_TTS_REGION."},500);
  const region=String(env.AZURE_TTS_REGION).trim().toLowerCase();
  if(!/^[a-z0-9-]+$/.test(region))return json({ok:false,error:"AZURE_TTS_REGION không hợp lệ."},500);
  let raw,body;
  try{raw=await request.text();if(raw.length>12000)return json({ok:false,error:"Yêu cầu quá lớn."},413);body=JSON.parse(raw)}
  catch{return json({ok:false,error:"JSON không hợp lệ."},400)}
  const segments=(Array.isArray(body?.segments)?body.segments:[]).slice(0,12)
    .map(segment=>({speaker:Number(segment?.speaker)===1?1:0,text:clean(segment?.text,300)}))
    .filter(segment=>segment.text);
  const total=segments.reduce((sum,segment)=>sum+segment.text.length,0);
  if(!segments.length)return json({ok:false,error:"Không có lời thoại."},400);
  if(total>600)return json({ok:false,error:"Lời thoại quá dài (tối đa 600 ký tự)."},413);
  const ssml=buildSSML(segments);
  const cacheKey="tts/"+await sha256Hex("azure-zh-tw-v1\n"+ssml)+".mp3";
  const headers={
    "Access-Control-Allow-Origin":allowedOrigin,
    "Access-Control-Allow-Methods":"POST, OPTIONS",
    "Access-Control-Allow-Headers":"Content-Type",
    "Vary":"Origin",
    "Content-Type":"audio/mpeg",
    "Cache-Control":"public, max-age=31536000, immutable"
  };
  try{
    if(env.AUDIO){
      const cached=await env.AUDIO.get(cacheKey);
      if(cached)return new Response(cached.body,{headers:{...headers,"X-TTS-Cache":"hit"}});
    }
    const response=await fetch("https://"+region+".tts.speech.microsoft.com/cognitiveservices/v1",{
      method:"POST",
      headers:{
        "Ocp-Apim-Subscription-Key":env.AZURE_TTS_KEY,
        "Content-Type":"application/ssml+xml",
        "X-Microsoft-OutputFormat":"audio-24khz-48kbitrate-mono-mp3",
        "User-Agent":"hoc-tieng-trung"
      },
      body:ssml
    });
    if(!response.ok)return json({ok:false,error:"Azure TTS lỗi "+response.status},502);
    const audio=await response.arrayBuffer();
    if(env.AUDIO)await env.AUDIO.put(cacheKey,audio,{httpMetadata:{contentType:"audio/mpeg"}});
    return new Response(audio,{headers:{...headers,"X-TTS-Cache":"miss"}});
  }catch(error){
    return json({ok:false,error:"Không thể kết nối dịch vụ Azure TTS."},502);
  }
}

function normalizeWords(input) {
  if (!Array.isArray(input)) return [];
  return input.slice(0, 80).map(w => ({
    word: clean(w.word || w.w, 80), pinyin: clean(w.pinyin || w.p, 100),
    meaning: clean(w.meaning || w.m, 160), example: clean(w.example || w.ex, 240),
    topic: clean(w.topic || w.tp, 80), level: clean(w.level || w.lv, 50)
  })).filter(w => w.word && w.meaning);
}

const rnd = n => { const size=Math.max(0,Math.floor(Number(n)||0)); if(!size)return 0; const value=new Uint32Array(1); crypto.getRandomValues(value); return value[0]%size; };
const pick = arr => Array.isArray(arr)&&arr.length ? arr[rnd(arr.length)] : "";
function sample(arr,n){const copy=Array.isArray(arr)?[...arr]:[];for(let i=copy.length-1;i>0;i--){const j=rnd(i+1);[copy[i],copy[j]]=[copy[j],copy[i]]}return copy.slice(0,Math.max(0,Math.floor(Number(n)||0)))}
function cycle(arr,n){if(!Array.isArray(arr)||!arr.length)return[];const out=[];while(out.length<n)out.push(...sample(arr,arr.length));return out.slice(0,n)}
const hanCount=value=>(String(value||"").match(/[\u4e00-\u9fff]/g)||[]).length;
const wordForms=value=>String(value||"").split(/[\\/／|]/u).map(part=>part.trim()).filter(Boolean).flatMap(part=>{const match=part.match(/^(.+?)[（(](.+?)[）)]$/u);return match?[match[1],match[1]+match[2]]:[part]});
const hasTargetForm=(source,value)=>{const text=String(source||"").normalize("NFKC");return wordForms(value).some(form=>text.includes(form.normalize("NFKC")))};
const targetLabel=value=>wordForms(value).map(form=>"「"+form+"」").join(" hoặc ");

const FORMATS={
 l_response:{kind:"listening",label:"Nghe & chọn câu đáp",count:1,targets:2,minChars:6,spec:"audioScript chỉ có 1 lượt lời: một câu hỏi, lời mời, lời nhờ hoặc lời xin lỗi ngắn. 4 options là 4 câu ĐÁP LẠI; chỉ 1 câu đáp hợp ngữ cảnh, 3 câu còn lại lạc đề, sai logic hoặc trả lời nhầm ý hỏi."},
 l_dialogue:{kind:"listening",label:"Hội thoại ngắn",count:1,targets:3,minChars:25,spec:"Hội thoại 2 người, 3-4 lượt lời, có thông tin cụ thể. Câu hỏi chỉ hỏi MỘT chi tiết nghe trực tiếp được (ai, ở đâu, khi nào, làm gì, mua gì). Các phương án nhiễu hợp lý nhưng bị thông tin trong audio loại trừ rõ."},
 l_number:{kind:"listening",label:"Nghe số liệu",count:1,targets:3,minChars:25,spec:"Hội thoại có số liệu. BẮT BUỘC dùng các dữ liệu cố định bên dưới. Trong hội thoại, một số liệu bị SỬA LẠI một lần; câu hỏi hỏi số liệu CUỐI CÙNG đúng. Phương án nhiễu có thể là số cũ và các số khác từng xuất hiện trong audio."},
 l_reason:{kind:"listening",label:"Nghe lý do / quyết định",count:1,targets:3,minChars:30,spec:"Hội thoại có thay đổi kế hoạch hoặc vấn đề cần giải quyết. Câu hỏi hỏi LÝ DO hoặc CUỐI CÙNG họ quyết định gì. Có ít nhất một phương án nghe-tưởng-đúng nhưng thực ra đã bị bác bỏ."},
 l_announce:{kind:"listening",label:"Thông báo / độc thoại",count:1,targets:4,minChars:35,spec:"Độc thoại một speaker, khoảng 40-70 chữ Hán ở A1/A2 (tăng tự nhiên ở cấp cao hơn), như thông báo ga tàu, trường học, cửa hàng hoặc ký túc xá. audioScript chỉ có 1 phần tử. Hỏi người nghe nên làm gì, khi nào hoặc ở đâu."},
 r_cloze:{kind:"quiz",label:"Chọn từ điền chỗ trống",count:10,targets:0,spec:"Mỗi câu là 1 câu hoặc hội thoại ngắn có đúng 1 chỗ trống ____ nằm trong question. 4 options cùng loại từ; chỉ 1 từ đúng nghĩa và đúng kết hợp từ. Không dùng câu hỏi chung chung kiểu 'chọn đáp án đúng'."},
 r_grammar:{kind:"quiz",label:"Ngữ pháp / chọn câu đúng",count:10,targets:0,spec:"Mỗi câu kiểm tra 1 điểm ngữ pháp ghi trong kế hoạch. Xen kẽ câu hoàn chỉnh và câu có chỗ trống. Câu sai phải là lỗi người học hay mắc như sai trật tự từ hoặc dùng sai 了/在/都/也, không sai vô lý."},
 r_order:{kind:"quiz",label:"Sắp xếp câu",count:6,targets:0,spec:"Mỗi câu cho 3-4 mảnh đánh số ngay trong question, ví dụ ①昨天 ②我 ③買了 ④一本書. 4 options là 4 thứ tự khác nhau chỉ gồm chuỗi số dạng '②①③④', KHÔNG thêm nhãn A-D vì giao diện tự thêm. Chỉ 1 thứ tự tạo thành câu đúng, không mơ hồ. KHÔNG xáo options của dạng này."},
 r_passage_cloze:{kind:"reading",label:"Điền từ vào đoạn văn",count:4,targets:6,spec:"Đoạn văn khoảng 60-120 chữ Hán có đúng 4 chỗ trống đánh số （1）（2）（3）（4） nằm ngay trong text. Mỗi câu hỏi ứng với một chỗ trống, question ghi rõ 'Chỗ trống（n）'. 4 options là 4 từ cùng loại; chỉ 1 từ hợp lý theo cả câu và ý toàn đoạn."},
 r_passage:{kind:"reading",label:"Đọc hiểu đoạn văn",count:4,targets:8,spec:"Đoạn văn tự nhiên có mở đầu, diễn biến và kết. Mỗi câu hỏi theo một kỹ năng riêng trong kế hoạch. Đáp án phải suy ra được chỉ từ đoạn văn."},
 r_notice:{kind:"reading",label:"Đọc thông báo / lịch / quảng cáo",count:3,targets:6,spec:"text là thông báo, tin nhắn, email ngắn, lịch trình hoặc quảng cáo; có thể trình bày dạng bảng bằng dòng. Câu hỏi phải tra được thông tin trong text (giờ, giá, địa điểm, điều kiện, hạn chót), có ít nhất một câu cần kết hợp hai thông tin."}
};
const FORMAT_LEVELS={A1:["l_response","l_dialogue","l_number","r_cloze","r_grammar","r_notice","r_passage"],A2:["l_response","l_dialogue","l_number","l_reason","r_cloze","r_grammar","r_order","r_notice","r_passage"],B1:Object.keys(FORMATS),B2:Object.keys(FORMATS),C1:Object.keys(FORMATS),C2:Object.keys(FORMATS)};
const SHAPES={
 reading:"{title,text,pinyin,translation,usedWords:[...],extraWords:[...],questions:[{question,translation,options:[4 lựa chọn],explanation,answerText,answer:0}]}",
 listening:"{title,audioScript:[{speaker,text,pinyin,translation}],fullText,fullPinyin,translation,usedWords:[...],extraWords:[...],questions:[{question,translation,options:[4 lựa chọn],explanation,answerText,answer:0}]}",
 quiz:"{title,questions:[{question,translation,options:[4 lựa chọn],explanation,answerText,answer:0,targetWord}]}"
};
const SETTINGS_LOW=["tiệm cơm trưa","ga tàu điện MRT Đài Bắc","ký túc xá","tiệm cà phê","chợ đêm","phòng khám","thư viện","siêu thị","trạm xe buýt","hiệu sách","nhà cho thuê phòng","lớp học tiếng Hoa","gọi điện đặt bàn","tiệm cắt tóc","công viên cuối tuần","cửa hàng tiện lợi","tiệm trà sữa","ngân hàng hoặc bưu điện","tiệm sửa xe","sân bóng rổ của trường"];
const SETTINGS_HIGH=["phỏng vấn làm thêm","đổi lịch học với thầy cô","chuyến bay bị hoãn","khiếu nại đơn hàng online","ký hợp đồng thuê nhà","họp nhóm làm báo cáo","đi du lịch Hoa Liên","xin nghỉ phép","tham gia câu lạc bộ trường","sửa máy tính ở tiệm","đăng ký lớp thể dục","dọn nhà và chia chi phí với bạn cùng phòng"];
const TWISTS=["có thay đổi bất ngờ về giờ giấc","một người quên mang đồ","giá cả khác với dự định","phải chọn giữa hai lựa chọn","có hiểu lầm nhỏ rồi được giải thích","lời mời và lời từ chối lịch sự","nhờ người khác giúp đỡ","hết hàng hoặc hết chỗ nên phải đổi phương án","nhắc nhở một quy định","lời khen và cảm ơn","đi nhầm chỗ","đến trễ và xin lỗi"];
const CHARS=["hai sinh viên","khách và nhân viên","hai đồng nghiệp","mẹ và con","bạn cùng phòng","thầy cô và học sinh","bác sĩ và bệnh nhân","hai người hàng xóm","người mới đến Đài Loan và người bản xứ","chủ nhà và người thuê"];
const NAMES=["志明","雅婷","家豪","怡君","冠宇","詩涵","承翰","佩珊","宗翰","欣怡","建宏","淑芬","柏翰","郁婷","俊傑","美玲"];
const SKILLS_READ=["ý chính của đoạn","chi tiết được nói trực tiếp","suy luận đơn giản từ thông tin","nghĩa của một từ trong ngữ cảnh","mục đích hoặc ý định của người viết","thứ tự sự việc","nguyên nhân"];
const FOCI_CLOZE=["danh từ","động từ","tính từ","phó từ","lượng từ","giới từ","liên từ","từ chỉ thời gian hoặc địa điểm","từ chỉ mức độ"];
const FOCI_GRAMMAR_LOW=["在 + động từ","了 hoàn thành","過 kinh nghiệm","比 so sánh","想 / 要","可以 / 能","正在","因為…所以…","先…再…","有點 / 一點","從…到…","都 / 也"];
const FOCI_GRAMMAR_HIGH=["把","被","雖然…但是…","如果…就…","一邊…一邊…","連…都","越…越…","除了…以外","才 và 就","不但…而且…","對…來說","會…的"];
function sceneBlock(body,low){
 const topic=clean(body.topic,100),hasTopic=topic&&topic!=="Đời sống hằng ngày";
 const recentNames=new Set((Array.isArray(body.avoid?.names)?body.avoid.names:[]).map(name=>clean(name,8)).filter(Boolean));
 const availableNames=NAMES.filter(name=>!recentNames.has(name));
 const chosenNames=sample(availableNames.length>=2?availableNames:NAMES,2);
 const scene="bối cảnh gợi ý: "+pick(low?SETTINGS_LOW:SETTINGS_HIGH)+"; nhân vật: "+pick(CHARS)+" (tên Đài Loan mới: "+chosenNames.join(", ")+"); tình tiết: "+pick(TWISTS);
 const instruction=" Dùng đúng tên mới đã chọn; không dùng lại tên trong danh sách cấm: "+[...recentNames].join("、")+"; tuyệt đối không dùng 小明、小美、大明.";
 return hasTopic?"Chủ đề người dùng chọn là ưu tiên số 1. Chỉ dùng gợi ý nếu không mâu thuẫn với chủ đề; hãy chọn góc nhìn khác nếu cần: "+scene+"."+instruction:"BỐI CẢNH BẮT BUỘC, không thay bằng bối cảnh quen thuộc: "+scene+"."+instruction;
}
function avoidBlock(body){
 const avoid=body.avoid&&typeof body.avoid==="object"?body.avoid:{};
 const titles=(Array.isArray(avoid.titles)?avoid.titles:[]).map(s=>clean(s,60)).filter(Boolean).slice(0,12);
 const openings=(Array.isArray(avoid.openings)?avoid.openings:[]).map(s=>clean(s,30)).filter(Boolean).slice(0,12);
 if(!titles.length&&!openings.length)return "";
 return "TRÁNH TRÙNG LẶP với các bài gần đây. Không dùng tiêu đề hoặc ý tưởng tương tự: "+titles.join(" / ")+". Không mở đầu bằng các cụm: "+openings.join(" / ")+". Không dùng tên 小明, 小美, 大明.";
}
function numberFacts(){
 const time=()=>(8+rnd(12))+"點"+pick(["","半","十五分","四十分"]);
 const oldPrice=pick([30,45,60,80,120,150,250,380,500]);
 let newPrice=pick([35,55,70,90,130,160,280,420,550]);if(newPrice===oldPrice)newPrice+=10;
 return "Dữ liệu cố định cho bài này: giờ "+time()+"; giá cũ "+oldPrice+" 元 và sửa thành "+newPrice+" 元; ngày "+(1+rnd(12))+" 月 "+(1+rnd(28))+" 日; số lượng "+(2+rnd(9))+"; số phòng hoặc xe "+(100+rnd(900))+".";
}
const RULES=[
"QUY TẮC CHẤT LƯỢNG (bắt buộc):",
"1. Toàn bộ chữ Hán là 繁體中文（臺灣正體字）, từ ngữ kiểu Đài Loan (臺灣、機車、捷運); tuyệt đối không giản thể. Không dùng markdown hay dấu ** trong bất kỳ trường nào.",
"2. Mỗi câu có đúng 4 options khác nhau về Ý NGHĨA và đúng 1 đáp án; 3 option còn lại sai rõ ràng, không có hai option cùng đúng.",
"3. Đáp án phải suy ra được từ chính câu hỏi, hội thoại hoặc văn bản; thiếu dữ kiện (nhân vật, lý do, cảm xúc không được nêu) thì đổi câu hỏi.",
"4. CẤM đáp án đúng chép nguyên văn câu trong đề: phải diễn đạt lại bằng từ khác. CẤM câu hỏi đếm chữ hoặc hỏi lại đúng câu vừa nói.",
"5. Phần câu hỏi (請問…) nằm NGOÀI lời thoại và chỉ xuất hiện một lần. Lời thoại phải là tiếng Hoa người Đài Loan thật sự nói, đúng ngữ pháp và lượng từ.",
"6. Từ mục tiêu phải xuất hiện nguyên dạng trong nội dung tiếng Hoa chính (không chỉ ghi vào targetWord, usedWords hay explanation), dùng đúng nghĩa. Nếu không đặt được từ nào vào câu một cách TỰ NHIÊN thì bỏ từ đó: tự nhiên quan trọng hơn độ phủ từ.",
"7. Mỗi câu một bối cảnh, nhân vật và cách hỏi khác nhau; không lặp lại tình huống của câu khác.",
"8. Chỉ dùng từ trong danh sách nguồn và từ thiết yếu của cấp độ; phương án nhiễu không dùng từ cấp cao hơn.",
"9. explanation (tiếng Việt, 1 câu) nêu bằng chứng trong đề và phải viết TRƯỚC answer. answerText chép NGUYÊN VĂN option đúng; answer là chỉ số 0-3 của option đó.",
"10. Trước khi trả JSON, tự giải lại từng câu; câu nào có hai đáp án hợp lý hoặc không có đáp án đúng thì viết lại."
].join("\n");
function header(body,words){
 const vocab=words.map(w=>[w.word,w.pinyin,w.meaning,w.example].filter(Boolean).join(" | ")).join("\n");
 return "Bạn là chuyên gia biên soạn học liệu TOCFL bằng tiếng Hoa Đài Loan. BẮT BUỘC dùng 繁體中文（臺灣正體字） trong TOÀN BỘ tiêu đề, đoạn văn, lời thoại, câu hỏi, phương án và ví dụ; tuyệt đối không dùng 简体字. Dùng từ vựng và cách diễn đạt tự nhiên tại Đài Loan.\n"+
 "Cấp độ đề: "+(clean(body.level,30)||"TOCFL A1")+". Ngữ pháp, độ dài câu và từ ngoài danh sách phải phù hợp cấp độ này.\n"+
 "Chủ đề: "+(clean(body.topic,100)||"Đời sống hằng ngày")+".\n"+
 "Phạm vi từ vựng: "+clean(body.vocabularyScope,100)+". Ưu tiên dùng từ trong danh sách nguồn thuộc phạm vi đã chọn; chỉ thêm hư từ thiết yếu. Không đưa từ cấp cao hơn vào phương án nhiễu.\n"+
 "Yêu cầu thêm: "+(clean(body.instructions,1600)||"Phù hợp trình độ.")+"\n"+
 "Từ vựng nguồn (từ | pinyin | nghĩa | ví dụ):\n"+(vocab||"(không có)")+"\n"+
 "Biên soạn theo dạng luyện TOCFL: ngữ cảnh thực tế, 4 lựa chọn A-D, chỉ 1 đáp án đúng. Không sao chép đề thi có bản quyền, không tuyên bố là đề chính thức. Trả JSON hợp lệ, không Markdown.";
}
// Bài đọc/nghe: ưu tiên các từ cùng chủ đề để từ mục tiêu ghép vào bối cảnh tự nhiên (tránh câu gượng kiểu "沒有馬的經驗").
function pickTargets(pool,words,n,byTopic){
 const source=pool.length>=n?pool:words;
 if(!byTopic||n<2)return sample(source,n);
 const seed=pick(source),chosen=[seed,...sample(source.filter(w=>w!==seed&&w.topic&&w.topic===seed.topic),n-1)];
 if(chosen.length<n){const have=new Set(chosen.map(w=>w.word));chosen.push(...sample(source.filter(w=>!have.has(w.word)),n-chosen.length))}
 return chosen;
}
function prepare(kind,body,words,lastErr="",fixedTargets=null){
 const formatId=clean(body.format,40),fmt=FORMATS[formatId]?.kind===kind?FORMATS[formatId]:null,fmtId=fmt?formatId:"";
 const level=clean(body.level,30)||"TOCFL A1",low=/A1|A2|Novice/i.test(level);
 const count=kind==="quiz"?Math.max(1,Math.min(30,Math.round(Number(body.questionCount)||fmt?.count||10))):kind==="listening"?Math.max(1,Math.min(10,Math.round(Number(body.questionCount)||fmt?.count||1))):(fmt?.count??(kind==="reading"?5:20));
 const avoidWords=new Set((Array.isArray(body.avoid?.words)?body.avoid.words:[]).map(w=>clean(w,40)).filter(Boolean));
 const fresh=words.filter(w=>!avoidWords.has(w.word));
 const desiredTargets=fmt?(kind==="quiz"?count:kind==="reading"?Math.min(4,fmt.targets):kind==="listening"?Math.min(3,fmt.targets):fmt.targets):(kind==="quiz"?Math.min(4,Math.max(3,Math.ceil(count*0.5))):kind==="reading"?4:kind==="listening"?3:6);
 const targetCount=Math.min(words.length,desiredTargets);
 const hasFixed=Array.isArray(fixedTargets);
 let targets=hasFixed?fixedTargets.map(item=>typeof item==="string"?words.find(w=>w.word===item):words.find(w=>w.word===item?.word)).filter(Boolean):pickTargets(fresh,words,targetCount,kind!=="quiz");
 // Chỉ bù từ khi chưa có danh sách cố định; nếu không, retry sau lỗi COVERAGE sẽ chọn lại đúng những từ vừa bị bỏ.
 if(!hasFixed&&targets.length<targetCount){const have=new Set(targets.map(w=>w.word));targets=targets.concat(pickTargets(fresh.filter(w=>!have.has(w.word)),words.filter(w=>!have.has(w.word)),targetCount-targets.length,false))}
 const targetSet=new Set(targets.map(w=>w.word));
 const pool=sample(words.filter(w=>!targetSet.has(w.word)),14),fmtWord=w=>targetLabel(w.word)+(w.pinyin?"("+w.pinyin+")":"")+" = "+w.meaning;
 let plan="";
 if(kind==="quiz"){
  const foci=cycle(fmtId==="r_cloze"?FOCI_CLOZE:(low?FOCI_GRAMMAR_LOW:FOCI_GRAMMAR_HIGH),count),wordPlan=cycle(targets,count);
  plan="KẾ HOẠCH TỪNG CÂU, bắt buộc theo đúng thứ tự:\n"+wordPlan.map((w,i)=>"Câu "+(i+1)+": từ trọng tâm "+fmtWord(w)+(fmtId==="r_order"?"":"; trọng tâm kiểm tra: "+foci[i])).join("\n")+"\nGhi từ trọng tâm vào targetWord. Mỗi câu nên có bối cảnh riêng.";
 }else if(fmtId==="r_passage"||fmtId==="r_notice"||fmtId==="r_passage_cloze"){
  plan="KẾ HOẠCH CÂU HỎI: "+cycle(SKILLS_READ,count).map((skill,i)=>"Câu "+(i+1)+" hỏi "+skill).join("; ")+".";
 }else if(fmtId==="l_number")plan=numberFacts();
 else if(kind==="listening")plan="Audio dùng nhiều từ mục tiêu nhất có thể mà vẫn tự nhiên. Câu hỏi kiểm tra ít nhất một từ mục tiêu hoặc thông tin gắn trực tiếp với từ đó.";
 const minimumCoverage=targets.length?Math.ceil(targets.length*0.5):0;
 const targetUse=targets.length?(kind==="reading"?"Trong result.text (đoạn đọc chính), phải dùng ít nhất "+minimumCoverage+"/"+targets.length+" mục từ mục tiêu. Nếu một mục có nhiều cách viết ngăn bằng dấu /, chỉ cần dùng MỘT cách viết đúng tự nhiên; không chép dấu / vào bài. Không tính pinyin, bản dịch, usedWords, extraWords, title hoặc explanation.":kind==="listening"?"Trong audioScript[].text, phải nói ra ít nhất "+minimumCoverage+"/"+targets.length+" mục từ mục tiêu. Nếu một mục có nhiều cách viết ngăn bằng dấu /, chỉ cần dùng MỘT cách viết đúng tự nhiên. Không tính pinyin, bản dịch, usedWords hoặc explanation.":kind==="quiz"?"Trong toàn bộ nội dung câu hỏi và bốn options, phải dùng ít nhất "+minimumCoverage+"/"+targets.length+" mục từ mục tiêu; với mục có nhiều cách viết ngăn bằng dấu /, chỉ cần dùng một biến thể. Mỗi câu theo kế hoạch phải gắn với từ trọng tâm.":"Hãy dùng tự nhiên các từ mục tiêu trong nội dung đọc, nghe hoặc câu hỏi chính; với mục có nhiều cách viết ngăn bằng dấu /, chỉ cần dùng một biến thể. Không tính metadata."):"Không có từ mục tiêu riêng cho lượt này; hãy ưu tiên dùng tự nhiên các từ trong danh sách nguồn.";
 const repair=[];
 if(lastErr&&/phương án trùng nhau/i.test(lastErr))repair.push("SỬA LỖI TRÙNG PHƯƠNG ÁN: câu được nêu trong lỗi phải có bốn lựa chọn khác nhau thực sự. Tìm lựa chọn bị lặp, thay nó bằng một phương án nhiễu mới phù hợp; kiểm tra lại cả bốn options sau khi bỏ nhãn và dấu câu. Không đổi đáp án đúng; nếu cần đổi vị trí đáp án thì cập nhật answer chính xác.");
 if(lastErr&&/Chỉ dùng/i.test(lastErr))repair.push("SỬA LỖI THIẾU TỪ MỤC TIÊU: đưa từng từ đang thiếu vào câu có ngữ cảnh tự nhiên. Với biến thể trong ngoặc như 刀(子), dùng 刀 hoặc 刀子 nếu đúng nghĩa, không chép dấu ngoặc. Với 次, dùng trong cụm tự nhiên như 下一次、這次、每次、一次. Không bỏ qua từ thiếu, không nhồi từ vô nghĩa hoặc thêm vào metadata; bài đọc phải sửa result.text.");
 if(lastErr&&/Kiểm tra chéo/i.test(lastErr))repair.push("SỬA LỖI KIỂM TRA CHÉO: hãy tạo lại TOÀN BỘ JSON; các câu có nội dung được trích trong lỗi phải được thay bằng câu mới không mắc lỗi tương tự. Mỗi câu phải có DUY NHẤT một đáp án đúng, ba phương án còn lại sai rõ ràng; đáp án không được chép nguyên văn từ đề; câu hỏi phải trả lời được hoàn toàn từ nội dung đề.");
 if(lastErr&&/thân phận|quan hệ|dữ kiện|căn cứ/i.test(lastErr))repair.push("SỬA LỖI CÂU HỎI THIẾU CĂN CỨ: chỉ hỏi điều có thông tin xác nhận rõ trong câu dẫn. Nếu không có dữ kiện về nghề nghiệp, thân phận, quan hệ hoặc tính cách, hãy đổi sang câu hỏi về chi tiết thực sự được nêu; không được tự suy đoán.");
  if(lastErr&&/kết hợp từ|lượng từ|không tự nhiên|yêu cầu làm bài rõ ràng/i.test(lastErr))repair.push("SỬA LỖI NGÔN NGỮ: rà soát toàn bộ câu tiếng Hoa liên quan; sửa kết hợp động từ-danh từ, lượng từ, cấu trúc 把 và cách diễn đạt theo tiếng Hoa Đài Loan. Không chỉ thay từ mục tiêu; viết lại cả câu nếu cần. Mỗi câu trắc nghiệm phải có câu hỏi rõ ràng bên ngoài lời thoại.");
 const block=["\n=== YÊU CẦU ĐA DẠNG VÀ TẬN DỤNG TỪ VỰNG ===",sceneBlock(body,low),avoidBlock(body),"Từ MỤC TIÊU ưu tiên phải dùng: "+(targets.map(fmtWord).join("; ")||"(không có)"),targetUse,"NGƯỠNG ĐỘ PHỦ: "+(targets.length?minimumCoverage+"/"+targets.length+" mục từ phải xuất hiện trong nội dung chính.":"không áp dụng vì không có từ mục tiêu."),"Kho từ làm phương án nhiễu: "+(pool.map(w=>w.word).join("、")||"(không có)"),plan,RULES,repair.join("\n"),lastErr?"LỖI LẦN TRƯỚC: "+lastErr+". Hãy sửa trong JSON hoàn chỉnh lần này.":""].filter(Boolean).join("\n");
 const prompt=fmt?header(body,words)+"\nDạng bài: "+fmt.label+". "+fmt.spec+"\nCó CHÍNH XÁC "+count+" câu; answer là chỉ số 0-3. JSON: "+SHAPES[kind]+block:makePromptLegacy(kind,body,words)+block;
 return {prompt,fmt,fmtId,targets,count};
}
function toIndex(answer,options){
 if(Number.isInteger(answer))return answer;
 if(typeof answer==="string"){
  const value=answer.trim(),label=value.match(/^([A-D])(?:[.．、:：)）]|\s)/i);
  if(label)return label[1].toUpperCase().charCodeAt(0)-65;
  if(/^[A-D]$/i.test(value))return value.toUpperCase().charCodeAt(0)-65;
  if(/^\d+$/.test(value))return Number(value);
  const strip=option=>String(option).replace(/^\s*[A-D][.．、:：)）]\s*/,"").trim();
  let index=options.findIndex(option=>String(option).trim()===value);
  if(index<0)index=options.findIndex(option=>strip(option)===value);
  return index;
 }
 return -1;
}
function questionLists(result){
 const lists=[result?.questions,result?.listening?.questions,result?.reading?.questions,result?.languageQuestions].filter(Array.isArray);
 if(Array.isArray(result?.listening?.items))lists.push(result.listening.items.map(item=>item?.question).filter(Boolean));
 if(Array.isArray(result?.reading?.items))lists.push(result.reading.items.map(item=>item?.question).filter(Boolean));
 if(Array.isArray(result?.items))lists.push(result.items.map(item=>item?.question).filter(Boolean));
 return lists;
}
/* ================= Kiểm tra chất lượng ================= */
// Chữ chỉ có ở giản thể (bản đồ OpenCC tw2s/s2tw), đã loại các chữ vẫn hợp lệ trong phồn thể Đài Loan (游 托 台 制 表 面 ...).
const SIMPLIFIED=new Set("万与专业丛东丝丢两严丧个丰临为丽举义乌乐乔习乡书买乱争于亏亘亚产亩亲亵亸亿仅仆从仑仓仪们价众优伙会伛伞伟传伡伣伤伥伦伧伪伫体佣佥侠侣侥侦侧侨侩侪侬侭俣俦俨俩俪俫俭债倾偬偻偾偿傤傥傧储傩儿兑兖党兰关兴兹养兽冁内冈册写军农冯冲决况冻净凄凉减凑凛几凤凫凭凯击凿刍刘则刚创删别刬刭刹刽刾刿剀剂剐剑剥剧劝办务劢动励劲劳势勋勚匀匦匮区医华协单卖卢卤卧卫却卺厂厅历厉压厌厍厐厕厘厢厣厦厨厩厮县叁参叆叇双发变叙叠叶号叹叽吁吓吕吗吨听启吴呐呒呓呕呖呗员呙呛呜咏咙咛咝咤咨咸响哑哒哓哔哕哗哙哜哝哟唛唝唠唡唢唤啧啬啭啮啯啰啴啸喷喽喾嗫嗳嘘嘤嘱噜嚣团园囱围囵国图圆圣圹场坏块坚坛坜坝坞坟坠垄垅垆垒垦垩垫垭垯垱垲垴埘埙埚堑堕塆墙壮声壳壶壸处备复够头夸夺奁奂奋奖奥妆妇妈妩妪妫姗姹娄娅娆娇娈娱娲娴婳婴婵婶媪媭嫒嫔嫱嬷孙学孪宁宝实宠审宪宫宽宾寝对寻导寿将尔尘尝尧尴尸尽层屃屉届属屡屦屿岁岂岖岗岘岚岛岩岭岳岽岿峃峄峡峣峤峥峦崂崃崄崭嵘嵚嵝巅巩巯币帅师帏帐帘帜带帧帮帱帻帼幂并幺广庄庆庐庑库应庙庞废庼廪开异弃弑张弥弪弯弹强归当录彟彦彨彻径徕忆忏忧忾怀态怂怃怄怅怆怜总怼怿恋恒恳恶恸恹恺恻恼恽悦悫悬悭悮悯惊惧惨惩惫惬惭惮惯愠愤愦愿慑慭懑懒懔戆戋戏戗战戬戯户扑执扩扪扫扬扰抚抛抟抠抡抢护报担拟拢拣拥拦拧拨择挂挚挛挜挝挞挟挠挡挢挣挤挥挦捝捞损捡换捣据掳掴掷掸掺掼揽揾揿搀搁搂搄搅携摄摅摆摇摈摊撄撑撵撷撸撺擜擞擡攒敌敚敛敩数斋斓斗斩断无旧时旷旸昙昵昼昽显晋晓晔晕晖暂暅暧术朴机杀杂权杠条来杨杩杰极构枞枢枣枥枧枨枪枫枭柜柠柽栀栅标栈栉栊栋栌栎栏树栖栗样栾桠桡桢档桤桥桦桧桨桩桪梦梼梾梿检棁棂棱椁椝椟椠椢椤椫椭椮楼榄榅榇榈榉榝槚槛槟槠横樯樱橥橱橹橼檐檩欢欤欧歼殁殇残殒殓殚殡殴毁毂毕毙毡毵毶氇气氢氩氲汇汉污汤汹沄沟没沣沤沥沦沧沨沩沪泄泞泪泶泷泸泺泻泼泽泾洁洒洼浃浅浆浇浈浉浊测浍济浏浐浑浒浓浔浕涂涌涚涛涝涞涟涠涡涢涣涤润涧涨涩淀渊渌渍渎渐渑渔渖渗温湾湿溁溃溅溆溇滗滚滞滟滠满滢滤滥滦滨滩滪潆潇潋潍潜潨潴澛澜濑濒灏灭灯灵灾灿炀炉炖炜炝点炼炽烁烂烃烛烟烦烧烨烩烫烬热焕焖焘煴熏爱爷牍牦牵牺犊状犷犸犹狈狝狞独狭狮狯狰狱狲猃猎猕猡猪猫猬献獭玑玙玚玛玮环现玱玺珐珑珰珲琎琏琐琼瑶瑷瑸璎瓒瓮瓯电画畅畴疖疗疟疠疡疬疭疮疯疱疴痈痉痒痖痨痪痫痹瘅瘆瘗瘘瘪瘫瘾瘿癞癣癫皑皱皲盏盐监盖盗盘眍眦眬着睁睐睑睾瞆瞒瞩矫矶矾矿砀码砖砗砚砜砺砻砾础硁硕硖硗硙硚确硵硷碍碛碜碱礼祃祎祢祯祷祸禀禄禅离秃秆种积称秽秾稆税稣稳穑穞穷窃窍窎窑窜窝窥窦窭竖竞笃笋笔笕笺笼笾筑筚筛筜筝筹筼签筿简箓箦箧箨箩箪箫篑篓篮篯篱簖籁籴类籼粜粝粤粪粮糁糇糍紧絷縆纟纠纡红纣纤纥约级纨纩纪纫纬纭纮纯纰纱纲纳纴纵纶纷纸纹纺纻纼纽纾线绀绁绂练组绅细织终绉绊绋绌绍绎经绐绑绒结绔绕绖绗绘给绚绛络绝绞统绠绡绢绣绤绥绦继绨绩绪绫绬续绮绯绰绱绲绳维绵绶绷绸绹绺绻综绽绾绿缀缁缂缃缄缅缆缇缈缉缊缋缌缍缎缏缐缑缒缓缔缕编缗缘缙缚缛缜缝缞缟缠缡缢缣缤缥缦缧缨缩缪缫缬缭缮缯缰缱缲缳缴缵罂网罗罚罢罴羁羟羡翘翙翚耢耧耸耻聂聋职聍联聩聪肃肠肤肮肴肾肿胀胁胆胜胧胨胪胫胶脉脍脏脐脑脓脔脚脱脶脸腊腌腘腭腻腼腽腾膑膻臜舆舣舰舱舻艰艳艺节芈芗芜芦苁苇苈苋苌苍苎苏苹茎茏茑茔茕茧荆荐荙荚荛荜荝荞荟荠荡荣荤荥荦荧荨荩荪荫荬荭荮药莅莱莲莳莴莶获莸莹莺莼萚萝萤营萦萧萨葱蒀蒇蒉蒋蒌蒏蓝蓟蓠蓣蓥蓦蔂蔷蔹蔺蔼蕰蕲蕴薮藓蘖虏虑虚虫虬虮虱虽虾虿蚀蚁蚂蚃蚕蚝蚬蛊蛎蛏蛮蛰蛱蛲蛳蛴蜕蜗蜡蝇蝈蝉蝎蝼蝾螀螨蟏衅衔补衬衮袄袅袆袜袭袯装裆裈裢裣裤裥褛褴襕见观觃规觅视觇览觉觊觋觌觍觎觏觐觑觞触觯訚詟誉誊讠计订讣认讥讦讧讨让讪讫讬训议讯记讱讲讳讴讵讶讷许讹论讻讼讽设访诀证诂诃评诅识诇诈诉诊诋诌词诎诏诐译诒诓诔试诖诗诘诙诚诛诜话诞诟诠诡询诣诤该详诧诨诩诪诫诬语诮误诰诱诲诳说诵诶请诸诹诺读诼诽课诿谀谁谂调谄谅谆谇谈谉谊谋谌谍谎谏谐谑谒谓谔谕谖谗谘谙谚谛谜谝谞谟谠谡谢谣谤谥谦谧谨谩谪谫谬谭谮谯谰谱谲谳谴谵谶豮贝贞负贠贡财责贤败账货质贩贪贫贬购贮贯贰贱贲贳贴贵贶贷贸费贺贻贼贽贾贿赀赁赂赃资赅赆赇赈赉赊赋赌赍赎赏赐赑赒赓赔赕赖赗赘赙赚赛赜赝赞赟赠赡赢赣赪赵赶趋趱趸跃跄跖跞践跶跷跸跹跻踊踌踪踬踯蹑蹒蹰蹿躏躜躯车轧轨轩轪轫转轭轮软轰轱轲轳轴轵轶轷轸轹轺轻轼载轾轿辀辁辂较辄辅辆辇辈辉辊辋辌辍辎辏辐辑辒输辔辕辖辗辘辙辚辞辟辩辫边辽达迁过迈运还这进远违连迟迩迳适选逊递逦逻遗遥邓邝邬邮邹邺邻郁郏郐郑郓郦郧郸酂酝酦酱酽酾酿释鉴銮錾钅钆钇针钉钊钋钌钍钎钏钐钑钒钓钔钕钖钗钘钙钚钛钜钝钞钟钠钡钢钣钤钥钦钧钨钩钪钫钬钭钮钯钰钱钲钳钴钵钶钷钸钹钺钻钼钽钾钿铀铁铂铃铄铅铆铇铈铉铊铋铌铍铎铏铐铑铒铓铔铕铖铗铘铙铚铛铜铝铞铟铠铡铢铣铤铥铦铧铨铩铪铫铬铭铮铯铰铱铲铳铴铵银铷铸铹铺铻铼铽链铿销锁锂锃锄锅锆锇锈锉锊锋锌锍锎锏锐锑锒锓锔锕锖锗锘错锚锛锜锝锞锟锠锡锢锣锤锥锦锧锨锩锪锫锬锭键锯锰锱锲锳锴锵锶锷锸锹锺锻锼锽锾锿镀镁镂镃镄镅镆镇镈镉镊镋镌镍镎镏镐镑镒镓镔镕镖镗镘镙镚镛镜镝镞镟镠镡镢镣镤镥镦镧镨镩镪镫镬镭镮镯镰镱镲镳镴镵镶长门闩闪闫闬闭问闯闰闱闲闳间闵闶闷闸闹闺闻闼闽闾闿阀阁阂阃阄阅阆阇阈阉阊阋阌阍阎阏阐阑阒阓阔阕阖阗阘阙阚阛队阳阴阵阶际陆陇陈陉陕陦陧陨险随隐隶隽难雇雏雠雳雾霁霉霡霭靓靔静靥鞑鞒鞯鞲韦韧韨韩韪韫韬韵页顶顷顸项顺须顼顽顾顿颀颁颂颃预颅领颇颈颉颊颋颌颍颎颏颐频颒颓颔颕颖颗题颙颚颛颜额颞颟颠颡颢颣颤颥颦颧风飏飐飑飒飓飔飕飖飗飘飙飚飞飨餍饣饤饥饦饧饨饩饪饫饬饭饮饯饰饱饲饳饴饵饶饷饸饹饺饻饼饽饾饿馀馁馂馃馄馅馆馇馈馉馊馋馌馍馎馏馐馑馒馓馔馕马驭驮驯驰驱驲驳驴驵驶驷驸驹驺驻驼驽驾驿骀骁骂骃骄骅骆骇骈骉骊骋验骍骎骏骐骑骒骓骔骕骖骗骘骙骚骛骜骝骞骟骠骡骢骣骤骥骦骧髅髋髌鬓鬶魇魉鱼鱽鱾鱿鲀鲁鲂鲃鲄鲅鲆鲇鲈鲉鲊鲋鲌鲍鲎鲏鲐鲑鲒鲓鲔鲕鲖鲗鲘鲙鲚鲛鲜鲝鲞鲟鲠鲡鲢鲣鲤鲥鲦鲧鲨鲩鲪鲫鲬鲭鲮鲯鲰鲱鲲鲳鲴鲵鲶鲷鲸鲹鲺鲻鲼鲽鲾鲿鳀鳁鳂鳃鳄鳅鳆鳇鳈鳉鳊鳋鳌鳍鳎鳏鳐鳑鳒鳓鳔鳕鳖鳗鳘鳙鳚鳛鳜鳝鳞鳟鳠鳡鳢鳣鳤鸟鸠鸡鸢鸣鸤鸥鸦鸧鸨鸩鸪鸫鸬鸭鸮鸯鸰鸱鸲鸳鸴鸵鸶鸷鸸鸹鸺鸻鸼鸽鸾鸿鹀鹁鹂鹃鹄鹅鹆鹇鹈鹉鹊鹋鹌鹍鹎鹏鹐鹑鹒鹓鹔鹕鹖鹗鹘鹙鹚鹛鹜鹝鹞鹟鹠鹡鹢鹣鹤鹥鹦鹧鹨鹩鹪鹫鹬鹭鹮鹯鹰鹱鹲鹳鹴鹾麦麸麹麺黄黉黡黩黪黾鼋鼌鼍鼹齐齑齿龀龁龂龃龄龅龆龇龈龉龊龋龌龙龚龛龟鿎鿏鿒鿔么");
function findSimplified(text){
 const found=new Set(),s=String(text||"");
 for(const ch of s)if(SIMPLIFIED.has(ch))found.add(ch);
 if(/(?<![皇王太天])后/u.test(s))found.add("后");              // 以后/然后…; 皇后 vẫn hợp lệ
 if(/(?<![公英海千萬鄰鄉故一二三四五六七八九十兩幾百])里(?![長程約民辦])/u.test(s))found.add("里"); // 這里/哪里…; 公里、里長、里民 vẫn hợp lệ
 return [...found].slice(0,10);
}
function stripMd(v){if(typeof v==="string")return v.replace(/\*\*/g,"");if(Array.isArray(v))return v.map(stripMd);if(v&&typeof v==="object"){for(const k of Object.keys(v))v[k]=stripMd(v[k]);return v}return v}
const flat=s=>String(s||"").normalize("NFKC").replace(/[\s\p{P}\p{S}]/gu,"");
const hanBigrams=s=>{const t=String(s||"").normalize("NFKC").match(/[\u4e00-\u9fff]/g)||[],set=new Set();for(let i=0;i<t.length-1;i++)set.add(t[i]+t[i+1]);return set};
function sameQuestion(a,b){const A=hanBigrams(a),B=hanBigrams(b);if(A.size<6||B.size<6)return false;let hit=0;for(const g of A)if(B.has(g))hit++;return hit/(A.size+B.size-hit)>=0.6}
function coverageTextOf(kind,fmtId,result){
 const qText=q=>[q?.question,...(q?.options||[])].join(" "),audio=a=>(Array.isArray(a)?a:[]).map(line=>String(line?.text||"")).join(" ");
 if(kind==="reading")return String(result.text||"")+(fmtId==="r_passage_cloze"?" "+(result.questions||[]).map(qText).join(" "):"");
 if(kind==="listening")return Array.isArray(result.items)?result.items.map(item=>audio(item.audioScript)).join(" "):audio(result.audioScript);
 if(kind==="quiz")return (Array.isArray(result.questions)?result.questions:[]).map(qText).join(" ");
 return JSON.stringify(result);
}
const lineText=a=>(Array.isArray(a)?a:[]).map(line=>(line?.speaker?line.speaker+"：":"")+String(line?.text||"")).join("\n");
function collectUnits(kind,result){
 const units=[],add=(q,context,lang)=>{if(q&&typeof q==="object"&&Array.isArray(q.options))units.push({q,context:context||"",lang:Boolean(lang)})};
 if(kind==="exam"){
  (result.listening?.items||[]).forEach(item=>add(item?.question,lineText(item?.audioScript)));
  (result.reading?.items||[]).forEach(item=>add(item?.question,String(item?.text||"")));
  (result.languageQuestions||[]).forEach(q=>add(q,"",true));
 }else if(kind==="listening"&&Array.isArray(result.items))result.items.forEach(item=>add(item?.question,lineText(item?.audioScript)));
 else if(kind==="listening")(result.questions||[]).forEach(q=>add(q,lineText(result.audioScript)));
 else if(kind==="reading")(result.questions||[]).forEach(q=>add(q,String(result.text||"")));
 else(result.questions||[]).forEach(q=>add(q,"",true));
 return units;
}
// lang=true: câu ngôn ngữ độc lập (quiz hoặc languageQuestions của exam) → áp dụng thêm kiểm tra khung câu hỏi/đáp án.
function localIssue(kind,q,lang){
 const stem=String(q.question||"");
 if((stem.match(/請問/g)||[]).length>=2)return "phần câu hỏi「請問」bị lặp hai lần";
 if(kind!=="quiz"&&!lang)return "";
 const outside=stem.replace(/「[^」]*」|『[^』]*』|“[^”]*”|"[^"]*"/gu," ");
 if(!/(?:請問|請選|哪|什麼|為什麼|誰|幾|多少|怎麼|意思|表示|符合|正確|錯誤|_{2,}|＿{2,}|（\s*[1-4]?\s*）|[①②③④])/u.test(outside))return "chưa có yêu cầu làm bài rõ ràng ngoài lời thoại";
 const meaning=stem.match(/[「『]([^」』]+)[」』].{0,16}(?:意思是什麼|是什麼意思)/u);
 if(meaning&&q.options.some(o=>flat(o)===flat(meaning[1])))return "đáp án chỉ lặp lại chính từ được hỏi nghĩa";
 const right=flat(q.options[q.answer]);
 if(hanCount(right)>=8&&flat(stem).includes(right))return "đáp án đúng chép nguyên văn câu trong đề";
 return "";
}
// Lượt 2: để model giải lại từng câu mà KHÔNG thấy đáp án; lệch đáp án hoặc báo mơ hồ thì câu đó bị loại.
async function verifyUnits(env,units){
 const verdict=new Map(),letters="ABCD";
 for(let start=0;start<units.length;start+=8){
  const group=units.slice(start,start+8);
  // Gom ngữ cảnh trùng nhau (ví dụ nhiều câu hỏi cùng một đoạn đọc) để không lặp lại cả đoạn cho từng câu.
  const contexts=[],contextId=new Map();
  group.forEach(u=>{if(u.context&&!contextId.has(u.context)){contextId.set(u.context,contexts.length);contexts.push(u.context)}});
  const head=contexts.map((c,i)=>"=== Ngữ cảnh "+(i+1)+" ===\n"+c).join("\n\n");
  const body=(head?head+"\n\n":"")+group.map((u,i)=>"[#"+(i+1)+"]"+(u.context?" (dùng Ngữ cảnh "+(contextId.get(u.context)+1)+")":"")+"\nCâu hỏi: "+u.q.question+"\n"+u.q.options.map((o,j)=>letters[j]+". "+o).join("\n")).join("\n\n");
  const prompt="Hãy GIẢI ĐỀ trắc nghiệm tiếng Hoa Đài Loan dưới đây như một thí sinh cẩn thận. Với mỗi câu, chỉ dựa vào ngữ cảnh và câu hỏi: viết reason (1 câu ngắn nêu bằng chứng) rồi chọn choice là A/B/C/D. Nếu có từ 2 đáp án cùng đúng, không đáp án nào đúng, hoặc thiếu dữ kiện để kết luận thì đặt ok=false; ngược lại ok=true.\nTrả JSON: {\"results\":[{\"n\":1,\"reason\":\"...\",\"choice\":\"A\",\"ok\":true}]} với đủ "+group.length+" câu.\n\n"+body;
  try{
   const out=await callCloudflareAI(env,prompt,null,{system:"Bạn là giáo viên tiếng Hoa Đài Loan chấm và giải đề trắc nghiệm. Chỉ trả về một JSON object hợp lệ, không Markdown.",temperature:0,provider:"cloudflare"});
   (Array.isArray(out?.results)?out.results:[]).forEach(r=>{const u=group[Number(r?.n)-1];if(u)verdict.set(u.q,{choice:String(r.choice||"").trim().toUpperCase().charAt(0),ok:r.ok!==false,reason:clean(String(r.reason||""),160)})});
  }catch(error){console.warn("[verify] bỏ qua lượt kiểm tra chéo:",error instanceof Error?error.message:String(error))}
 }
 return verdict;
}
// salvage=true (quiz): loại câu lỗi và để vòng lặp tạo bù. Ngược lại: ném lỗi để tạo lại, riêng lần thử cuối thì chấp nhận và ghi nhận số câu bị cờ.
async function qualityGate(env,kind,result,{salvage=false,last=false}={}){
 const units=collectUnits(kind,result),verdict=await verifyUnits(env,units),problems=[];
 units.forEach((u,i)=>{
  const reasons=[],local=localIssue(kind,u.q,u.lang),v=verdict.get(u.q);
  if(local)reasons.push(local);
  if(v){const key="ABCD"[u.q.answer];if(!v.ok)reasons.push("kiểm tra chéo: mơ hồ hoặc thiếu dữ kiện"+(v.reason?" ("+v.reason+")":""));else if(v.choice!==key)reasons.push("kiểm tra chéo chọn "+(v.choice||"?")+" nhưng đáp án ghi là "+key+(v.reason?" ("+v.reason+")":""))}
  if(reasons.length)problems.push({q:u.q,n:i+1,reason:reasons.join("; ")});
 });
 const stat={verified:verdict.size,total:units.length,flagged:problems.length,dropped:0};
 if(!problems.length)return stat;
 // Log để theo dõi tỷ lệ câu bị cờ trong Worker Logs và chỉnh prompt verify nếu quá gắt.
 console.warn("[quality] flagged",JSON.stringify({kind,flagged:problems.length,total:units.length,items:problems.map(p=>({n:p.n,reason:p.reason}))}));
 if(salvage){const bad=new Set(problems.map(p=>p.q));result.questions=result.questions.filter(q=>!bad.has(q));stat.dropped=bad.size;return stat}
 if(!last)throw new Error("Kiểm tra chéo phát hiện câu có vấn đề: "+problems.map(p=>"câu "+p.n+" 「"+clean(String(p.q.question||""),60)+"」 – "+p.reason).join(" | ")+". Hãy tạo lại toàn bộ JSON và tránh đúng các lỗi này.");
 return stat;
}

function checkResult(kind,ctx,result){
 const {fmt,fmtId,targets,count}=ctx;
 if(!result||typeof result!=="object"||Array.isArray(result))throw new Error("Kết quả AI không hợp lệ.");
 stripMd(result);
 const lists=questionLists(result);
 const stripLabel=option=>String(option).replace(/^\s*[A-D][.．、:：)）]\s*/,"").trim();
  lists.forEach(list=>list.forEach(question=>{
   if(!Array.isArray(question.options))return;
   const options=question.options.map(stripLabel),text=stripLabel(question.answerText||""),byText=text?options.indexOf(text):-1;
   question.answer=byText>=0&&byText===options.lastIndexOf(text)?byText:toIndex(question.answer,question.options);
   question.options=options;delete question.answerText;
  }));
 const actualQuestionCount=kind==="listening"&&Array.isArray(result.items)?result.items.length:result.questions?.length||0;
 if(kind!=="exam"&&actualQuestionCount!==count)throw new Error("AI tạo "+actualQuestionCount+"/"+count+" câu.");
 lists.forEach(list=>list.forEach((question,index)=>{
  if(!Array.isArray(question.options)||question.options.length!==4)throw new Error("Câu "+(index+1)+" không đủ 4 phương án.");
  if(!(question.answer>=0&&question.answer<=3))throw new Error("Câu "+(index+1)+" có answer không hợp lệ.");
  const optionKey=option=>String(option).normalize("NFKC").toLocaleLowerCase().replace(/^\s*[a-d][.．、:：)）]\s*/,"").replace(/[\s\p{P}\p{S}]/gu,"");const distinct=question.options.map(optionKey);if(new Set(distinct).size!==4){const repeated=question.options.filter((option,i)=>distinct.indexOf(distinct[i])!==i);throw new Error("Câu "+(index+1)+" có phương án trùng nhau sau khi bỏ nhãn, khoảng trắng và dấu câu: "+[...new Set(repeated)].join(" / ")+". Hãy thay bằng phương án khác hẳn.");}
  if(!String(question.question||"").trim())throw new Error("Câu "+(index+1)+" thiếu nội dung.");
 }));
 if(kind==="exam"){
  const listenItems=result.listening?.items,readItems=result.reading?.items;
  if(!Array.isArray(listenItems)||listenItems.length!==5)throw new Error("Mini đề cần đúng 5 audio nghe riêng biệt.");
  if(!Array.isArray(readItems)||readItems.length!==5)throw new Error("Mini đề cần đúng 5 văn bản đọc riêng biệt.");
  if(!Array.isArray(result.languageQuestions)||result.languageQuestions.length!==10)throw new Error("Phần ngôn ngữ cần đúng 10 câu.");
  listenItems.forEach((item,index)=>{
   if(!Array.isArray(item.audioScript)||!item.audioScript.length)throw new Error("Audio nghe số "+(index+1)+" bị thiếu.");
   if(hanCount(item.audioScript.map(line=>line.text||"").join(""))<20)throw new Error("Audio nghe số "+(index+1)+" quá ngắn.");
   if(!item.question||typeof item.question!=="object")throw new Error("Audio nghe số "+(index+1)+" thiếu câu hỏi riêng.");
  });
  readItems.forEach((item,index)=>{
   if(hanCount(item.text||"")<15)throw new Error("Văn bản đọc số "+(index+1)+" quá ngắn.");
   if(!item.question||typeof item.question!=="object")throw new Error("Văn bản đọc số "+(index+1)+" thiếu câu hỏi riêng.");
  });
 }
 if(kind==="listening"){
  const validateAudio=(audioScript,index)=>{
   if(!Array.isArray(audioScript)||!audioScript.length)throw new Error("Audio nghe số "+index+" bị thiếu.");
   const chars=hanCount(audioScript.map(line=>line.text||"").join(""));
   if(fmt&&chars<fmt.minChars)throw new Error("Audio nghe số "+index+" quá ngắn ("+chars+" chữ Hán, cần ít nhất "+fmt.minChars+").");
   if((fmtId==="l_announce"||fmtId==="l_response")&&audioScript.length!==1)throw new Error("Dạng này chỉ được có một lượt lời.");
  };
  if(Array.isArray(result.items)){
   if(result.items.length!==count)throw new Error("Bài nghe cần đúng "+count+" audio, hiện có "+result.items.length+".");
   result.items.forEach((item,index)=>{validateAudio(item.audioScript,index+1);if(!item.question||typeof item.question!=="object")throw new Error("Audio nghe số "+(index+1)+" thiếu câu hỏi.");if(fmtId==="l_response"&&item.question.options?.some(option=>hanCount(option)<2))throw new Error("Câu đáp quá ngắn ở audio "+(index+1)+".");});
  }else{
   validateAudio(result.audioScript,1);
   if(fmtId==="l_response"&&result.questions[0].options.some(option=>hanCount(option)<2))throw new Error("Câu đáp quá ngắn.");
  }
 }
 if(fmtId==="r_passage_cloze"){const passage=String(result.text||"");for(const n of ["1","2","3","4"])if(!new RegExp("[（(]"+n+"[）)]").test(passage))throw new Error("Đoạn văn thiếu chỗ trống（"+n+"）.")}
 if(fmtId==="r_order")result.questions.forEach((question,index)=>{if(!/[①②③]/.test(question.question))throw new Error("Câu "+(index+1)+" thiếu mảnh đánh số ①②③.")});
 if(kind==="reading"&&hanCount(result.text||"")<15)throw new Error("Đoạn đọc quá ngắn.");
  const serialized=JSON.stringify(result),coverageText=coverageTextOf(kind,fmtId,result);
 const used=targets.filter(word=>hasTargetForm(coverageText,word.word)).length,required=targets.length?Math.ceil(targets.length*0.5):0;
 const missing=targets.filter(word=>!hasTargetForm(coverageText,word.word)).map(word=>targetLabel(word.word));
  ctx.coverage=targets.length?used+"/"+targets.length:"";
  if(targets.length&&used<required&&!ctx.soft){const error=new Error("Chỉ dùng "+used+"/"+targets.length+" từ mục tiêu trong nội dung chính; cần ít nhất "+required+". Còn thiếu: "+missing.join("、")+".");error.code="COVERAGE";error.usedWords=targets.filter(word=>hasTargetForm(coverageText,word.word)).map(word=>word.word);throw error}
  const simplified=findSimplified(serialized);
  if(simplified.length)throw new Error("Có chữ giản thể ("+simplified.join("、")+"); hãy chuyển toàn bộ nội dung tiếng Hoa sang phồn thể Đài Loan.");
}
function finalize(kind,ctx,result){
 if(kind==="listening"&&Array.isArray(result.items))result.items.forEach(item=>{if(!item.fullText)item.fullText=(item.audioScript||[]).map(line=>line.text).join("。")});
 else if(kind==="listening"&&!result.fullText)result.fullText=result.audioScript.map(line=>line.text).join("。");
 if(kind==="exam"&&Array.isArray(result.listening?.items))result.listening.items.forEach(item=>{if(!item.fullText)item.fullText=item.audioScript.map(line=>line.text).join("。")});
 result.usedWords=ctx.targets.filter(word=>hasTargetForm(coverageTextOf(kind,ctx.fmtId,result),word.word)).map(word=>word.word);
 if(ctx.fmtId!=="r_order")questionLists(result).forEach(list=>list.forEach(question=>{const correct=question.options[question.answer],options=sample(question.options,4);question.options=options;question.answer=options.indexOf(correct)}));
 return result;
}

function makePromptLegacy(kind, body, words) {
  const vocab = words.map(w => [w.word,w.pinyin,w.meaning,w.example].filter(Boolean).join(" | ")).join("\n");
  const counts = { reading: 5, listening: 1, quiz: 10, exam: 20 };
  const count = kind === "quiz"
    ? Math.max(1, Math.min(30, Math.round(Number(body.questionCount) || 10)))
    : (counts[kind] || 10);
  const level = clean(body.level,30) || "TOCFL A1";
  const common = "Bạn là chuyên gia biên soạn học liệu TOCFL bằng tiếng Hoa Đài Loan. BẮT BUỘC dùng 繁體中文（臺灣正體字） trong TOÀN BỘ tiêu đề, đoạn văn, lời thoại, câu hỏi, phương án và ví dụ; tuyệt đối không dùng 简体字. Dùng từ vựng và cách diễn đạt tự nhiên tại Đài Loan.\n" +
    "Cấp độ đề: " + level + ". Nội dung, ngữ pháp, độ dài câu và độ khó của từ ngoài danh sách phải phù hợp cấp độ này.\n" +
    "Chủ đề: " + (clean(body.topic,100) || "Đời sống hằng ngày") + ".\n" +
    "Phạm vi từ vựng được chọn: " + clean(body.vocabularyScope,100) + ". Chỉ sử dụng từ trong danh sách nguồn thuộc đúng phạm vi đã chọn; chỉ được thêm hư từ/chức năng thiết yếu để câu tự nhiên. Không đưa từ vựng cấp cao hơn vào phương án gây nhiễu.\n" +
    "Yêu cầu thêm: " + (clean(body.instructions,1600) || "Phù hợp trình độ.") + ".\n" +
    "Từ vựng nguồn (từ | pinyin | nghĩa | ví dụ):\n" + (vocab || "(không có)") + "\n" +
    "Biên soạn theo dạng bài luyện TOCFL: ngữ cảnh thực tế, chỉ dẫn ngắn, câu hỏi rõ, 4 lựa chọn A-D, chỉ một đáp án đúng, phương án nhiễu hợp lý và cùng cấp độ. Không sao chép đề thi có bản quyền, không tuyên bố đây là đề thi chính thức. Tất cả tiếng Hoa dùng phồn thể. Trả JSON hợp lệ, không Markdown.";
  if (kind === "reading") return common + "\nTạo một bài đọc hiểu theo phong cách TOCFL cấp " + level + ". Tự chọn độ dài đoạn đọc đủ tự nhiên và đủ thông tin để trả lời câu hỏi, không ép số chữ. JSON: {title,text,pinyin,translation,usedWords:[...],extraWords:[...],questions:[{question,translation,options:[4 lựa chọn],explanation,answerText,answer:0}]} Có đúng " + count + " câu. answer là chỉ số 0-3.";
  if (kind === "listening") return common + "\nTạo MỘT câu hỏi nghe hiểu độc lập theo đúng kiểu một item trong phần nghe TOCFL cấp " + level + ". Mỗi lượt phát audio chỉ đi kèm DUY NHẤT 1 câu hỏi và 4 lựa chọn A-D. Không tạo 5 câu hỏi cho cùng một audio, không chia một audio thành nhiều câu.\nĐộ dài audio phải đủ thông tin để trả lời câu hỏi, không được cụt hoặc quá ngắn: tạo hội thoại tự nhiên khoảng 3-4 lượt lời (hoặc một thông báo/độc thoại ngắn tương đương), có bối cảnh rõ, ít nhất 2 chi tiết thông tin có ích, độ dài tổng thể khoảng 35-65 chữ Hán ở A1/A2 và tăng tự nhiên theo cấp độ. Tránh lời thoại chỉ có một câu chào hỏi hoặc một câu trả lời đơn giản. Câu hỏi chỉ kiểm tra MỘT thông tin trọng tâm có thể nghe được trực tiếp (ví dụ: thời gian, địa điểm, người nói định làm gì, lý do, số lượng); đáp án phải được audio hỗ trợ rõ ràng. Các lựa chọn nhiễu hợp lý nhưng không mơ hồ.\nJSON: {title,audioScript:[{speaker,text,pinyin,translation}],fullText,fullPinyin,translation,usedWords:[...],extraWords:[...],questions:[{question,translation,options:[4 lựa chọn],explanation,answerText,answer:0}]}. Mảng questions phải có CHÍNH XÁC 1 phần tử; answer là chỉ số 0-3. Không thêm câu hỏi phụ.";
  if (kind === "quiz") return common + "\nTạo bộ câu hỏi ngôn ngữ độc lập theo các dạng thường gặp trong TOCFL cấp " + level + ": chọn từ/cụm từ phù hợp trong ngữ cảnh, hoàn thành hội thoại/câu, chọn câu dùng đúng ngữ pháp, chọn từ đồng nghĩa/trái nghĩa nếu phù hợp cấp độ, và hiểu cách dùng từ. Phân bố dạng câu đa dạng, không cần bài đọc. Mỗi câu phải có đúng 4 lựa chọn A-D, chỉ một đáp án đúng; các phương án nhiễu phải cùng loại từ/ngữ pháp và cùng cấp độ, không được dùng lựa chọn vô lý. Tránh lặp lại cùng một cấu trúc hỏi. JSON: {title,questions:[{question,translation,options:[4 lựa chọn],explanation,answerText,answer:0,targetWord}]} Có CHÍNH XÁC " + count + " câu; answer là chỉ số từ 0 đến 3.";
  return common + "\nTạo một MINI ĐỀ TỔNG HỢP theo phong cách TOCFL cấp " + level + ", tổng cộng CHÍNH XÁC 20 câu gồm 3 phần. PHẦN 1 NGHE: đúng 5 item trong listening.items; MỖI item có audioScript riêng (hội thoại 2 người, 3-4 lượt lời, hoặc thông báo ngắn), và CHỈ 1 question gắn với audio đó. Không dùng chung một audio cho nhiều câu. Các item phải có bối cảnh và mục tiêu nghe khác nhau (thời gian, địa điểm, người, hoạt động, lý do, số liệu). PHẦN 2 ĐỌC: đúng 5 item trong reading.items; MỖI item có một văn bản riêng (tin nhắn, thông báo, lịch, quảng cáo hoặc đoạn ngắn) và CHỈ 1 question gắn với văn bản đó. Không dùng một đoạn văn chung cho cả 5 câu. PHẦN 3 NGÔN NGỮ: đúng 10 câu độc lập trong languageQuestions, phân bố từ vựng và ngữ pháp đa dạng. Mọi câu đều có đúng 4 options và 1 đáp án đúng. Độ dài, từ vựng, ngữ pháp phải phù hợp cấp độ; với A1 ưu tiên câu ngắn và văn bản rõ. JSON: {title,listening:{items:[{audioScript:[{speaker,text,pinyin,translation}],fullText,question:{question,translation,options:[4 lựa chọn],explanation,answerText,answer:0}}],usedWords:[...]},reading:{items:[{text,pinyin,translation,question:{question,translation,options:[4 lựa chọn],explanation,answerText,answer:0}}],usedWords:[...]},languageQuestions:[{question,translation,options:[4 lựa chọn],explanation,answerText,answer:0,targetWord}],usedWords:[...],extraWords:[...]}.";
}
async function callCloudflareAI(env, prompt, providerTrace, opts = {}) {
  const systemPrompt = opts.system || "Bạn là trợ lý tạo học liệu TOCFL bằng tiếng Hoa Đài Loan. BẮT BUỘC sử dụng 繁體中文（臺灣正體字） trong toàn bộ nội dung tiếng Hoa; tuyệt đối không dùng 简体字. Ưu tiên từ vựng, chính tả, dấu câu và cách diễn đạt tự nhiên tại Đài Loan. Chỉ trả về một JSON object hợp lệ, không Markdown, không giải thích bên ngoài JSON.";
  const model = "@cf/zai-org/glm-4.7-flash";
  const openRouterModel = "openrouter/free";
  const hasCloudflare = Boolean(env.AI && typeof env.AI.run === "function");
  const hasOpenRouter = Boolean(env.OPENROUTER_API_KEY);
  let output;

  const runOpenRouterFallback = async (reason) => {
    if (!hasOpenRouter) {
      const error = new Error("Cloudflare Workers AI gặp lỗi" + (reason ? " (" + reason + ")" : "") + " và chưa cấu hình OPENROUTER_API_KEY để dự phòng.");
      error.code = "AI_PROVIDER_UNAVAILABLE";
      throw error;
    }

    let response;
    try {
      response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: {
          "Authorization": "Bearer " + env.OPENROUTER_API_KEY,
          "Content-Type": "application/json",
          "HTTP-Referer": "https://votand6.github.io/hoc-tieng-trung/",
          "X-Title": "Hoc Tieng Trung - TOCFL"
        },
        body: JSON.stringify({
          model: openRouterModel,
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: prompt }
          ],
          response_format: { type: "json_object" },
          temperature: opts.temperature ?? 0.2,
          max_tokens: 8192
        })
      });
    } catch (networkError) {
      const detail = networkError instanceof Error ? networkError.message : String(networkError);
      const error = new Error("Cloudflare Workers AI gặp lỗi" + (reason ? " (" + reason + ")" : "") + "; OpenRouter dự phòng không kết nối được: " + detail.slice(0, 300));
      error.code = "AI_PROVIDER_UNAVAILABLE";
      throw error;
    }

    if (!response.ok) {
      const detail = (await response.text()).slice(0, 350);
      const error = new Error("Cloudflare Workers AI gặp lỗi" + (reason ? " (" + reason + ")" : "") + "; OpenRouter dự phòng HTTP " + response.status + ": " + detail);
      error.status = response.status;
      error.code = "AI_PROVIDER_UNAVAILABLE";
      throw error;
    }

    try {
      output = await response.json();
    } catch (parseError) {
      const detail = parseError instanceof Error ? parseError.message : String(parseError);
      const error = new Error("OpenRouter dự phòng trả về dữ liệu không phải JSON hợp lệ: " + detail.slice(0, 250));
      error.code = "AI_PROVIDER_INVALID_RESPONSE";
      throw error;
    }

    if (output?.error || !output?.choices?.[0]?.message?.content) {
      const detail = output?.error?.message || "không có nội dung trong choices[0].message.content";
      const error = new Error("OpenRouter dự phòng không trả về nội dung hợp lệ: " + String(detail).slice(0, 300));
      error.code = "AI_PROVIDER_INVALID_RESPONSE";
      throw error;
    }

    if (providerTrace) providerTrace.add("OpenRouter/free (fallback)");
  };

  if (hasCloudflare) {
    try {
      output = await env.AI.run(model, {
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: prompt }
        ],
        response_format: { type: "json_object" },
        chat_template_kwargs: { enable_thinking: false },
        temperature: opts.temperature ?? 0.2,
        max_completion_tokens: 8192
      });

      const cloudflareErrors = Array.isArray(output?.errors) ? output.errors : (output?.errors ? [output.errors] : []);
      if (output == null || output?.success === false || output?.error || cloudflareErrors.length > 0) {
        const detail = output?.error?.message || output?.error || cloudflareErrors.map(item => item?.message || JSON.stringify(item)).join("; ") || "Workers AI không trả về kết quả thành công";
        throw new Error(String(detail));
      }

      if (providerTrace) providerTrace.add("Cloudflare Workers AI (primary)");
    } catch (cloudflareError) {
      const reason = cloudflareError instanceof Error ? cloudflareError.message : String(cloudflareError);
      console.warn("[AI provider] Cloudflare Workers AI primary failed; trying OpenRouter fallback", reason);

      if (hasOpenRouter) {
        await runOpenRouterFallback(reason.slice(0, 300));
      } else {
        const error = new Error("Cloudflare Workers AI gặp lỗi: " + reason.slice(0, 350) + ". Chưa cấu hình OPENROUTER_API_KEY để dự phòng.");
        error.code = "AI_PROVIDER_UNAVAILABLE";
        throw error;
      }
    }
  } else if (hasOpenRouter) {
    await runOpenRouterFallback("chưa cấu hình Workers AI binding AI");
  } else {
    const error = new Error("Chưa cấu hình nhà cung cấp AI. Cần Workers AI binding tên AI hoặc secret OPENROUTER_API_KEY.");
    error.code = "AI_PROVIDER_UNAVAILABLE";
    throw error;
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
    if(/^(length|max_tokens|max_output_tokens|token_limit)$/i.test(String(finishReason))){const error=new Error("AI đã chạm giới hạn đầu ra trước khi hoàn tất JSON.");error.code="AI_OUTPUT_TRUNCATED";throw error;}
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
    const hitOutputLimit=/^(length|max_tokens|max_output_tokens|token_limit)$/i.test(String(finishReason));
    const incompleteObject=text.trimStart().startsWith("{")&&!objectText;
    if(hitOutputLimit||incompleteObject){
      const error=new Error("AI đã tạo nội dung quá dài và JSON chưa hoàn tất (kết thúc: "+finishReason+"). Worker sẽ tự chia nhỏ lượt tạo.");
      error.code="AI_OUTPUT_TRUNCATED";
      throw error;
    }
    throw new Error("AI trả về dữ liệu chưa phải JSON hoàn chỉnh (kết thúc: " + finishReason + "). Hãy thử tạo lại; nếu vẫn lỗi, kiểm tra Worker Logs.");
  }
}
function isAdmin(request,env){const supplied=request.headers.get("X-Admin-Key")||"",expected=env.ADMIN_KEY||"";if(!expected||!supplied||supplied.length!==expected.length)return false;let diff=0;for(let i=0;i<expected.length;i++)diff|=supplied.charCodeAt(i)^expected.charCodeAt(i);return diff===0}
function validDeckResult(kind,result){
 if(!result||typeof result!=="object"||Array.isArray(result))return false;
 const lists=kind==="exam"
  ? [result.listening?.questions,result.reading?.questions,result.languageQuestions,
     Array.isArray(result.listening?.items)?result.listening.items.map(item=>item?.question):null,
     Array.isArray(result.reading?.items)?result.reading.items.map(item=>item?.question):null]
  : kind==="listening"&&Array.isArray(result.items)
    ? [result.items.map(item=>item?.question)]
    : [result.questions];
 return lists.some(list=>Array.isArray(list)&&list.some(q=>{
  const question=typeof q?.question==="string"?q.question:typeof q?.text==="string"?q.text:"";
  const options=Array.isArray(q?.options)?q.options:Array.isArray(q?.choices)?q.choices:[];
  return question.trim().length>0&&options.length>=2;
 }));
}
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === "OPTIONS") return new Response(null,{headers:CORS_HEADERS});
    if (url.pathname === "/api/formats" && request.method === "GET")
      return json({ok:true,byLevel:FORMAT_LEVELS,formats:Object.entries(FORMATS).map(([id,format])=>({id,kind:format.kind,label:format.label,count:format.count}))});
    if (url.pathname === "/api/tts" && request.method === "POST")
      return handleTTS(request, env);
    if (url.pathname === "/api/health" && request.method === "GET")
      return json({ok:true,service:"hoc-tieng-trung-ai",workerVersion:"2026-12-21-cloudflare-primary-free-router-v2",provider:env.AI&&typeof env.AI.run==="function"?"Cloudflare Workers AI (primary)":env.OPENROUTER_API_KEY?"OpenRouter free router (only available)":"Chưa cấu hình",model:env.AI&&typeof env.AI.run==="function"?"@cf/zai-org/glm-4.7-flash":env.OPENROUTER_API_KEY?"openrouter/free":null,fallback:Boolean(env.AI&&typeof env.AI.run==="function"&&env.OPENROUTER_API_KEY),fallbackModel:env.AI&&typeof env.AI.run==="function"&&env.OPENROUTER_API_KEY?"openrouter/free":null,configured:Boolean((env.AI&&typeof env.AI.run==="function")||env.OPENROUTER_API_KEY),database:Boolean(env.DB),tts:Boolean(env.AZURE_TTS_KEY&&env.AZURE_TTS_REGION&&env.ALLOWED_ORIGIN),audioCache:Boolean(env.AUDIO)});
    if (url.pathname === "/api/decks" && request.method === "GET") {
      if(!env.DB)return json({ok:false,error:"Chưa cấu hình D1 binding DB."},500);
      try{const limit=Math.min(50,Math.max(1,Number.parseInt(url.searchParams.get("limit")||"50",10)||50)),offset=Math.max(0,Number.parseInt(url.searchParams.get("offset")||"0",10)||0);const {results}=await env.DB.prepare("SELECT id, kind, title, level, topic, saved_at, json_extract(result,'$._format') AS format FROM decks ORDER BY saved_at DESC LIMIT ? OFFSET ?").bind(limit+1,offset).all();const rows=results||[],hasMore=rows.length>limit;if(hasMore)rows.pop();return json({ok:true,decks:rows,nextOffset:offset+rows.length,hasMore})}catch(e){return json({ok:false,error:"Không đọc được kho đề: "+(e instanceof Error?e.message:String(e))},500)}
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
      if (!body || typeof body !== "object" || Array.isArray(body)) return json({error:"Dữ liệu yêu cầu không hợp lệ."},400);
      if (JSON.stringify(body).length > 24000) return json({error:"Yêu cầu quá lớn. Hãy giảm số từ hoặc ví dụ trong kho từ."},413);
      const words = normalizeWords(body.vocabulary);
      if (!words.length) return json({error:"Chưa nhận được từ vựng hợp lệ. Hãy chọn hoặc tải CSV trước."},400);
      const aiProviders = new Set(), qstat = {verified:0,total:0,flagged:0,dropped:0};
      const addStat = s => { if(!s)return; for(const k of Object.keys(qstat))qstat[k]+=s[k]||0; };
      // Sau lỗi COVERAGE chỉ giữ các từ đã dùng được; nếu không từ nào dùng được thì giữ nguyên danh sách cũ.
      const retryTargets = (error, fixed) => error?.code==="COVERAGE"&&error.usedWords?.length ? error.usedWords : fixed;
      let ctx, result, lastError = "", shortfall = 0;
      if (kind === "listening" && Math.max(1,Math.min(10,Math.round(Number(body.questionCount)||1))) > 1) {
        const total = Math.max(1,Math.min(10,Math.round(Number(body.questionCount)||1)));
        const items = [], usedWords = new Set(), extraWords = new Set(), allTargets = [];
        let firstTitle = "", lastCtx = null;
        for (let itemIndex=0; itemIndex<total; itemIndex++) {
          const prevAvoid = body.avoid && typeof body.avoid === "object" ? body.avoid : {};
          const itemBody = {...body,questionCount:1,avoid:{
            ...prevAvoid,
            words:[...(Array.isArray(prevAvoid.words)?prevAvoid.words:[]),...allTargets.map(word=>word.word)],
            openings:[...(Array.isArray(prevAvoid.openings)?prevAvoid.openings:[]),...items.map(item=>String(item.fullText||"").slice(0,30))]
          }};
          let itemCtx, itemResult, lastItemError = "", fixedTargets = null, succeeded = false;
          for (let attempt=0; attempt<3; attempt++) {
            try {
              itemCtx = prepare(kind,itemBody,words,lastItemError,fixedTargets);
              if(!fixedTargets)fixedTargets=itemCtx.targets;
              itemCtx.soft = attempt===2;
              itemResult = await callCloudflareAI(env,itemCtx.prompt,aiProviders);
              checkResult(kind,itemCtx,itemResult);
              addStat(await qualityGate(env,kind,itemResult,{last:attempt===2}));
              succeeded = true;
              break;
            } catch(error) {
              if (error?.code === "AI_PROVIDER_UNAVAILABLE" || error?.code === "AI_PROVIDER_INVALID_RESPONSE") throw error;
              lastItemError = error instanceof Error ? error.message : String(error);
              fixedTargets = retryTargets(error,fixedTargets);
              if(attempt===2)throw new Error("Audio "+(itemIndex+1)+"/"+total+": "+lastItemError+" (đã thử 3 lần)");
            }
          }
          if(!succeeded)throw new Error("Không tạo được audio "+(itemIndex+1)+"/"+total+".");
          itemResult = finalize(kind,itemCtx,itemResult);
          if(!firstTitle)firstTitle=itemResult.title||"";
          items.push({
            audioScript:itemResult.audioScript,
            fullText:itemResult.fullText||"",
            fullPinyin:itemResult.fullPinyin||"",
            translation:itemResult.translation||"",
            question:itemResult.questions[0]
          });
          itemCtx.targets.forEach(word=>allTargets.push(word));
          (itemResult.extraWords||[]).forEach(word=>extraWords.add(String(word)));
          lastCtx=itemCtx;
        }
        result={title:firstTitle||body.title||"Bài nghe TOCFL",items,usedWords:Array.from(usedWords),extraWords:Array.from(extraWords)};
        ctx={...lastCtx,count:total,targets:allTargets,coverage:"",soft:true};
        checkResult(kind,ctx,result);
      } else if (kind === "quiz") {
        const total = Math.max(5,Math.min(30,Math.round(Number(body.questionCount)||10)));
        const questions = [], usedWords = new Set(), extraWords = new Set(), allTargets = [];
        const batchQueue = [];
        for (let offset=0; offset<total; offset+=5) batchQueue.push(Math.min(5,total-offset));
        let completedBatches = 0, extraRounds = 0, firstTitle = "";
        while (batchQueue.length) {
          const batchCount = batchQueue.shift();
          const groupLabel = "Nhóm câu "+(completedBatches+1);
          const prevAvoid = body.avoid && typeof body.avoid === "object" ? body.avoid : {};
          const batchBody = {...body,_internalQuizBatch:true,questionCount:batchCount,avoid:{
            ...prevAvoid,
            words:[...(Array.isArray(prevAvoid.words)?prevAvoid.words:[]),...allTargets.map(word=>word.word)],
            openings:[...(Array.isArray(prevAvoid.openings)?prevAvoid.openings:[]),...questions.slice(-12).map(q=>clean(q.question,30))]
          }};
          let batchCtx, batchResult, batchError = "", truncationError = "", succeeded = false, fixedTargets = null;
          for (let attempt=0; attempt<3; attempt++) {
            try {
              batchCtx = prepare(kind,batchBody,words,batchError,fixedTargets);
              if(!fixedTargets)fixedTargets=batchCtx.targets;
              batchCtx.soft = attempt===2;
              batchResult = await callCloudflareAI(env,batchCtx.prompt,aiProviders);
              checkResult(kind,batchCtx,batchResult);
              addStat(await qualityGate(env,kind,batchResult,{salvage:true}));
              batchError = "";
              succeeded = true;
              break;
            } catch (error) {
              if (error?.code === "AI_PROVIDER_UNAVAILABLE" || error?.code === "AI_PROVIDER_INVALID_RESPONSE") throw error;
              batchError = error instanceof Error ? error.message : String(error);
              fixedTargets = retryTargets(error,fixedTargets);
              if (error?.code === "AI_OUTPUT_TRUNCATED") {
                if (attempt === 0) continue;
                truncationError = batchError;
                break;
              }
              if (attempt === 2) throw new Error(groupLabel+": "+batchError+" (đã thử 3 lần)");
            }
          }
          if (!succeeded) {
            if (truncationError && batchCount > 1) {
              const left = Math.ceil(batchCount/2), right = batchCount-left;
              batchQueue.unshift(left,right);
              console.warn("[AI quiz] Split truncated batch", {group:groupLabel,size:batchCount,left,right});
              continue;
            }
            throw new Error(groupLabel+": "+(truncationError||batchError)+(truncationError?" (đã thử lại và không thể chia nhỏ thêm)":""));
          }
          const kept = [];
          for (const q of batchResult.questions) if (![...questions,...kept].some(old=>sameQuestion(old.question,q.question))) kept.push(q);
          if (!firstTitle) firstTitle = batchResult.title || "";
          questions.push(...kept);
          (batchResult.extraWords||[]).forEach(word=>extraWords.add(String(word)));
          allTargets.push(...batchCtx.targets);
          ctx = batchCtx;
          completedBatches++;
          const missing = batchCount-kept.length;
          if (missing>0 && extraRounds<3) { extraRounds++; batchQueue.push(missing); }
        }
        if (!questions.length) throw new Error("Không tạo được câu nào đạt chuẩn kiểm tra chéo. Hãy bấm tạo lại.");
        shortfall = total-questions.length;
        result = {title:firstTitle||body.title||"Bộ câu hỏi TOCFL",questions,usedWords:Array.from(usedWords),extraWords:Array.from(extraWords)};
        ctx = {...ctx,count:questions.length,targets:allTargets,coverage:"",soft:true};
        checkResult(kind,ctx,result);
      } else {
        let fixedTargets = null;
        for (let attempt=0; attempt<3; attempt++) {
          try {
            ctx = prepare(kind,body,words,lastError,fixedTargets);
            if(!fixedTargets)fixedTargets=ctx.targets;
            ctx.soft = attempt===2;
            result = await callCloudflareAI(env,ctx.prompt,aiProviders);
            checkResult(kind,ctx,result);
            addStat(await qualityGate(env,kind,result,{last:attempt===2}));
            lastError = "";
            break;
          } catch (error) {
            if (error?.code === "AI_PROVIDER_UNAVAILABLE" || error?.code === "AI_PROVIDER_INVALID_RESPONSE") throw error;
            lastError = error instanceof Error ? error.message : String(error);
            fixedTargets = retryTargets(error,fixedTargets);
            if (attempt===2) throw new Error(lastError+" (đã thử 3 lần; hãy bấm tạo lại)");
          }
        }
      }
      result = finalize(kind,ctx,result);
      return json({ok:true,type:kind,result,meta:{
        inputWords:words.length,format:ctx.fmtId||null,coverage:ctx.coverage||"",
        questionCount:result.questions?.length||result.items?.length,quality:{checked:qstat.verified,of:qstat.total,flagged:qstat.flagged,dropped:qstat.dropped,shortfall},provider:Array.from(aiProviders).join(" → ")||"Không xác định",model:[...(aiProviders.has("Cloudflare Workers AI (primary)")?["@cf/zai-org/glm-4.7-flash"]:[]),...(aiProviders.has("OpenRouter/free (fallback)")?["openrouter/free"]:[])].join(" + ")||"@cf/zai-org/glm-4.7-flash"
      }});
    } catch(error) {
      return json({error:error instanceof Error ? error.message : "Lỗi máy chủ không xác định."},error?.status||500);
    }
  }
};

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
 reading:"{title,text,pinyin,translation,usedWords:[...],extraWords:[...],questions:[{question,translation,options:[4 lựa chọn],answer:0,explanation}]}",
 listening:"{title,audioScript:[{speaker,text,pinyin,translation}],fullText,fullPinyin,translation,usedWords:[...],extraWords:[...],questions:[{question,translation,options:[4 lựa chọn],answer:0,explanation}]}",
 quiz:"{title,questions:[{question,translation,options:[4 lựa chọn],answer:0,explanation,targetWord}]}"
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
const RULES=["QUY TẮC CHẤT LƯỢNG:","- Dùng từ MỤC TIÊU đúng nghĩa và tự nhiên trong NỘI DUNG TIẾNG HOA CHÍNH; không liệt kê khô cứng và không chỉ ghi từ vào metadata.","- Với bài đọc, từ mục tiêu phải xuất hiện nguyên dạng trong result.text; riêng dạng điền từ có thể xuất hiện trong chỗ trống/đáp án đúng gắn với đoạn văn.","- Với bài nghe, từ mục tiêu phải được nói ra trong audioScript[].text; không tính pinyin, bản dịch hoặc metadata.","- Với trắc nghiệm, từ mục tiêu phải thực sự xuất hiện trong question hoặc options; không chỉ ghi vào targetWord, usedWords hay phần giải thích.","- Mọi câu hỏi ở TẤT CẢ dạng bài phải có đúng 4 options khác nhau về nội dung. Sau khi bỏ nhãn A-D, chuẩn hóa khoảng trắng và dấu câu, không được có hai lựa chọn giống nhau; không lặp một đáp án chỉ bằng cách đổi nhãn hoặc thêm dấu câu.","- Nếu hai lựa chọn vô tình trùng nhau, hãy thay một phương án nhiễu bằng một lựa chọn khác hẳn, cùng loại và cùng cấp độ; giữ nguyên answer index nếu đáp án đúng không đổi.","- Chỉ có 1 đáp án đúng. Đáp án đúng không được dài hoặc chi tiết hơn phương án sai một cách lộ liễu.","- Phương án nhiễu hợp lý nhưng sai rõ trong ngữ cảnh; không yêu cầu kiến thức ngoài bài.","- Mỗi câu hỏi phải có đủ dữ kiện để xác định đáp án từ chính câu dẫn, hội thoại hoặc văn bản; không bắt người học đoán từ tên nhân vật hay kiến thức đời sống.","- Không hỏi một nhân vật là ai, là người như thế nào, làm nghề gì hoặc có quan hệ gì nếu dữ kiện trong bài không nêu rõ vai trò, nghề nghiệp, quan hệ hoặc đặc điểm đó.","- Với câu hỏi 為什麼, bài phải nêu nguyên nhân thật sự; không dùng đáp án lặp lại câu hỏi hoặc kiểu “因為今天有空” nếu bài không giải thích vì sao có thời gian.","- Từ mục tiêu phải được đưa vào câu hoặc đoạn văn một cách tự nhiên; nếu là chữ đơn như 場, phải đặt trong từ ghép tự nhiên, không chèn rời rạc.",
"- Kiểm tra kết hợp từ (搭配詞) theo tiếng Hoa Đài Loan: chọn đúng động từ, lượng từ và danh từ; không ghép từ chỉ vì cần đủ từ mục tiêu.",
"- Không dùng lượng từ sai hoặc thiếu lượng từ; ví dụ 酸辣湯 dùng 喝一碗酸辣湯, món ăn có thể dùng 一道菜/這道菜; không viết 吃道酸辣湯.",
"- Phân biệt lượng từ chỉ công trình/không gian và đồ vật: dùng 這間房間的窗戶, không dùng 這間窗戶; dùng 把窗戶關起來.",
"- Mỗi câu trắc nghiệm phải có phần câu hỏi rõ ràng bên ngoài lời thoại; không chỉ đưa hội thoại rồi bỏ quên câu hỏi. Câu hỏi phải xác định đúng một kỹ năng hoặc chi tiết cần tìm.",
"- Trước khi trả JSON, tự đọc lại toàn bộ đoạn hội thoại như người bản xứ Đài Loan; sửa câu gượng, quan hệ nguyên nhân-kết quả không hợp lý và chi tiết không liên quan.","- CẤM tạo câu hỏi hỏi nghĩa mà đáp án đúng chỉ chép lại nguyên từ đang được hỏi; nếu hỏi「X」的意思是什麼, đáp án phải giải thích bằng từ/cụm từ khác.","- Bốn lựa chọn phải khác nhau về Ý NGHĨA, không chỉ khác vài chữ; loại bỏ phương án đồng nghĩa hoặc gần như đồng nghĩa.","- Không tự bịa nghĩa từ: 草 không có nghĩa là沙拉; 名冊 là danh sách tên, không phải chính từ 名冊.","- Kiểm tra logic người gửi/nhận, đồ vật chứa bên trong, tiền bạc, thời gian và hành động; không tạo tình huống vô lý.","- Không tạo câu bị cắt cụt hoặc trợ từ vô nghĩa như 房租啦; không dùng cấu trúc sai như 有名很多學生.","- Không hỏi nội dung trò chuyện, lý do hoặc cảm xúc nếu bài không nêu rõ dữ kiện.","- Mỗi câu hỏi dùng cách hỏi khác nhau, không lặp cùng một khuôn.","- Tiền tệ dùng 元 hoặc NT$; địa danh và văn hóa phù hợp Đài Loan.","- usedWords chỉ liệt kê từ nguồn đã dùng thật; extraWords là từ ngoài danh sách. explanation viết tiếng Việt một câu ngắn, nêu bằng chứng; translation viết tiếng Việt ngắn gọn.","- TOÀN BỘ chữ Hán trong nội dung, tiêu đề, câu hỏi, lựa chọn và lời thoại phải là 繁體中文（臺灣正體字）; tuyệt đối không có 简体字.","- Ưu tiên chính tả và từ ngữ Đài Loan như 臺灣、機車、捷運、計程車; không tự đổi sang cách viết giản thể hoặc từ ngữ đặc trưng Trung Quốc đại lục.","- Trước khi trả JSON, rà soát từng trường tiếng Hoa để bảo đảm thống nhất phồn thể Đài Loan."].join("\n");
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
function prepare(kind,body,words,lastErr="",fixedTargets=null){
 const formatId=clean(body.format,40),fmt=FORMATS[formatId]?.kind===kind?FORMATS[formatId]:null,fmtId=fmt?formatId:"";
 const level=clean(body.level,30)||"TOCFL A1",low=/A1|A2|Novice/i.test(level);
 const count=kind==="quiz"?Math.max(1,Math.min(30,Math.round(Number(body.questionCount)||fmt?.count||10))):kind==="listening"?Math.max(1,Math.min(10,Math.round(Number(body.questionCount)||fmt?.count||1))):(fmt?.count??(kind==="reading"?5:20));
 const avoidWords=new Set((Array.isArray(body.avoid?.words)?body.avoid.words:[]).map(w=>clean(w,40)).filter(Boolean));
 const fresh=words.filter(w=>!avoidWords.has(w.word));
 const desiredTargets=fmt?(kind==="quiz"?count:kind==="reading"?Math.min(4,fmt.targets):kind==="listening"?Math.min(3,fmt.targets):fmt.targets):(kind==="quiz"?Math.min(4,Math.max(3,Math.ceil(count*0.5))):kind==="reading"?4:kind==="listening"?3:6);
 const targetCount=Math.min(words.length,desiredTargets);
 const targets=Array.isArray(fixedTargets)?fixedTargets.map(item=>typeof item==="string"?words.find(w=>w.word===item):words.find(w=>w.word===item?.word)).filter(Boolean):sample(fresh.length>=targetCount?fresh:words,targetCount),targetSet=new Set(targets.map(w=>w.word));
 const pool=sample(words.filter(w=>!targetSet.has(w.word)),14),fmtWord=w=>targetLabel(w.word)+(w.pinyin?"("+w.pinyin+")":"")+" = "+w.meaning;
 let plan="";
 if(kind==="quiz"){
  const foci=cycle(fmtId==="r_cloze"?FOCI_CLOZE:(low?FOCI_GRAMMAR_LOW:FOCI_GRAMMAR_HIGH),count),wordPlan=cycle(targets,count);
  plan="KẾ HOẠCH TỪNG CÂU, bắt buộc theo đúng thứ tự:\n"+wordPlan.map((w,i)=>"Câu "+(i+1)+": từ trọng tâm "+fmtWord(w)+(fmtId==="r_order"?"":"; trọng tâm kiểm tra: "+foci[i])).join("\n")+"\nGhi từ trọng tâm vào targetWord. Mỗi câu nên có bối cảnh riêng.";
 }else if(fmtId==="r_passage"||fmtId==="r_notice"||fmtId==="r_passage_cloze"){
  plan="KẾ HOẠCH CÂU HỎI: "+cycle(SKILLS_READ,count).map((skill,i)=>"Câu "+(i+1)+" hỏi "+skill).join("; ")+".";
 }else if(fmtId==="l_number")plan=numberFacts();
 else if(kind==="listening")plan="Audio dùng nhiều từ mục tiêu nhất có thể mà vẫn tự nhiên. Câu hỏi kiểm tra ít nhất một từ mục tiêu hoặc thông tin gắn trực tiếp với từ đó.";
 const minimumCoverage=targets.length?Math.ceil(targets.length*0.6):0;
 const targetUse=targets.length?(kind==="reading"?"Trong result.text (đoạn đọc chính), phải dùng ít nhất "+minimumCoverage+"/"+targets.length+" mục từ mục tiêu. Nếu một mục có nhiều cách viết ngăn bằng dấu /, chỉ cần dùng MỘT cách viết đúng tự nhiên; không chép dấu / vào bài. Không tính pinyin, bản dịch, usedWords, extraWords, title hoặc explanation.":kind==="listening"?"Trong audioScript[].text, phải nói ra ít nhất "+minimumCoverage+"/"+targets.length+" mục từ mục tiêu. Nếu một mục có nhiều cách viết ngăn bằng dấu /, chỉ cần dùng MỘT cách viết đúng tự nhiên. Không tính pinyin, bản dịch, usedWords hoặc explanation.":kind==="quiz"?"Trong toàn bộ nội dung câu hỏi và bốn options, phải dùng ít nhất "+minimumCoverage+"/"+targets.length+" mục từ mục tiêu; với mục có nhiều cách viết ngăn bằng dấu /, chỉ cần dùng một biến thể. Mỗi câu theo kế hoạch phải gắn với từ trọng tâm.":"Hãy dùng tự nhiên các từ mục tiêu trong nội dung đọc, nghe hoặc câu hỏi chính; với mục có nhiều cách viết ngăn bằng dấu /, chỉ cần dùng một biến thể. Không tính metadata."):"Không có từ mục tiêu riêng cho lượt này; hãy ưu tiên dùng tự nhiên các từ trong danh sách nguồn.";
 const repair=[];
 if(lastErr&&/phương án trùng nhau/i.test(lastErr))repair.push("SỬA LỖI TRÙNG PHƯƠNG ÁN: câu được nêu trong lỗi phải có bốn lựa chọn khác nhau thực sự. Tìm lựa chọn bị lặp, thay nó bằng một phương án nhiễu mới phù hợp; kiểm tra lại cả bốn options sau khi bỏ nhãn và dấu câu. Không đổi đáp án đúng; nếu cần đổi vị trí đáp án thì cập nhật answer chính xác.");
 if(lastErr&&/Chỉ dùng/i.test(lastErr))repair.push("SỬA LỖI THIẾU TỪ MỤC TIÊU: đưa từng từ đang thiếu vào câu có ngữ cảnh tự nhiên. Với biến thể trong ngoặc như 刀(子), dùng 刀 hoặc 刀子 nếu đúng nghĩa, không chép dấu ngoặc. Với 次, dùng trong cụm tự nhiên như 下一次、這次、每次、一次. Không bỏ qua từ thiếu, không nhồi từ vô nghĩa hoặc thêm vào metadata; bài đọc phải sửa result.text.");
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
function collectMainChineseText(kind,result){
 if(kind==="quiz")return (Array.isArray(result.questions)?result.questions:[]).map(q=>[q?.question,...(q?.options||[])].join(" ")).join("\n");
 if(kind==="reading")return [result.text,...(result.questions||[]).map(q=>[q?.question,...(q?.options||[])].join(" "))].join("\n");
 if(kind==="listening"){
  const audio=Array.isArray(result.items)?result.items.map(item=>(item.audioScript||[]).map(line=>line?.text||"").join(" ")).join("\n"):(result.audioScript||[]).map(line=>line?.text||"").join(" ");
  return [audio,...(Array.isArray(result.items)?result.items.map(item=>[item.question?.question,...(item.question?.options||[])].join(" ")): (result.questions||[]).map(q=>[q?.question,...(q?.options||[])].join(" ")))].join("\n");
 }
 return JSON.stringify(result);
}
function validateNaturalTaiwaneseChinese(kind,ctx,result){
 const text=collectMainChineseText(kind,result);
 const checks=[
  {pattern:/吃(?:了)?道(?:酸辣湯|玉米濃湯|魚丸湯|湯麵)/u,message:"Dùng sai động từ/lượng từ với món canh. Hãy sửa thành 喝一碗酸辣湯 hoặc cách diễn đạt tự nhiên tương ứng."},
  {pattern:/吃(?:了)?(?:一碗)?酸辣湯/u,message:"酸辣湯 là món canh; trong ngữ cảnh thông thường hãy dùng 喝（了）一碗酸辣湯."},
  {pattern:/(?:這間|那間|一間)窗戶/u,message:"Sai kết hợp lượng từ: không dùng 這間窗戶. Hãy viết 這間房間的窗戶 hoặc cách diễn đạt phù hợp."},
  {pattern:/這棟窗戶/u,message:"Sai kết hợp danh từ: hãy viết 這棟大樓的窗戶 hoặc cách diễn đạt phù hợp."},
  {pattern:/(?<!把)窗戶關起來/u,message:"Cấu trúc đóng cửa sổ chưa tự nhiên/thiếu 把. Hãy viết 把窗戶關起來 hoặc 把窗戶關上."},
  {pattern:/一半的時間是空的/u,message:"Cách nói 一半的時間是空的 không tự nhiên và không rõ nghĩa; hãy nêu thời gian cụ thể, ví dụ 我下午有時間."}
 ];
 checks.push({pattern:/菜單.{0,18}[「『]草[」』].{0,18}(?:沙拉|生菜)/u,message:"草 không có nghĩa là沙拉; hãy dùng đúng tên món ăn."},{pattern:/房東寄來的信封.{0,35}(?:房租|租金)/u,message:"Quan hệ người gửi/nhận và nội dung phong bì không hợp logic."},{pattern:/房租啦/u,message:"Cụm 房租啦 bị cụt/ngữ cảnh không rõ."},{pattern:/有名很多學生/u,message:"Sai cấu trúc; hãy dùng 有很多學生 hoặc cách diễn đạt tự nhiên."});
 for(const check of checks)if(check.pattern.test(text))throw new Error("Phát hiện cách dùng tiếng Hoa không tự nhiên: "+check.message+" Hãy sửa toàn bộ câu liên quan.");
 if(kind==="quiz"){
  const questions=Array.isArray(result.questions)?result.questions:[];
  questions.forEach((question,index)=>{
   const stem=String(question?.question||"");
   const normalize=value=>String(value||"").normalize("NFKC").replace(/[\\s\\p{P}\\p{S}]/gu,"");
   const meaning=stem.match(/[「『]([^」』]+)[」』].{0,16}(?:的意思是什麼|意思是什麼|是什麼意思)/u);
   if(meaning&&Array.isArray(question.options)&&question.options.some(option=>normalize(option)===normalize(meaning[1])))throw new Error("Câu "+(index+1)+" hỏi nghĩa của「"+meaning[1]+"」nhưng một phương án chỉ lặp lại chính từ đó. Hãy thay bằng lời giải nghĩa thực sự.");
   const outsideDialogue=stem.replace(/「[^」]*」|『[^』]*』|“[^”]*”|"[^"]*"/gu," ");
   const hasQuestionTask=/(?:請問|請選|哪一個|哪一句|哪一種|哪裡|什麼|為什麼|誰|幾點|多少|怎麼|怎麼樣|哪一棟|做什麼|正在做什麼|意思是|表示什麼|符合|不符合|正確的是|錯誤的是|____|（[1-4]）)/u.test(outsideDialogue);
   if(!hasQuestionTask)throw new Error("Câu "+(index+1)+" chỉ có hội thoại/miêu tả, chưa có yêu cầu làm bài rõ ràng bên ngoài lời thoại. Hãy bổ sung câu hỏi cụ thể, ví dụ「請問：家豪想吃什麼？」");
   if(/(?:聊天內容是什麼|在聊什麼|聊什麼事情)/u.test(outsideDialogue)&&!/(?:聊(?:了|著)?(?:天氣|工作|電影|電視|學校|生活|旅行|照片|房東|房租|經驗|計畫)|聊到.{1,12})/u.test(text))throw new Error("Câu "+(index+1)+" hỏi nội dung trò chuyện nhưng bài không nêu họ đã nói về chuyện gì. Hãy đổi câu hỏi hoặc bổ sung thông tin hội thoại cụ thể.");
  });
 }
}
function checkResult(kind,ctx,result){
 const {fmt,fmtId,targets,count}=ctx;
 if(!result||typeof result!=="object"||Array.isArray(result))throw new Error("Kết quả AI không hợp lệ.");
 validateNaturalTaiwaneseChinese(kind,ctx,result);
 const lists=questionLists(result);
 lists.forEach(list=>list.forEach(question=>{
  if(!Array.isArray(question.options))return;
  question.answer=toIndex(question.answer,question.options);
  question.options=question.options.map(option=>String(option).replace(/^\s*[A-D][.．、:：)）]\s*/,""));
 }));
 const actualQuestionCount=kind==="listening"&&Array.isArray(result.items)?result.items.length:result.questions?.length||0;
 if(kind!=="exam"&&actualQuestionCount!==count)throw new Error("AI tạo "+actualQuestionCount+"/"+count+" câu.");
 lists.forEach(list=>list.forEach((question,index)=>{
  if(!Array.isArray(question.options)||question.options.length!==4)throw new Error("Câu "+(index+1)+" không đủ 4 phương án.");
  if(!(question.answer>=0&&question.answer<=3))throw new Error("Câu "+(index+1)+" có answer không hợp lệ.");
  const optionKey=option=>String(option).normalize("NFKC").toLocaleLowerCase().replace(/^\s*[a-d][.．、:：)）]\s*/,"").replace(/[\s\p{P}\p{S}]/gu,"");const distinct=question.options.map(optionKey);if(new Set(distinct).size!==4){const repeated=question.options.filter((option,i)=>distinct.indexOf(distinct[i])!==i);throw new Error("Câu "+(index+1)+" có phương án trùng nhau sau khi bỏ nhãn, khoảng trắng và dấu câu: "+[...new Set(repeated)].join(" / ")+". Hãy thay bằng phương án khác hẳn.");}
  if(!String(question.question||"").trim())throw new Error("Câu "+(index+1)+" thiếu nội dung.");
  {
   const stem=String(question.question||"");
   const asksIdentity=/(?:是什麼人|是怎樣的人|是怎麼樣的人|是什麼樣的人|做什麼工作|從事什麼工作|什麼職業|的工作是什麼|的職業是什麼|和.{1,12}是什麼關係)/u.test(stem);
   let evidence=stem;
   if(kind==="reading")evidence=String(result.text||"");
   else if(kind==="listening"){
    evidence=Array.isArray(result.items)?result.items.map(item=>(item.audioScript||[]).map(line=>line.text||"").join(" ")).join(" "):(result.audioScript||[]).map(line=>line.text||"").join(" ");
   }
   const identityMatch=stem.match(/([\u4e00-\u9fff]{2,3})(?=是什麼人|是怎樣的人|是怎麼樣的人|是什麼樣的人|做什麼工作|從事什麼工作|什麼職業|的工作是什麼|的職業是什麼)/u);
   const relationMatch=stem.match(/([\u4e00-\u9fff]{2,3})和([\u4e00-\u9fff]{2,3})是什麼關係/u);
   const names=[identityMatch?.[1],...(relationMatch?[relationMatch[1],relationMatch[2]]:[])].filter(Boolean);
   const clue=/(?:是|叫|擔任|當|的|和|跟).{0,10}(?:老師|教師|學生|同學|朋友|家人|姐姐|妹妹|哥哥|弟弟|爸爸|媽媽|父母|兄弟|姐妹|夫妻|老闆|店員|員工|同事|醫生|護士|司機|工人|房東|房客|鄰居|客人|顧客|服務生|警察|大學生|中學生|國中生|高中生|很熱心|很善良|很認真|很開朗|很害羞|很友善|喜歡幫助別人|常常幫助別人)|(?:老師|教師|學生|同學|朋友|家人|姐姐|妹妹|哥哥|弟弟|爸爸|媽媽|父母|兄弟|姐妹|夫妻|老闆|店員|員工|同事|醫生|護士|司機|工人|房東|房客|鄰居|客人|顧客|服務生|警察).{0,8}(?:是|的)?/u;
   const evidenceSentences=evidence.split(/[。！？!?；\n]/u);
   const hasIdentityEvidence=names.length?names.some(name=>evidenceSentences.some(sentence=>sentence.includes(name)&&clue.test(sentence))):clue.test(stem);
   if(asksIdentity&&!hasIdentityEvidence)throw new Error("Câu "+(index+1)+" hỏi thân phận, nghề nghiệp hoặc quan hệ nhưng bài không nêu dữ kiện xác nhận rõ về nhân vật. Hãy đổi sang câu hỏi có căn cứ trực tiếp.");
  }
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
 const serialized=JSON.stringify(result);
 let coverageText="";
 if(kind==="reading"){coverageText=String(result.text||"");if(fmtId==="r_passage_cloze")coverageText+=" "+(result.questions||[]).map(question=>[question.question,...(question.options||[])].join(" ")).join(" ");}
 else if(kind==="listening")coverageText=Array.isArray(result.items)?result.items.map(item=>(Array.isArray(item.audioScript)?item.audioScript:[]).map(line=>String(line?.text||"")).join(" ")).join(" "):(Array.isArray(result.audioScript)?result.audioScript:[]).map(line=>String(line?.text||"")).join(" ");
 else if(kind==="quiz")coverageText=(Array.isArray(result.questions)?result.questions:[]).map(question=>{if(!question||typeof question!=="object")return "";const {targetWord,...content}=question;return [content.question,...(content.options||[])].join(" ")}).join(" ");
 else coverageText=serialized;
 const used=targets.filter(word=>hasTargetForm(coverageText,word.word)).length,required=targets.length?Math.ceil(targets.length*0.6):0;
 const missing=targets.filter(word=>!hasTargetForm(coverageText,word.word)).map(word=>targetLabel(word.word));
 if(targets.length&&used<required)throw new Error("Chỉ dùng "+used+"/"+targets.length+" từ mục tiêu trong nội dung chính; cần ít nhất "+required+". Còn thiếu: "+missing.join("、")+".");
 ctx.coverage=targets.length?used+"/"+targets.length:"";
 if(/[这们说话读书时间来见后发为会学国门车东长开关问题过还让听买卖错吗给从经边进没]/.test(serialized))throw new Error("Có chữ giản thể; hãy chuyển toàn bộ nội dung tiếng Hoa sang phồn thể Đài Loan.");
}
function finalize(kind,ctx,result){
 if(kind==="listening"&&Array.isArray(result.items))result.items.forEach(item=>{if(!item.fullText)item.fullText=(item.audioScript||[]).map(line=>line.text).join("。")});
 else if(kind==="listening"&&!result.fullText)result.fullText=result.audioScript.map(line=>line.text).join("。");
 if(kind==="exam"&&Array.isArray(result.listening?.items))result.listening.items.forEach(item=>{if(!item.fullText)item.fullText=item.audioScript.map(line=>line.text).join("。")});
 if(!Array.isArray(result.usedWords)||!result.usedWords.length)result.usedWords=ctx.targets.filter(word=>hasTargetForm(JSON.stringify(result),word.word)).map(word=>word.word);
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
  if (kind === "reading") return common + "\nTạo một bài đọc hiểu theo phong cách TOCFL cấp " + level + ". Tự chọn độ dài đoạn đọc đủ tự nhiên và đủ thông tin để trả lời câu hỏi, không ép số chữ. JSON: {title,text,pinyin,translation,usedWords:[...],extraWords:[...],questions:[{question,translation,options:[4 lựa chọn],answer:0,explanation}]} Có đúng " + count + " câu. answer là chỉ số 0-3.";
  if (kind === "listening") return common + "\nTạo MỘT câu hỏi nghe hiểu độc lập theo đúng kiểu một item trong phần nghe TOCFL cấp " + level + ". Mỗi lượt phát audio chỉ đi kèm DUY NHẤT 1 câu hỏi và 4 lựa chọn A-D. Không tạo 5 câu hỏi cho cùng một audio, không chia một audio thành nhiều câu.\nĐộ dài audio phải đủ thông tin để trả lời câu hỏi, không được cụt hoặc quá ngắn: tạo hội thoại tự nhiên khoảng 3-4 lượt lời (hoặc một thông báo/độc thoại ngắn tương đương), có bối cảnh rõ, ít nhất 2 chi tiết thông tin có ích, độ dài tổng thể khoảng 35-65 chữ Hán ở A1/A2 và tăng tự nhiên theo cấp độ. Tránh lời thoại chỉ có một câu chào hỏi hoặc một câu trả lời đơn giản. Câu hỏi chỉ kiểm tra MỘT thông tin trọng tâm có thể nghe được trực tiếp (ví dụ: thời gian, địa điểm, người nói định làm gì, lý do, số lượng); đáp án phải được audio hỗ trợ rõ ràng. Các lựa chọn nhiễu hợp lý nhưng không mơ hồ.\nJSON: {title,audioScript:[{speaker,text,pinyin,translation}],fullText,fullPinyin,translation,usedWords:[...],extraWords:[...],questions:[{question,translation,options:[4 lựa chọn],answer:0,explanation}]}. Mảng questions phải có CHÍNH XÁC 1 phần tử; answer là chỉ số 0-3. Không thêm câu hỏi phụ.";
  if (kind === "quiz") return common + "\nTạo bộ câu hỏi ngôn ngữ độc lập theo các dạng thường gặp trong TOCFL cấp " + level + ": chọn từ/cụm từ phù hợp trong ngữ cảnh, hoàn thành hội thoại/câu, chọn câu dùng đúng ngữ pháp, chọn từ đồng nghĩa/trái nghĩa nếu phù hợp cấp độ, và hiểu cách dùng từ. Phân bố dạng câu đa dạng, không cần bài đọc. Mỗi câu phải có đúng 4 lựa chọn A-D, chỉ một đáp án đúng; các phương án nhiễu phải cùng loại từ/ngữ pháp và cùng cấp độ, không được dùng lựa chọn vô lý. Tránh lặp lại cùng một cấu trúc hỏi. JSON: {title,questions:[{question,translation,options:[4 lựa chọn],answer:0,explanation,targetWord}]} Có CHÍNH XÁC " + count + " câu; answer là chỉ số từ 0 đến 3.";
  return common + "\nTạo một MINI ĐỀ TỔNG HỢP theo phong cách TOCFL cấp " + level + ", tổng cộng CHÍNH XÁC 20 câu gồm 3 phần. PHẦN 1 NGHE: đúng 5 item trong listening.items; MỖI item có audioScript riêng (hội thoại 2 người, 3-4 lượt lời, hoặc thông báo ngắn), và CHỈ 1 question gắn với audio đó. Không dùng chung một audio cho nhiều câu. Các item phải có bối cảnh và mục tiêu nghe khác nhau (thời gian, địa điểm, người, hoạt động, lý do, số liệu). PHẦN 2 ĐỌC: đúng 5 item trong reading.items; MỖI item có một văn bản riêng (tin nhắn, thông báo, lịch, quảng cáo hoặc đoạn ngắn) và CHỈ 1 question gắn với văn bản đó. Không dùng một đoạn văn chung cho cả 5 câu. PHẦN 3 NGÔN NGỮ: đúng 10 câu độc lập trong languageQuestions, phân bố từ vựng và ngữ pháp đa dạng. Mọi câu đều có đúng 4 options và 1 đáp án đúng. Độ dài, từ vựng, ngữ pháp phải phù hợp cấp độ; với A1 ưu tiên câu ngắn và văn bản rõ. JSON: {title,listening:{items:[{audioScript:[{speaker,text,pinyin,translation}],fullText,question:{question,translation,options:[4 lựa chọn],answer:0,explanation}}],usedWords:[...]},reading:{items:[{text,pinyin,translation,question:{question,translation,options:[4 lựa chọn],answer:0,explanation}}],usedWords:[...]},languageQuestions:[{question,translation,options:[4 lựa chọn],answer:0,explanation,targetWord}],usedWords:[...],extraWords:[...]}.";
}
async function callCloudflareAI(env, prompt, providerTrace) {
  const systemPrompt = "Bạn là trợ lý tạo học liệu TOCFL bằng tiếng Hoa Đài Loan. BẮT BUỘC sử dụng 繁體中文（臺灣正體字） trong toàn bộ nội dung tiếng Hoa; tuyệt đối không dùng 简体字. Ưu tiên từ vựng, chính tả, dấu câu và cách diễn đạt tự nhiên tại Đài Loan. Chỉ trả về một JSON object hợp lệ, không Markdown, không giải thích bên ngoài JSON.";
  const model = "@cf/zai-org/glm-4.7-flash";
  let output;
  const hasCloudflareFallback = Boolean(env.AI && typeof env.AI.run === "function");

  const runCloudflare = async (reason) => {
    if (!hasCloudflareFallback) {
      const error = new Error("OpenRouter/Gemma gặp lỗi" + (reason ? " (" + reason + ")" : "") + " và chưa có Workers AI binding AI để dự phòng.");
      error.code = "AI_PROVIDER_UNAVAILABLE";
      throw error;
    }
    try {
      output = await env.AI.run(model, {
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: prompt }
        ],
        response_format: { type: "json_object" },
        chat_template_kwargs: { enable_thinking: false },
        temperature: 0.2,
        max_completion_tokens: 8192
      });
      if (providerTrace) providerTrace.add("Cloudflare Workers AI (fallback)");
    } catch (fallbackError) {
      const detail = fallbackError instanceof Error ? fallbackError.message : String(fallbackError);
      const error = new Error("OpenRouter/Gemma gặp lỗi" + (reason ? " (" + reason + ")" : "") + "; Cloudflare Workers AI dự phòng cũng lỗi: " + detail.slice(0, 350));
      error.code = "AI_PROVIDER_UNAVAILABLE";
      throw error;
    }
  };

  if (env.OPENROUTER_API_KEY) {
    const openRouterModel = "google/gemma-4-31b-it:free";
    let response = null;
    let fallbackReason = "";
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
          temperature: 0.2,
          max_tokens: 8192
        })
      });
    } catch (error) {
      fallbackReason = "không thể kết nối OpenRouter";
      console.warn("[AI provider] OpenRouter network failure; trying Cloudflare fallback", error);
    }

    if (response && response.ok) {
      try {
        output = await response.json();
        if (providerTrace) providerTrace.add("OpenRouter/Gemma");
      } catch (error) {
        fallbackReason = "phản hồi OpenRouter không phải JSON hợp lệ";
        console.warn("[AI provider] Invalid OpenRouter response; trying Cloudflare fallback", error);
      }
    } else if (response) {
      const detail = (await response.text()).slice(0, 350);
      if (response.status === 429 || response.status >= 500) {
        fallbackReason = "HTTP " + response.status;
        console.warn("[AI provider] OpenRouter unavailable; trying Cloudflare fallback", {status:response.status,detail});
      } else {
        const error = new Error("OpenRouter/Gemma HTTP " + response.status + ": " + detail);
        error.status = response.status;
        throw error;
      }
    }

    if (!output) await runCloudflare(fallbackReason);
  } else {
    await runCloudflare("chưa cấu hình OPENROUTER_API_KEY");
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
      return json({ok:true,service:"hoc-tieng-trung-ai",workerVersion:"2026-12-21-quality-v2",provider:env.OPENROUTER_API_KEY?"OpenRouter (primary)":"Cloudflare Workers AI",model:env.OPENROUTER_API_KEY?"google/gemma-4-31b-it:free":"@cf/zai-org/glm-4.7-flash",fallback:Boolean(env.OPENROUTER_API_KEY&&env.AI&&typeof env.AI.run==="function"),fallbackModel:env.OPENROUTER_API_KEY&&env.AI&&typeof env.AI.run==="function"?"@cf/zai-org/glm-4.7-flash":null,configured:Boolean(env.OPENROUTER_API_KEY||(env.AI&&typeof env.AI.run==="function")),database:Boolean(env.DB),tts:Boolean(env.AZURE_TTS_KEY&&env.AZURE_TTS_REGION&&env.ALLOWED_ORIGIN),audioCache:Boolean(env.AUDIO)});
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
      const aiProviders = new Set();
      let ctx, result, lastError = "";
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
              itemResult = await callCloudflareAI(env,itemCtx.prompt,aiProviders);
              checkResult(kind,itemCtx,itemResult);
              succeeded = true;
              break;
            } catch(error) {
              if(error?.code==="AI_RATE_LIMIT")throw error;
              lastItemError = error instanceof Error ? error.message : String(error);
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
          itemCtx.targets.filter(word=>hasTargetForm((itemResult.audioScript||[]).map(line=>line.text||"").join(" "),word.word)).forEach(word=>usedWords.add(word.word));
          (itemResult.extraWords||[]).forEach(word=>extraWords.add(String(word)));
          lastCtx=itemCtx;
        }
        result={title:firstTitle||body.title||"Bài nghe TOCFL",items,usedWords:Array.from(usedWords),extraWords:Array.from(extraWords)};
        ctx={...lastCtx,count:total,targets:allTargets,coverage:""};
        checkResult(kind,ctx,result);
      } else if (kind === "quiz") {
        const total = Math.max(5,Math.min(30,Math.round(Number(body.questionCount)||10)));
        const questions = [], usedWords = new Set(), extraWords = new Set(), allTargets = [];
        const maxBatchSize = 5;
        const batchQueue = [];
        for (let offset=0; offset<total; offset+=maxBatchSize) {
          batchQueue.push(Math.min(maxBatchSize,total-offset));
        }
        let completed = 0, completedBatches = 0, firstTitle = "";
        while (batchQueue.length) {
          const batchCount = batchQueue.shift();
          const groupLabel = "Nhóm câu "+(completedBatches+1)+" ("+(completed+1)+"–"+(completed+batchCount)+")";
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
              batchResult = await callCloudflareAI(env,batchCtx.prompt,aiProviders);
              checkResult(kind,batchCtx,batchResult);
              batchError = "";
              succeeded = true;
              break;
            } catch (error) {
              if(error?.code==="AI_RATE_LIMIT")throw error;
              batchError = error instanceof Error ? error.message : String(error);
              if (error?.code === "AI_OUTPUT_TRUNCATED") {
                // One same-size retry handles occasional transient truncation; if it repeats,
                // split the batch into smaller requests instead of failing the whole 30-question set.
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
          if (!firstTitle) firstTitle = batchResult.title || "";
          questions.push(...batchResult.questions);
          (batchResult.usedWords||[]).forEach(word=>usedWords.add(String(word)));
          (batchResult.extraWords||[]).forEach(word=>extraWords.add(String(word)));
          allTargets.push(...batchCtx.targets);
          ctx = batchCtx;
          completed += batchCount;
          completedBatches++;
        }
        result = {title:firstTitle||body.title||"Bộ câu hỏi TOCFL",questions,usedWords:Array.from(usedWords),extraWords:Array.from(extraWords)};
        ctx = {...ctx,count:total,targets:allTargets,coverage:""};
        checkResult(kind,ctx,result);
      } else {
        let fixedTargets = null;
        for (let attempt=0; attempt<3; attempt++) {
          try {
            ctx = prepare(kind,body,words,lastError,fixedTargets);
            if(!fixedTargets)fixedTargets=ctx.targets;
            result = await callCloudflareAI(env,ctx.prompt,aiProviders);
            checkResult(kind,ctx,result);
            lastError = "";
            break;
          } catch (error) {
            if(error?.code==="AI_RATE_LIMIT")throw error;
            lastError = error instanceof Error ? error.message : String(error);
            if (attempt===2) throw new Error(lastError+" (đã thử 3 lần; hãy bấm tạo lại)");
          }
        }
      }
      result = finalize(kind,ctx,result);
      return json({ok:true,type:kind,result,meta:{
        inputWords:words.length,format:ctx.fmtId||null,coverage:ctx.coverage||"",
        questionCount:result.questions?.length||result.items?.length,provider:Array.from(aiProviders).join(" → ")||"Không xác định",model:[...(aiProviders.has("OpenRouter/Gemma")?["google/gemma-4-31b-it:free"]:[]),...(aiProviders.has("Cloudflare Workers AI (fallback)")?["@cf/zai-org/glm-4.7-flash"]:[])].join(" + ")||"@cf/zai-org/glm-4.7-flash"
      }});
    } catch(error) {
      return json({error:error instanceof Error ? error.message : "Lỗi máy chủ không xác định."},error?.status||500);
    }
  }
};
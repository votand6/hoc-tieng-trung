const DEFAULT_WORKER_URL='https://raspy-grass-d0ee.votand6.workers.dev';
let WORKER_URL=DEFAULT_WORKER_URL;
try{localStorage.setItem('cn_worker_url',DEFAULT_WORKER_URL)}catch(e){}
let AI_REPO_DECKS=[],AI_REPO_LOADED=false,AI_REPO_LOADING=false,AI_REPO_ERROR='',AI_REPO_OFFSET=0,AI_REPO_HAS_MORE=false;
const AI_ADMIN_KEY_SESSION='cn_admin_key_session';
function aiWorkerBase(){return DEFAULT_WORKER_URL}
async function loadRepoDecks(reset=false){if(AI_REPO_LOADING||(!reset&&AI_REPO_LOADED&&!AI_REPO_HAS_MORE))return;const base=aiWorkerBase();if(!base){AI_REPO_ERROR='Chưa cấu hình URL Worker.';AI_REPO_LOADED=false;if(tab==='tasks')rd();return}AI_REPO_LOADING=true;if(reset){AI_REPO_DECKS=[];AI_REPO_OFFSET=0;AI_REPO_HAS_MORE=false;AI_REPO_LOADED=false}try{const res=await fetch(base+'/api/decks?limit=50&offset='+AI_REPO_OFFSET),data=await res.json();if(!res.ok||!data.ok)throw new Error(data.error||'Không tải được kho đề chung.');const rows=Array.isArray(data.decks)?data.decks:[],seen=new Set(AI_REPO_DECKS.map(x=>x.id));AI_REPO_DECKS.push(...rows.filter(x=>x&&x.id&&!seen.has(x.id)));AI_REPO_OFFSET=Number.isFinite(+data.nextOffset)?+data.nextOffset:AI_REPO_OFFSET+rows.length;AI_REPO_HAS_MORE=Boolean(data.hasMore);AI_REPO_LOADED=true;AI_REPO_ERROR=''}catch(e){AI_REPO_ERROR=e.message||'Lỗi tải kho đề chung.';if(reset)AI_REPO_DECKS=[];AI_REPO_LOADED=false}finally{AI_REPO_LOADING=false;if(tab==='tasks')rd()}}
async function fetchRepoDeck(id){const base=aiWorkerBase();if(!base)throw new Error('Chưa cấu hình URL Worker.');const res=await fetch(base+'/api/decks/'+encodeURIComponent(id)),data=await res.json();if(!res.ok||!data.ok||!data.deck)throw new Error(data.error||'Không tải được đề chung.');const d=data.deck;return {id:d.id,kind:d.kind,title:d.title,level:d.level||'A1',scope:d.level||'A1',topic:d.topic||'',format:d.result?._format||d.format||'',savedAt:Date.parse(d.saved_at)||Date.now(),result:normalizeLessonFields(d.result||{}),origin:'repo'}}
async function openRepoDeck(id){try{stopLessonAudio();const item=await fetchRepoDeck(id);AI_VIEW_ITEM=item;AI_PREVIEW_FROM=tab;AI_TRANSLATIONS=false;AI_PREVIEW_ANSWERS=false;AI_TASK_TAB='detail';rd()}catch(e){AI_REPO_ERROR='Không mở được đề: '+e.message;rd()}}
async function startRepoDeck(id){try{const item=await fetchRepoDeck(id),qs=collectAIQuestions(item);startAITask(qs,item.title||'Đề chung','repo',item.id)}catch(e){AI_REPO_ERROR='Không tải được đề: '+e.message;rd()}}
async function saveToCommon(){if(!R?.result)return;const base=aiWorkerBase();if(!base){R.err='Chưa có URL Worker.';return rd()}let key=sessionStorage.getItem(AI_ADMIN_KEY_SESSION)||'';if(!key){key=prompt('Nhập admin key để lưu đề lên kho chung:')||'';if(!key)return;sessionStorage.setItem(AI_ADMIN_KEY_SESSION,key)}R.health='Đang lưu đề lên kho chung…';rd();try{const payload={kind:R.kind,title:R.result?.title||AI_TYPES[R.kind]?.label||'Đề chung',level:R.scope==='1'?'A1':R.scope==='2'?'A2':R.scope||'A1',topic:R.topic||'',result:{...R.result,_format:R.format||''}};const res=await fetch(base+'/api/decks',{method:'POST',headers:{'Content-Type':'application/json','X-Admin-Key':key},body:JSON.stringify(payload)});const data=await res.json();if(!res.ok||!data.ok){if(res.status===403)sessionStorage.removeItem(AI_ADMIN_KEY_SESSION);throw new Error(data.error||'Không lưu được đề.')}R.err='';R.health='Đã lưu lên kho đề chung thành công.';await loadRepoDecks(true);rd()}catch(e){R.health='';R.err='Lưu thất bại: '+e.message;rd()}}
let AI_COMMON_STATUS='',AI_COMMON_SAVING_ID=null;
let AI_KIND='reading',AI_SAVED=ld('cn_ai_saved',[]),AI_ATTEMPTS=ld('cn_ai_attempts',[]),AI_TASK_TAB='bank',AI_QSESSION=null,AI_REVIEW=null,AI_FOCUS=false,AI_EXIT_FROM='bank',AI_TRANSLATIONS=false,AI_PREVIEW_ANSWERS=false,AI_MINI_ID=null,AI_VIEW_ITEM=null,AI_RANDOM_SHORTAGE=null,AI_SINGLE_Q_TEMP=null,AI_CLOCK=null,AI_PREVIEW_FROM='tasks';
let AI_LISTEN_MODE='short';
let AI_LIB={level:"",topic:"",format:"",kw:""};
const AI_TYPES={reading:{label:'Bài đọc',endpoint:'reading',icon:'文'},listening:{label:'Bài nghe',endpoint:'listening',icon:'♫'},quiz:{label:'Trắc nghiệm',endpoint:'quiz',icon:'☑'},exam:{label:'Đề tổng hợp',endpoint:'exam',icon:'考'}};

const AI_FORMATS={
 reading:[["","Mặc định"],["r_passage","Đọc hiểu đoạn văn"],["r_passage_cloze","Điền từ vào đoạn văn"],["r_notice","Thông báo / lịch / quảng cáo"]],
 listening:[["","Mặc định"],["l_response","Nghe & chọn câu đáp"],["l_dialogue","Hội thoại ngắn"],["l_number","Nghe số liệu"],["l_reason","Lý do / quyết định"],["l_announce","Thông báo / độc thoại"],["l_long","Nghe dài · 3-5 câu"]],
 quiz:[["","Tổng hợp (mặc định)"],["r_cloze","Chọn từ điền chỗ trống"],["r_grammar","Ngữ pháp"],["r_order","Sắp xếp câu"]],
 exam:[]
};
function aiShuffle(items){const copy=Array.isArray(items)?[...items]:[];for(let i=copy.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[copy[i],copy[j]]=[copy[j],copy[i]]}return copy}
function aiRecentWords(){
 const used=new Set();
 AI_SAVED.slice(-15).forEach(item=>{
  const result=item.result||{};
  [result.usedWords,result.listening?.usedWords,result.reading?.usedWords].forEach(list=>{
   if(Array.isArray(list))list.forEach(value=>{const word=typeof value==="string"?value:value?.word;if(word)used.add(String(word))});
  });
 });
 return used;
}
function aiPickVocab(sourceLevel){
 const pool=W.filter(word=>String(word.lv||"").trim().toLowerCase()===String(sourceLevel||"").toLowerCase()&&word.w),used=aiRecentWords();
 const fresh=pool.filter(word=>!used.has(word.w)),old=pool.filter(word=>used.has(word.w));
 return aiShuffle(fresh).concat(aiShuffle(old)).slice(0,80);
}
function aiAvoid(){
 const recent=AI_SAVED.slice(-15);
 const text=item=>{
  const result=item.result||{},parts=[result.text,result.fullText,result.reading?.text,result.listening?.fullText];
  (result.listening?.items||[]).forEach(entry=>parts.push(entry.fullText,(entry.audioScript||[]).map(line=>line.text||"").join("")));
  (result.items||[]).forEach(entry=>parts.push(entry.fullText,(entry.audioScript||[]).map(line=>line.text||"").join("")));
  (result.reading?.items||[]).forEach(entry=>parts.push(entry.text));
  return parts.filter(Boolean).join(" ").replace(/\s/g,"");
 };
 const knownNames=["志明","雅婷","家豪","怡君","冠宇","詩涵","承翰","佩珊","宗翰","欣怡","建宏","淑芬","柏翰","郁婷","俊傑","美玲"];
 const corpus=recent.map(text).join(" ");
 return {titles:recent.map(item=>item.result?.title||"").filter(Boolean),openings:recent.map(item=>text(item).slice(0,12)).filter(Boolean),words:[...aiRecentWords()].filter(Boolean).slice(0,60),names:knownNames.filter(name=>corpus.includes(name))};
}

function persistAISaved(){try{localStorage.setItem('cn_ai_saved',JSON.stringify(AI_SAVED));return true}catch(e){alert('Bộ nhớ trình duyệt đã đầy: bài mới CHƯA được lưu bền. Hãy xóa bớt bài hoặc đưa bài lên kho chung.');return false}}
function persistAIAttempts(){const slim=q=>{const {audioText,passageText,passagePinyin,passageTranslation,...rest}=q;return rest};const stored=AI_ATTEMPTS.map((attempt,index)=>index<10?attempt:{...attempt,questions:(attempt.questions||[]).map(slim)});for(let keep=stored.length;keep>=10;keep-=10){try{localStorage.setItem('cn_ai_attempts',JSON.stringify(stored.slice(0,keep)));return true}catch(e){}}try{localStorage.setItem('cn_ai_attempts',JSON.stringify(stored.slice(0,10)));return true}catch(e){}alert('Bộ nhớ trình duyệt đã đầy: lượt làm mới mới nhất vẫn đang có trong phiên này nhưng chưa thể lưu bền.');return false}
function aiQuestionText(q){
 const pick=[q?.question,q?.q,q?.questionText,q?.question_text,q?.questionZh,q?.prompt,q?.promptZh,q?.stem,q?.stemZh,q?.text,q?.content,q?.title];
 for(const v of pick){if(typeof v==='string'&&v.trim())return v.trim();if(v&&typeof v==='object'){const z=v.text||v.content||v.zh||v.value;if(typeof z==='string'&&z.trim())return z.trim()}}
 return '';
}
function normalizeAIQuestion(q){
 if(!q||typeof q!=='object')return {question:'',options:[],answer:-1};
 const raw=q.options??q.choices??q.answers??q.optionList??q.distractors??[];
 const values=Array.isArray(raw)?raw:(raw&&typeof raw==='object'?Object.keys(raw).sort().map(k=>raw[k]):[]);
 const options=values.map(o=>typeof o==='string'?o:String(o?.text??o?.content??o?.label??o?.value??'')).filter(Boolean);
 let answer=q.answer??q.correctAnswer??q.correctOption??q.correctIndex??q.correct??q.a;
 if(answer&&typeof answer==='object')answer=answer.index??answer.value??answer.label??answer.text??answer.answer;
 return {...q,question:aiQuestionText(q),options,answer};
}
function qHTML(list,sec){
 if(!Array.isArray(list))return '';
 return list.map((raw,i)=>{
  const q=normalizeAIQuestion(raw);if(!q.question||q.options.length<2)return '';
  const a=R.answers&&R.answers[sec]&&R.answers[sec][i];
  const media=(raw?.audioText?audioPlayerHTML(raw.audioText):'')+(raw?.passageText?'<div class=ai-document-passage><div class=ai-passage>'+E(raw.passageText)+'</div></div>':'');
  return '<div class="card text-left">'+media+'<b>'+(i+1)+'. '+E(q.question)+'</b>'+(AI_TRANSLATIONS?'<p class=mut>'+E(q.translation||'')+'</p>':'')+q.options.map((o,j)=>'<button class="opt '+(a==null?'':j===answerIndex(q.answer,q.options)?'ok':j===a?'no':'')+'" data-a=ai-answer data-section="'+sec+'" data-i='+i+' data-j='+j+' '+(a==null?'':'disabled')+'>'+E(o)+'</button>').join('')+' </div>';
 }).join('');
}

function normalizeLessonFields(d){
 if(!d||typeof d!=='object')return d;
 d.contentZh=d.contentZh||d.text||d.fullText||d.passage||'';
 d.pinyin=d.pinyin||d.fullPinyin||'';
 d.translationVi=d.translationVi||d.vietnameseTranslation||d.translation||'';
 d.explanationVi=d.explanationVi||d.explanation||'';
 if(d.reading)normalizeLessonFields(d.reading);
 if(d.listening)normalizeLessonFields(d.listening);
 const normalizeQ=q=>{if(!q||typeof q!=='object')return;q.translationVi=q.translationVi||q.vietnameseTranslation||q.translation||'';q.explanationVi=q.explanationVi||q.explanation||''};
 (Array.isArray(d.questions)?d.questions:[]).forEach(normalizeQ);
 [d.reading,d.listening].forEach(section=>{
  (Array.isArray(section?.items)?section.items:[]).forEach(item=>normalizeQ(item.question));
 });
 return d;
}

function answerIndex(value,options=[]){
 if(typeof value==='string'){
  const v=value.trim(),label=v.match(/(?:answer|đáp án|答案)\s*(?:là|是|[:：])?\s*([A-D])\b/i),letter=v.match(/(?:^|[\s([{])([A-D])(?=$|[\s).,;:：、\]}])/i);
  if(label||letter)return (label||letter)[1].toUpperCase().charCodeAt(0)-65;
  const exact=options.findIndex(o=>String(o).trim()===v);
  if(exact>=0)return exact;
 }
 if(typeof value==='number'||(typeof value==='string'&&/^\d+$/.test(value.trim()))){
  const n=Number(value);return Number.isInteger(n)&&n>=0&&n<options.length?n:-1;
 }
 return -1;
}
function audioScriptText(script,fallback=''){
 const line=x=>typeof x==='string'?x.trim():String(x?.text||x?.content||x?.contentZh||x?.sentence||x?.utterance||x?.line||'').trim();
 if(typeof script==='string')return script.trim()||String(fallback||'').trim();
 if(Array.isArray(script))return script.map(line).filter(Boolean).join('\n')||String(fallback||'').trim();
 if(script&&typeof script==='object')return line(script)||String(script.fullText||script.transcript||fallback||'').trim();
 return String(fallback||'').trim();
}
/* Audio kiểu phòng thi: dòng bắt đầu bằng ※ do giọng dẫn đọc. */
function examAudioText(script,fallback,questions){
 const body=audioScriptText(script,fallback),asks=(questions||[]).map(q=>String(q?.question||'').trim()).filter(Boolean);
 if(!body||!asks.length)return body;
 return ['※請聽下面的內容，然後回答問題。',body,...asks.map(q=>'※'+q)].join('\n');
}
function lessonTranslation(d){
 const v=String(d?.translationVi||'').trim(),zh=String(d?.contentZh||d?.text||d?.fullText||'').trim();
 return v&&v!==zh?v:'Chưa có bản dịch cho bài này';
}
let AI_SPEECH_TEXT='',AI_SPEECH_OFFSET=0,AI_SPEECH_STARTED=0,AI_SPEECH_RATE=1,AI_SPEECH_TIMER=null,AI_SPEECH_PAUSED=false;
function passageHTML(d){
 const txt=d.contentZh||d.text||d.fullText||'';
 return '<div class="ai-document-passage"><h3>'+E(d.title||'Nội dung')+'</h3><div class=ai-passage>'+E(txt)+'</div>'+(AI_TRANSLATIONS?'<details open><summary>Pinyin và bản dịch</summary><p>'+E(d.pinyin||'Chưa có pinyin')+'</p><p>'+E(lessonTranslation(d))+'</p></details>':'')+'</div>';
}
function audioHTML(lines,fallback=''){
 const text=audioScriptText(lines,fallback);
 return '<div class=ai-listening-block>'+audioPlayerHTML(text)+'</div>';
}
function resultHTML(){
 const d=R.result;if(!d)return '';
 let h='<div class=ai-result-head><div><span class=eyebrow>ĐÃ TẠO XONG</span><h2>'+E(d.title||AI_TYPES[R.kind].label)+'</h2></div><button class=pri data-a=ai-save>＋ Lưu vào Bài tập</button><button data-a=save-to-common>☁ Lưu lên kho chung</button></div>'+(R.health?'<p class=mut>'+E(R.health)+'</p>':'');
 if(R.meta?.coverage)h+='<p class=mut>Dùng '+E(R.meta.coverage)+' từ mục tiêu'+(R.format?' · Dạng: '+E(AI_FORMATS[R.kind]?.find(x=>x[0]===R.format)?.[1]||R.format):'')+'</p>';
 if(R.kind==='reading')h+=passageHTML(d)+qHTML(d.questions,'main');
 if(R.kind==='listening'){
  if(Array.isArray(d.items))h+='<h3>Nghe hiểu · '+d.items.length+' audio, mỗi audio 1 câu</h3>'+d.items.map((item,i)=>'<section class=ai-listening-item><h4>Audio '+(i+1)+'/'+d.items.length+'</h4>'+audioPlayerHTML(examAudioText(item.audioScript,item.fullText,[item.question]))+(AI_TRANSLATIONS&&item.translation?'<p class=mut>'+E(item.translation)+'</p>':'')+qHTML([item.question],'listen'+i)+'</section>').join('');
  else h+='<div class="card text-left"><h3>'+E(d.title||'Bài nghe')+'</h3><button data-say="'+E(d.fullText||'')+'">▶ Nghe toàn bài</button>'+(AI_TRANSLATIONS?'<p>'+E(d.translation||'')+'</p>':'')+'</div>'+audioPlayerHTML(examAudioText(d.audioScript,d.fullText,d.questions))+qHTML(d.questions,'main');
 }
 if(R.kind==='quiz')h+=qHTML(d.questions,'main');
 if(R.kind==='exam'){
  if(Array.isArray(d.listening?.items)){
   h+='<h3>Phần 1 · Nghe hiểu · 5 audio, mỗi audio 1 câu</h3>'+d.listening.items.map((item,i)=>qHTML([{...item.question,audioText:audioScriptText(item.audioScript,item.fullText)}],'listen'+i)).join('');
  }else if(d.listening)h+='<h3>Phần 1 · Nghe hiểu</h3>'+audioHTML(d.listening.audioScript,d.listening.fullText)+qHTML(d.listening.questions,'listen');
  if(Array.isArray(d.reading?.items)){
   h+='<h3>Phần 2 · Đọc hiểu · 5 văn bản, mỗi văn bản 1 câu</h3>'+d.reading.items.map((item,i)=>qHTML([{...item.question,passageText:item.text}],'read'+i)).join('');
  }else if(d.reading)h+='<h3>Phần 2 · Đọc hiểu</h3>'+passageHTML(d.reading)+qHTML(d.reading.questions,'read');
  if(d.languageQuestions)h+='<h3>Phần 3 · Ngôn ngữ</h3>'+qHTML(d.languageQuestions,'language');
 }
 return h;
}

function collectAIQuestions(item){
 const d=item?.result||{},out=[];
 const add=(list,section,audioText='',passageText='',passagePinyin='',passageTranslation='')=>{
  (Array.isArray(list)?list:[]).forEach((raw,i)=>{
   const q=normalizeAIQuestion(raw);
   if(q.question&&q.options.length>=2)out.push({
    question:q.question,translationVi:q.translationVi||q.vietnameseTranslation||'',translation:q.translation||'',
    options:q.options,answer:answerIndex(q.answer,q.options),explanationVi:q.explanationVi||'',
    explanation:q.explanation||'',section,index:i,sourceId:item.id,audioText,passageText,passagePinyin,passageTranslation
   });
  });
 };
 if(item.kind==='exam'){
  if(Array.isArray(d.listening?.items))d.listening.items.forEach((entry,i)=>add([entry.question],'Nghe '+(i+1),audioScriptText(entry.audioScript,entry.fullText)));
  else add(d.listening?.questions,'Nghe hiểu',audioScriptText(d.listening?.audioScript,d.listening?.fullText));
  if(Array.isArray(d.reading?.items))d.reading.items.forEach((entry,i)=>add([entry.question],'Đọc '+(i+1),'',entry.text||'',entry.pinyin||'',entry.translation||''));
  else add(d.reading?.questions,'Đọc hiểu','',d.reading?.text||'',d.reading?.pinyin||'',d.reading?.translation||'');
  add(d.languageQuestions,'Ngôn ngữ');
 }else if(item.kind==='listening'){
  if(Array.isArray(d.items))d.items.forEach((entry,i)=>add([entry.question],'Nghe '+(i+1),examAudioText(entry.audioScript,entry.fullText,[entry.question])));
  else add(d.questions,'Nghe hiểu',examAudioText(d.audioScript,d.fullText,d.questions));
 }
 else if(item.kind==='reading')add(d.questions,'Đọc hiểu','',d.contentZh||d.text||d.fullText||d.passage||'',d.pinyin||d.fullPinyin||'',d.translationVi||d.translation||'');
 else add(d.questions,'');
 return out;
}

function prefetchSessionAudio(){const session=AI_QSESSION;if(!session||session.done)return;[session.index,session.index+1].forEach(index=>{const text=session.questions[index]?.audioText;if(text)prefetchNeural(text)})}
function startAITask(qs,title,mode,itemId=null){if(!qs.length){AI_TASK_TAB='bank';alert('Bài này chưa có câu hỏi hợp lệ hoặc dữ liệu câu hỏi bị thiếu. Hãy tạo lại bài trong AI học tập.');return rd()}AI_EXIT_FROM=tab==='read'?'studio':'bank';clearInterval(AI_CLOCK);AI_FOCUS=true;AI_QSESSION={questions:qs.map(q=>({...q,options:q.options.slice(),selected:null})),index:0,score:0,title,mode,sourceId:itemId,flags:[],done:false,startedAt:Date.now()};AI_REVIEW=null;tab='tasks';AI_TASK_TAB='session';rd();prefetchSessionAudio();AI_CLOCK=setInterval(()=>{const el=document.getElementById('focus-clock');if(el&&AI_QSESSION&&!AI_QSESSION.done)el.textContent=formatAITime(Date.now()-AI_QSESSION.startedAt)},1000)}
function setExitModal(open){const modal=document.querySelector('#ai-exit-modal');if(!modal)return false;modal.hidden=!open;modal.style.display=open?'grid':'none';if(open)modal.setAttribute('aria-modal','true');else modal.removeAttribute('aria-modal');return true}
function formatAITime(ms){const n=Math.floor(ms/1000),m=Math.floor(n/60),sec=n%60;return String(m).padStart(2,'0')+':'+String(sec).padStart(2,'0')}
function finishAITask(){const s=AI_QSESSION;if(!s||s.done)return;recordStudyDay();clearInterval(AI_CLOCK);AI_CLOCK=null;s.done=true;s.completedAt=Date.now();const a={id:'at_'+Date.now()+'_'+Math.random().toString(36).slice(2,6),sourceId:s.sourceId,title:s.title,mode:s.mode,score:s.score,total:s.questions.length,completedAt:s.completedAt,questions:s.questions.map(q=>({...q}))};AI_ATTEMPTS.unshift(a);AI_ATTEMPTS=AI_ATTEMPTS.slice(0,100);persistAIAttempts();AI_FOCUS=false;AI_TASK_TAB='result';rd()}
function taskQuestionHTML(q,i,review=false,interactive=false){
 q=normalizeAIQuestion(q);const a=answerIndex(q.answer,q.options),s=q.selected,showVi=review&&AI_TRANSLATIONS;
 const feedback=review?(s==null?'Chưa trả lời. ':s===a?'✓ Trả lời đúng. ':'✕ Bạn chọn '+E(q.options[s]||'')+'. ')+(a>=0?'Đáp án đúng: '+E(q.options[a]||''):'AI không cung cấp đáp án hợp lệ cho câu này.'):'';
 const media=(q.audioText?audioPlayerHTML(q.audioText):'')+(q.passageText?'<div class=ai-document-passage><div class=ai-passage>'+E(q.passageText)+'</div>'+(showVi?'<details open><summary>Pinyin và bản dịch</summary><p>'+E(q.passagePinyin||'Chưa có pinyin')+'</p><p>'+E(q.passageTranslation||'Chưa có bản dịch')+'</p></details>':'')+'</div>':'');
 return '<article class="card text-left ai-task-question"><div class=ai-task-qmeta>CÂU '+(i+1)+' / '+(AI_QSESSION?.questions.length||i+1)+(q.section?' • '+E(q.section):'')+'</div>'+media+'<h3>'+E(q.question)+'</h3>'+(showVi?'<p class=mut>'+E(q.translationVi||q.translation||'Chưa có bản dịch cho câu này')+'</p>':'')+'<div class=ai-task-options>'+q.options.map((o,j)=>interactive?'<button class="ai-task-option '+(j===s?'selected':'')+'" data-a=task-answer data-j='+j+' '+(s!=null?'disabled':'')+'><span>'+'ABCD'[j]+'</span>'+E(o)+'</button>':'<div class="ai-task-option '+(review&&a>=0&&j===a?'correct':review&&j===s&&s!==a?'incorrect':(!review&&j===s?'selected':''))+'"><span>'+'ABCD'[j]+'</span>'+E(o)+(review&&a>=0&&j===a?' ✓':'')+'</div>').join('')+'</div>'+(review?'<p class=ai-task-feedback>'+feedback+'</p>'+(showVi?(q.explanationVi||q.explanation?'<p class=mut>'+E(q.explanationVi||q.explanation)+'</p>':''):''):'')+'</article>';
}

function previewQuestionHTML(q,i){
 q=normalizeAIQuestion(q);const a=answerIndex(q.answer,q.options);
 const media=(q.audioText?audioPlayerHTML(q.audioText):'')+(q.passageText?'<div class=ai-document-passage><div class=ai-passage>'+E(q.passageText)+'</div></div>':'');
 return '<article class="card text-left ai-task-question"><div class=ai-task-qmeta>CÂU '+(i+1)+' · '+E(q.section||'')+'</div>'+media+'<h3>'+E(q.question)+'</h3><div class=ai-task-options>'+q.options.map((o,j)=>'<div class="ai-task-option '+(AI_PREVIEW_ANSWERS&&j===a?'correct':'')+'"><span>'+'ABCD'[j]+'</span>'+E(o)+(AI_PREVIEW_ANSWERS&&j===a?' ✓':'')+'</div>').join('')+'</div>'+(AI_PREVIEW_ANSWERS?'<p class=ai-task-feedback>'+(a>=0?'Đáp án đúng: '+E(q.options[a]||''):'AI không cung cấp đáp án hợp lệ cho câu này.')+(q.explanationVi||q.explanation?' · '+E(q.explanationVi||q.explanation):'')+'</p>':'')+'</article>';
}

function contextQuestions(item,kind){
 const d=item?.result||{};
 if(item.kind!=='exam')return item.kind===kind?collectAIQuestions(item):[];
 const all=collectAIQuestions(item);
 return kind==='reading'?all.filter(q=>String(q.section||'').startsWith('Đọc')):all.filter(q=>String(q.section||'').startsWith('Nghe'));
}

function standaloneQuestions(item){
 const d=item?.result||{},out=[];
 const add=(list,section)=>{(Array.isArray(list)?list:[]).forEach((raw,i)=>{const q=normalizeAIQuestion(raw);if(q.question&&q.options.length>=2)out.push({question:q.question,translationVi:q.translationVi||q.vietnameseTranslation||'',translation:q.translation||'',options:q.options,answer:answerIndex(q.answer,q.options),explanationVi:q.explanationVi||'',explanation:q.explanation||'',section,index:i,sourceId:item.id,topic:item.topic||'',level:item.level||item.scope||'A1',format:itemFormat(item)})})};
 if(item.kind==='quiz')add(d.questions,'Trắc nghiệm');
 if(item.kind==='exam')add(d.languageQuestions,'Ngôn ngữ');
 return out;
}
function questionStats(q){let seen=0,wrong=0;AI_ATTEMPTS.forEach(a=>(a.questions||[]).forEach(x=>{if(x.sourceId===q.sourceId&&x.section===q.section&&x.index===q.index){seen++;if(x.selected!==Number(x.answer))wrong++}}));return{seen,wrong};}
function itemFormat(x){return x.format||x.result?._format||""}
function matchesLibrary(x){
 const key=AI_LIB.kw.trim().toLowerCase();
 return (!AI_LIB.level||(x.level||x.scope||'A1')===AI_LIB.level)&&(!AI_LIB.topic||x.topic===AI_LIB.topic)&&(!AI_LIB.format||itemFormat(x)===AI_LIB.format)&&(!key||((x.result?.title||'')+' '+(x.topic||'')+' '+JSON.stringify(x.result||{})).toLowerCase().includes(key));
}
function formatOptions(kind="",selected=""){
 const entries=Object.entries(AI_FORMATS).filter(([k])=>!kind||k===kind).flatMap(([,items])=>items.slice(1));
 const unique=[...new Map(entries).entries()];
 return unique.map(([value,label])=>'<option value="'+E(value)+'"'+(value===selected?' selected':'')+'>'+E(label)+'</option>').join('');
}
function libraryFilters(){
 const topics=[...new Set(AI_SAVED.map(x=>x.topic).concat(AI_REPO_DECKS.map(x=>x.topic)).filter(Boolean))].sort();
 const opt=(value,current)=>'<option value="'+E(value)+'"'+(value===current?' selected':'')+'>'+E(value)+'</option>';
 return '<div class=ai-library-filters><select id=library-level>'+opt('','Mọi cấp độ')+['A1','A2','B1','B2','C1','C2'].map(x=>opt(x,AI_LIB.level)).join('')+'</select><select id=library-topic>'+opt('','Mọi chủ đề')+topics.map(x=>opt(x,AI_LIB.topic)).join('')+'</select><select id=library-format>'+opt('','Mọi dạng bài')+formatOptions('',AI_LIB.format)+'</select><input id=library-keyword type=search placeholder="Tìm chủ đề, từ khóa..." value="'+E(AI_LIB.kw)+'"></div>';
}
function savedPreviewHTML(){
 if(!AI_VIEW_ITEM)return '';
 const x=AI_VIEW_ITEM,d=normalizeLessonFields(x.result||{}),qs=collectAIQuestions(x);
 const legacyExam=x.kind==='exam'&&!Array.isArray(d.listening?.items)&&!Array.isArray(d.reading?.items);
 const previewQs=(legacyExam||x.kind==='reading')?qs.map(q=>({...q,audioText:legacyExam?'':q.audioText,passageText:''})):qs;
 let body='';
 if(x.kind==='reading')body=passageHTML(d);
 else if(x.kind==='listening')body='<h3 class=ai-sheet-section>Nghe hiểu</h3>';
 else if(x.kind==='exam'&&!Array.isArray(d.listening?.items)&&!Array.isArray(d.reading?.items)){
  if(d.listening)body+='<h3 class=ai-sheet-section>Nghe hiểu</h3>'+audioHTML(d.listening.audioScript,d.listening.fullText);
  if(d.reading)body+='<h3 class=ai-sheet-section>Đọc hiểu</h3>'+passageHTML(d.reading);
 }else if(x.kind==='exam')body='<h3 class=ai-sheet-section>Đề tổng hợp · nội dung nghe và đọc được gắn riêng với từng câu</h3>';
 return '<div class=ai-document-overlay data-a=sheet-backdrop><section class=ai-document-sheet role=dialog aria-modal=true aria-label="Xem bài"><header class=ai-document-head><div><b>'+E(d.title||AI_TYPES[x.kind]?.label||'Bài tập')+'</b><small>'+E(AI_TYPES[x.kind]?.label||'')+'</small></div><button data-a=preview-answer-toggle>'+(AI_PREVIEW_ANSWERS?'Ẩn đáp án':'Xem đáp án')+'</button>'+(x.origin==='repo'?'<button data-a=repo-start data-id="'+E(x.id)+'">Làm ngay</button><button data-a=repo-delete data-id="'+E(x.id)+'">Xóa khỏi kho chung</button>':'<button data-a=saved-to-common data-id="'+E(x.id)+'">☁ Đưa lên kho chung</button><button data-a=local-delete data-id="'+E(x.id)+'">Xóa khỏi Bài tập</button>')+'<button data-a=sheet-close aria-label="Đóng">Đóng</button></header><div class=ai-document-content>'+body+previewQs.map((q,i)=>previewQuestionHTML(q,i)).join('')+'</div></section></div>';
}

function repoLibraryHTML(){const key=AI_LIB.kw.trim().toLowerCase();const rows=AI_REPO_DECKS.filter(x=>(!AI_LIB.level||(x.level||'A1')===AI_LIB.level)&&(!AI_LIB.topic||x.topic===AI_LIB.topic)&&(!AI_LIB.format||itemFormat(x)===AI_LIB.format)&&(!key||((x.title||'')+' '+(x.topic||'')+' '+(x.kind||'')).toLowerCase().includes(key)));let h='<section class=ai-saved><div class=ai-library-tools><h3>Kho đề chung · '+rows.length+(AI_REPO_HAS_MORE?'+':'')+'</h3><button data-a=repo-refresh '+(AI_REPO_LOADING?'disabled':'')+'>'+(AI_REPO_LOADING?'Đang tải…':'↻ Làm mới')+'</button></div>';if(AI_REPO_ERROR)h+='<p class=mut>'+E(AI_REPO_ERROR)+'</p>';if(rows.length)h+=rows.map(x=>'<article class=ai-saved-item><div><b>'+E(x.title||AI_TYPES[x.kind]?.label||'Đề chung')+'</b><p class=mut><span class=eyebrow>CHUNG</span> · '+E(AI_TYPES[x.kind]?.label||x.kind||'')+' · '+E(x.topic||'Chủ đề chung')+' · '+E(x.level||'A1')+'</p></div><div class=ai-saved-actions><button data-a=repo-open data-id="'+E(x.id)+'">Xem bài</button><button data-a=repo-start data-id="'+E(x.id)+'">Làm ngay</button><button data-a=repo-delete data-id="'+E(x.id)+'">Xóa</button></div></article>').join('');else if(!AI_REPO_LOADING&&!AI_REPO_ERROR)h+='<p class=mut>Kho đề chung chưa có đề phù hợp.</p>';if(AI_REPO_HAS_MORE)h+='<button data-a=repo-more '+(AI_REPO_LOADING?'disabled':'')+'>Tải thêm đề</button>';return h+'</section>'}
function taskViewHTML(){
 const grouped=AI_SAVED.filter(x=>['reading','listening','exam'].includes(x.kind)).filter(matchesLibrary);
 const quizSets=AI_SAVED.filter(x=>x.kind==='quiz').filter(matchesLibrary);
 const quizDecksHTML=quizSets.length?'<h3>Bộ trắc nghiệm đã lưu · '+quizSets.length+'</h3>'+quizSets.slice().reverse().map(x=>'<article class=ai-saved-item><div><b>'+E(x.result?.title||'Bộ trắc nghiệm')+'</b><p class=mut>Trắc nghiệm · '+E(x.topic||'')+' · '+E(x.level||x.scope||'A1')+' · '+collectAIQuestions(x).length+' câu</p></div><div class=ai-saved-actions><button data-a=task-view data-id="'+E(x.id)+'">Xem bài</button><button data-a=task-start data-id="'+E(x.id)+'">Làm ngay</button><button data-a=saved-to-common data-id="'+E(x.id)+'" '+(AI_COMMON_SAVING_ID===x.id?'disabled':'')+'>'+(AI_COMMON_SAVING_ID===x.id?'Đang tải…':'☁ Đưa lên kho chung')+'</button><button data-a=local-delete data-id="'+E(x.id)+'">Xóa</button></div></article>').join(''):'';
 const key=AI_LIB.kw.trim().toLowerCase();
 const singles=AI_SAVED.flatMap(standaloneQuestions).filter(q=>(!AI_LIB.level||q.level===AI_LIB.level)&&(!AI_LIB.topic||q.topic===AI_LIB.topic)&&(!AI_LIB.format||q.format===AI_LIB.format)&&(!key||(q.question+' '+q.options.join(' ')+' '+q.topic).toLowerCase().includes(key)));
 let h='<section class=ai-hero><div class=eyebrow>TOCFL PRACTICE LIBRARY</div><h2>Kho bài</h2><p>Lưu bài đọc, bài nghe và ngân hàng câu hỏi để tạo đề luyện lại.</p>'+(AI_COMMON_STATUS?'<p class=mut role=status>'+E(AI_COMMON_STATUS)+'</p>':'')+'<div class=ai-task-tabs><button class="'+(['bank','detail'].includes(AI_TASK_TAB)?'active':'')+'" data-a=task-tab data-tab=bank>Bài đọc &amp; Bài nghe</button><button class="'+(AI_TASK_TAB==='single'?'active':'')+'" data-a=task-tab data-tab=single>Câu trắc nghiệm</button></div><div class=ai-library-tools><button data-a=task-tab data-tab=random>＋ Tạo đề ngẫu nhiên</button><button data-a=task-tab data-tab=history>Lịch sử làm bài ('+AI_ATTEMPTS.length+')</button><button data-t=read>＋ AI học tập</button></div></section>';
 if(['bank','single'].includes(AI_TASK_TAB))h+='<section class=ai-saved>'+libraryFilters()+(AI_TASK_TAB==='bank'?'<h3>Bài đọc &amp; Bài nghe · '+grouped.length+'</h3>': '<h3>Câu hỏi độc lập · '+singles.length+'</h3>')+(AI_TASK_TAB==='bank'?(grouped.length?grouped.slice().reverse().map(x=>'<article class=ai-saved-item><div><b>'+E(x.result?.title||AI_TYPES[x.kind]?.label||'Bài tập')+'</b><p class=mut>'+E(AI_TYPES[x.kind]?.label||'')+' · '+E(x.topic||'')+' · '+E(x.level||x.scope||'A1')+' · '+collectAIQuestions(x).length+' câu</p></div><div class=ai-saved-actions><button data-a=task-view data-id="'+E(x.id)+'">Xem bài</button><button data-a=task-start data-id="'+E(x.id)+'">Làm ngay</button><button data-a=saved-to-common data-id="'+E(x.id)+'" '+(AI_COMMON_SAVING_ID===x.id?'disabled':'')+'>'+(AI_COMMON_SAVING_ID===x.id?'Đang tải…':'☁ Đưa lên kho chung')+'</button><button data-a=local-delete data-id="'+E(x.id)+'">Xóa</button></div></article>').join(''):'<p class=mut>Chưa có bài đọc hoặc bài nghe phù hợp bộ lọc.</p>'):quizDecksHTML+(singles.length?singles.map(q=>'<article class=ai-saved-item><div><b>'+E(q.question)+'</b><p class=mut>'+E(q.topic)+' · '+E(q.level)+' · '+E(q.section)+'</p></div><div class=ai-saved-actions><button data-a=single-question data-id="'+E(q.sourceId)+'" data-i='+q.index+' data-sec="'+E(q.section)+'">Làm câu này</button></div></article>').join(''):'<p class=mut>Chưa có câu trắc nghiệm độc lập phù hợp. Tạo dạng Trắc nghiệm hoặc Đề tổng hợp trong AI học tập.</p>'))+'</section>';
 if(AI_TASK_TAB==='bank')h+=repoLibraryHTML();
 if(AI_TASK_TAB==='detail'&&AI_VIEW_ITEM)h+=savedPreviewHTML();
 if(AI_TASK_TAB==='history')h+='<section class=ai-saved><button data-a=task-tab data-tab=bank>← Kho bài</button><h3>Lịch sử làm bài</h3>'+(AI_ATTEMPTS.length?AI_ATTEMPTS.map(x=>'<article class=ai-saved-item><div><b>'+E(x.title)+'</b><p class=mut>'+new Date(x.completedAt).toLocaleString('vi-VN')+' · '+x.score+'/'+x.total+' câu đúng</p></div><button data-a=task-review data-id="'+E(x.id)+'">Xem lại</button></article>').join(''):'<p class=mut>Chưa có lượt làm bài nào.</p>')+'</section>';
 if(AI_TASK_TAB==='random')h+='<section class=ai-saved><button data-a=task-tab data-tab=bank>← Kho bài</button><h2>Tạo đề ngẫu nhiên</h2><p class=mut>Ghép nội dung có sẵn trong Kho bài, không gọi AI tạo lại.</p><div class=ai-random-form><label class=ai-check><input type=checkbox id=random-context checked> Lấy bài đọc &amp; bài nghe</label><div class=ai-random-grid><label>Số bài đọc<input id=random-reading type=number min=0 max=20 value=1></label><label>Số bài nghe<input id=random-listening type=number min=0 max=20 value=1></label></div><label class=ai-check><input type=checkbox id=random-single checked> Lấy câu trắc nghiệm độc lập</label><label>Số câu trắc nghiệm<input id=random-count type=number min=0 max=100 value=5></label><div class=ai-random-grid><label>Cấp độ<select id=random-level><option value="">Tất cả</option>'+['A1','A2','B1','B2','C1','C2'].map(x=>'<option>'+x+'</option>').join('')+'</select></label><label>Chủ đề<select id=random-topic multiple size=4>'+[...new Set(AI_SAVED.map(x=>x.topic).filter(Boolean))].sort().map(x=>'<option>'+E(x)+'</option>').join('')+'</select><small class=mut>Giữ Ctrl để chọn nhiều chủ đề; không chọn nghĩa là tất cả.</small></label></div><label>Dạng bài<select id=random-format><option value="">Mọi dạng bài</option>'+formatOptions()+'</select></label><label>Từ khóa<input id=random-keyword type=search placeholder="Ví dụ: 租房、交通、工作"></label><label class=ai-check><input type=checkbox id=random-priority> Ưu tiên câu chưa làm / làm sai nhiều</label><button class=pri data-a=random-build>🎲 Tạo đề &amp; Làm ngay</button></div>'+(AI_RANDOM_SHORTAGE?'<div class=ai-shortage><b>Hiện chỉ có '+AI_RANDOM_SHORTAGE.available+'/'+AI_RANDOM_SHORTAGE.requested+' câu phù hợp.</b><p>Bạn muốn làm '+AI_RANDOM_SHORTAGE.available+' câu này hay sang AI học tập tạo thêm?</p><button class=pri data-a=random-use>Vẫn làm '+AI_RANDOM_SHORTAGE.available+' câu</button><button data-a=random-ai>Sang AI học tập</button></div>':'')+'</section>';
 if(AI_TASK_TAB==='session'&&AI_QSESSION){const s=AI_QSESSION,q=s.questions[s.index],answered=s.questions.filter(x=>x.selected!=null).length,flagged=s.flags||[];if(s.done)h+='<section class=ai-saved><h2>'+s.score+'/'+s.questions.length+' câu đúng</h2><button class=pri data-a=task-show-result>Xem kết quả chi tiết</button><button data-a=task-exit>Về kho bài</button></section>';else h+='<section class="ai-workspace focus-work"><div class=focus-top><b>Tiến độ '+(s.index+1)+'/'+s.questions.length+' · Đã làm '+answered+'/'+s.questions.length+'</b><span class=focus-clock id=focus-clock>00:00</span><button data-a=task-exit>Thoát</button></div><div class=progress-track><i data-progress="'+(answered/s.questions.length*100)+'%"></i></div>'+taskQuestionHTML(q,s.index,false,true)+'<div class=ai-question-palette>'+s.questions.map((x,i)=>'<button class="'+(i===s.index?'current ':'')+(x.selected!=null?'answered ':'')+(flagged.includes(i)?'flagged':'')+'" data-a=task-jump data-i='+i+' aria-label="Câu '+(i+1)+'">'+(i+1)+'</button>').join('')+'</div><div class=ai-focus-footer><button data-a=task-prev '+(s.index===0?'disabled':'')+'>← Câu trước</button><button data-a=task-flag class="'+(flagged.includes(s.index)?'flag-on':'')+'">'+(flagged.includes(s.index)?'★ Đã đánh dấu':'☆ Đánh dấu')+'</button>'+(s.index===s.questions.length-1||answered===s.questions.length?'<button class=pri data-a=task-submit>Nộp bài</button>':'<button class=pri data-a=task-next>Câu tiếp →</button>')+'</div></section>'}
 if(AI_TASK_TAB==='result'&&AI_QSESSION?.done)h+='<section class=ai-saved><h2>'+AI_QSESSION.score+'/'+AI_QSESSION.questions.length+' câu đúng</h2><button data-a=translation-toggle>'+(AI_TRANSLATIONS?'Ẩn bản dịch':'Xem bản dịch')+'</button>'+AI_QSESSION.questions.map((q,i)=>taskQuestionHTML(q,i,true)).join('')+'<button class=pri data-a=task-exit>Về kho bài</button></section>';
 if(AI_TASK_TAB==='review'&&AI_REVIEW)h+='<section class=ai-saved><button data-a=task-tab data-tab=history>← Lịch sử</button><h2>'+E(AI_REVIEW.title)+'</h2><p class=mut>'+AI_REVIEW.score+'/'+AI_REVIEW.total+' câu đúng</p><button data-a=translation-toggle>'+(AI_TRANSLATIONS?'Ẩn bản dịch':'Xem bản dịch')+'</button>'+AI_REVIEW.questions.map((q,i)=>taskQuestionHTML(q,i,true)).join('')+'</section>';
 return h;
}
V.tasks=()=>taskViewHTML();
V.read=()=>{
 AI_TRANSLATIONS=false;
 const k=AI_TYPES[AI_KIND]||AI_TYPES.reading;
 let h='<section class=ai-hero><div class=eyebrow>AI LEARNING STUDIO</div><h2>Học cùng AI</h2><p>Tạo học liệu luyện thi theo phong cách TOCFL, dùng chữ phồn thể Đài Loan.</p><div class=ai-types>'+Object.keys(AI_TYPES).map(id=>'<button class="ai-type '+(id===AI_KIND?'active':'')+'" data-a=ai-kind data-kind='+id+'><span>'+AI_TYPES[id].icon+'</span><b>'+AI_TYPES[id].label+'</b></button>').join('')+'</div></section>';
 if(R?.err)h+='<p class=ai-error>'+E(R.err)+'</p>';if(R?.health)h+='<p class=mut>'+E(R.health)+'</p>';if(AI_KIND==='exam')h+='<p><button data-a=random-open>＋ Lắp đề từ Kho bài</button></p>';if(AI_MINI_ID){const recent=AI_SAVED.find(x=>x.id===AI_MINI_ID);if(recent)h+='<div class=ai-mini-bar><span>'+E(AI_TYPES[recent.kind]?.label||'Bài tập')+' · '+E(recent.topic||'Chủ đề chung')+' · '+E(recent.level||'A1')+'</span><div class=ai-mini-actions><button class=pri data-a=mini-start data-id="'+E(recent.id)+'">Làm ngay</button><button data-a=mini-view data-id="'+E(recent.id)+'">Xem bài</button><button class=ghost data-a=mini-next>Tạo bài tiếp</button></div></div>';}
 if(R?.result)h+='<section class=ai-workspace><div class=ai-result-toolbar><button data-a=ai-back>← Quay lại tạo bài</button><button data-t=tasks>Đến kho Bài tập →</button></div>'+resultHTML()+'</section>';
 else h+='<section class=ai-builder><div class=ai-builder-head><div><div class=eyebrow>THIẾT LẬP ĐỀ LUYỆN</div><h3>Tạo '+k.label.toLowerCase()+'</h3><p class=mut>AI tự điều chỉnh cấu trúc và độ dài theo dạng TOCFL.</p></div><b>'+k.icon+' '+k.label+'</b></div>'+(R?.l?'<div class=ai-generating><span></span><span></span><span></span><small>AI đang tạo đề theo cấu trúc TOCFL…</small></div>':'')+'<div class=ai-form-grid><label>Chủ đề<input id=topic placeholder="Ví dụ: thuê nhà, giao thông, đi học"></label><label>Phạm vi từ vựng<select id=ai-scope><option value=1>1 · Novice 1</option><option value=2>2 · Novice 2</option><option value=A1 selected>A1 · Level 1</option><option value=A2>A2 · Level 2</option><option value=B1>B1 · Level 3</option><option value=B2>B2 · Level 4</option></select></label></div>'+(AI_KIND==='listening'?'<div class=ai-form-grid><label>Kiểu nghe<select id=ai-listen-mode><option value=short'+(AI_LISTEN_MODE==='short'?' selected':'')+'>Nghe ngắn · mỗi audio 1 câu</option><option value=long'+(AI_LISTEN_MODE==='long'?' selected':'')+'>Nghe dài · 1 audio nhiều câu</option></select></label></div>':'')+(AI_FORMATS[AI_KIND]?.length>1?'<div class=ai-form-grid data-listen=short style="display:'+(AI_KIND==='listening'&&AI_LISTEN_MODE==='long'?'none':'')+'"><label>Dạng bài<select id=ai-format>'+AI_FORMATS[AI_KIND].filter(([value])=>value!=='l_long').map(([value,label])=>'<option value="'+value+'">'+label+'</option>').join('')+'</select></label></div>':'')+(AI_KIND==='quiz'?'<div class=ai-form-grid><label>Số câu trắc nghiệm<select id=ai-question-count><option value=5>5 câu</option><option value=10 selected>10 câu</option><option value=15>15 câu</option><option value=20>20 câu</option><option value=25>25 câu</option><option value=30>30 câu</option></select></label></div>':AI_KIND==='listening'?'<div class=ai-form-grid data-listen=long style="display:'+(AI_LISTEN_MODE==='long'?'':'none')+'"><label>Số câu hỏi<select id=ai-long-count><option value=3>3 câu</option><option value=4>4 câu</option><option value=5>5 câu</option></select></label></div><div class=ai-form-grid data-listen=short style="display:'+(AI_LISTEN_MODE==='long'?'none':'')+'"><label>Số câu nghe<select id=ai-question-count><option value=1>1 audio · 1 câu</option><option value=3>3 audio · 3 câu</option><option value=5>5 audio · 5 câu</option><option value=7 selected>7 audio · 7 câu</option><option value=10>10 audio · 10 câu</option></select><small>Mỗi audio có một câu hỏi riêng, theo dạng luyện nghe TOCFL.</small></label></div>':'')+(AI_KIND==='listening'?'<label class=ai-check><input type=checkbox id=ai-verify checked> Kiểm tra lại đáp án (chậm hơn, tốn thêm quota)</label>':'')+'<label class=ai-instructions>Yêu cầu thêm (không bắt buộc)<textarea id=extra placeholder="Ví dụ: ưu tiên từ Bài 1–15, hạn chế từ ngoài danh sách...">Ưu tiên từ vựng thuộc cấp độ đã chọn. Dùng phồn thể Đài Loan, câu hỏi và phương án nhiễu theo phong cách TOCFL.</textarea></label><details class=ai-connection '+(WORKER_URL?'':'open')+'><summary>Cấu hình kết nối</summary><div class=ai-backend-row><label>Cloudflare Worker URL<input id=worker type=url value="'+DEFAULT_WORKER_URL+'" readonly aria-readonly=true spellcheck=false></label><button data-a=health>Kiểm tra kết nối</button></div></details><div class=ai-builder-footer><span class=mut>'+W.length+' từ trong kho</span><button class=pri data-a=ai '+(R?.l?'disabled':'')+'>'+(R?.l?'Đang tạo...':'✦ Tạo '+k.label.toLowerCase())+'</button></div></section>';
 if(AI_VIEW_ITEM&&AI_PREVIEW_FROM==='read')h+=savedPreviewHTML();
  return h;
};
async function ai(){
 const base=aiWorkerBase();
 if(!base){R={kind:AI_KIND,err:'Chưa có URL Worker.'};return rd()}
 WORKER_URL=DEFAULT_WORKER_URL;localStorage.setItem('cn_worker_url',DEFAULT_WORKER_URL);
 const scope=$('#ai-scope')?.value||localStorage.getItem('cn_ai_scope')||'A1';localStorage.setItem('cn_ai_scope',scope);const map={'1':'Novice 1','2':'Novice 2','A1':'Level 1','A2':'Level 2','B1':'Level 3','B2':'Level 4'};
 const sourceLevel=map[scope],words=aiPickVocab(sourceLevel);
 if(!words.length){R={kind:AI_KIND,err:'Kho từ chưa có dữ liệu cấp '+scope+' ('+sourceLevel+'). Kiểm tra cột cấp độ trong CSV.'};return rd()}
 const topic=$('#topic')?.value.trim()||'Đời sống hằng ngày',instructions=$('#extra')?.value||'',targetLevel=scope==='1'?'TOCFL A1':scope==='2'?'TOCFL A2':'TOCFL '+scope;
 const isLong=AI_KIND==='listening'&&AI_LISTEN_MODE==='long';
 const format=isLong?'l_long':$('#ai-format')?.value||'',questionCount=isLong?+($('#ai-long-count')?.value||3):AI_KIND==='quiz'?Math.max(5,Math.min(30,+($('#ai-question-count')?.value||10))):AI_KIND==='listening'?Math.max(1,Math.min(10,+($('#ai-question-count')?.value||7))):undefined,avoid=aiAvoid();
 const verify=AI_KIND==='listening'&&$('#ai-verify')?.checked!==false;
 R={kind:AI_KIND,l:1,topic,instructions,format};rd();
 try{
  const payload={level:targetLevel,topic,format,questionCount,verify,vocabularyScope:scope+' / '+sourceLevel,vocabularyMode:'strict',instructions,avoid,
   vocabulary:words.map(w=>({word:w.w,pinyin:w.p,meaning:w.m,example:w.ex,topic:w.tp,level:w.lv}))};
  const res=await fetch(base+'/api/generate/'+AI_TYPES[AI_KIND].endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
  const data=await res.json();if(!res.ok||!data.ok)throw new Error(data.error||'Worker trả về lỗi.');
  normalizeLessonFields(data.result);R={kind:AI_KIND,topic,scope,format,result:data.result,answers:{},meta:data.meta};saveAILesson();
  if(AI_KIND==='listening'&&data.meta?.quality?.shortfall>0)alert('Đã bỏ '+data.meta.quality.shortfall+' audio không đạt kiểm tra.');
 }catch(err){R={kind:AI_KIND,topic,scope,format,instructions,err:err.message||'Không kết nối được Worker.'}}
 rd();
}
function deleteLocalLesson(id){
 const item=AI_SAVED.find(x=>x.id===id);if(!item)return;
 const title=item.result?.title||'bài tập này';
 if(!confirm('Xóa “'+title+'” khỏi Bài tập trên thiết bị này? Thao tác này không thể hoàn tác.'))return;
 AI_SAVED=AI_SAVED.filter(x=>x.id!==id);persistAISaved();
 if(AI_VIEW_ITEM?.id===id){AI_VIEW_ITEM=null;AI_TASK_TAB='bank'}
 AI_COMMON_STATUS='Đã xóa “'+title+'” khỏi Bài tập trên thiết bị này.';rd();
}
async function deleteRepoDeck(id){
 const item=AI_REPO_DECKS.find(x=>x.id===id),title=item?.title||'đề này';
 if(!confirm('Xóa “'+title+'” khỏi KHO CHUNG? Tất cả người dùng sẽ không còn thấy đề này.'))return;
 const base=aiWorkerBase();if(!base){AI_COMMON_STATUS='Chưa có URL Worker.';return rd()}
 let key=sessionStorage.getItem(AI_ADMIN_KEY_SESSION)||'';
 if(!key){key=prompt('Nhập admin key để xóa đề khỏi kho chung:')||'';if(!key)return;sessionStorage.setItem(AI_ADMIN_KEY_SESSION,key)}
 AI_COMMON_STATUS='Đang xóa “'+title+'” khỏi kho đề chung…';rd();
 try{
  const res=await fetch(base+'/api/decks/'+encodeURIComponent(id),{method:'DELETE',headers:{'X-Admin-Key':key}});
  const data=await res.json();
  if(!res.ok||!data.ok){if(res.status===403)sessionStorage.removeItem(AI_ADMIN_KEY_SESSION);throw new Error(data.error||'Không xóa được đề.')}
  AI_REPO_DECKS=AI_REPO_DECKS.filter(x=>x.id!==id);
  if(AI_VIEW_ITEM?.id===id){AI_VIEW_ITEM=null;AI_TASK_TAB='bank'}
  AI_COMMON_STATUS='Đã xóa “'+title+'” khỏi kho đề chung.';
  await loadRepoDecks(true);
 }catch(e){AI_COMMON_STATUS='Xóa khỏi kho chung thất bại: '+(e.message||'Lỗi không xác định.');rd()}
}
async function uploadSavedToCommon(id){
 const item=AI_SAVED.find(x=>x.id===id);
 if(!item?.result)return;
 const base=aiWorkerBase();
 if(!base){AI_COMMON_STATUS='Chưa có URL Worker. Hãy cấu hình kết nối trong AI học tập.';return rd()}
 let key=sessionStorage.getItem(AI_ADMIN_KEY_SESSION)||'';
 if(!key){key=prompt('Nhập admin key để đưa bài này lên kho đề chung:')||'';if(!key)return;sessionStorage.setItem(AI_ADMIN_KEY_SESSION,key)}
 AI_COMMON_SAVING_ID=id;AI_COMMON_STATUS='Đang đưa “'+(item.result?.title||'bài tập')+'” lên kho chung…';rd();
 try{
  const sharedResult=JSON.parse(JSON.stringify(item.result));if(itemFormat(item))sharedResult._format=itemFormat(item);const payload={kind:item.kind,title:item.result?.title||item.title||AI_TYPES[item.kind]?.label||'Đề chung',level:item.level|| (item.scope==='1'?'A1':item.scope==='2'?'A2':item.scope)||'A1',topic:item.topic||'',result:sharedResult};
  const res=await fetch(base+'/api/decks',{method:'POST',headers:{'Content-Type':'application/json','X-Admin-Key':key},body:JSON.stringify(payload)});
  const data=await res.json();
  if(!res.ok||!data.ok){if(res.status===403)sessionStorage.removeItem(AI_ADMIN_KEY_SESSION);throw new Error(data.error||'Không lưu được đề.')}
  AI_SAVED=AI_SAVED.filter(x=>x.id!==id);
  persistAISaved();
  if(AI_VIEW_ITEM?.id===id){AI_VIEW_ITEM=null;AI_TASK_TAB='bank'}
  AI_COMMON_STATUS='Đã đưa “'+(payload.title)+'” lên kho đề chung thành công. Bản local đã được chuyển khỏi Bài tập.';
  await loadRepoDecks(true);
 }catch(e){AI_COMMON_STATUS='Đưa lên kho chung thất bại: '+(e.message||'Lỗi không xác định.')}
 finally{AI_COMMON_SAVING_ID=null;rd()}
}
function saveAILesson(){
 if(!R?.result)return;
 normalizeLessonFields(R.result);
 const item=JSON.parse(JSON.stringify(R));delete item.l;delete item.answers;
 item.origin='local';item.id='ai_'+Date.now()+'_'+Math.random().toString(36).slice(2,7);item.savedAt=Date.now();item.status='ready';item.hasTranslation=true;item.level=item.scope==='1'?'A1':item.scope==='2'?'A2':item.scope||'A1';
 AI_SAVED.push(item);if(!persistAISaved()){AI_SAVED.pop();rd();return}AI_MINI_ID=item.id;R=null;rd();
}
async function checkWorker(){
 const base=aiWorkerBase();
 if(!base){R={kind:AI_KIND,err:'Chưa có URL backend.'};return rd()}
 try{WORKER_URL=DEFAULT_WORKER_URL;localStorage.setItem('cn_worker_url',DEFAULT_WORKER_URL)}catch(e){}
 R={kind:AI_KIND,health:'Đang kiểm tra...'};rd();
 try{
  const r=await fetch(base+'/api/health',{cache:'no-store'});
  const d=await r.json();
  if(!r.ok||!d.ok)throw new Error(d.error||'Health check thất bại.');
  const aiReady=Boolean(d.aiConfigured??d.configured);
  R={kind:AI_KIND,health:[
   aiReady?'AI: '+(d.provider||'Cloudflare Workers AI')+' · '+(d.model||'model chưa rõ'):'AI: chưa gắn binding AI',
   d.fallback===false?'Dự phòng: đã tắt':'Dự phòng: trạng thái không xác định',
   'D1: '+(d.database?'đã cấu hình':'chưa cấu hình'),
   'Neural TTS: '+(d.tts?'đã khai báo đủ biến':'chưa đủ biến'),
   'Audio cache: '+(d.audioCache?'đã gắn R2':'chưa gắn R2'),
   'Worker: '+(d.workerVersion||'chưa có mã phiên bản')
  ].join(' · ')}
 }catch(e){R={kind:AI_KIND,health:'Không kết nối được Worker: '+e.message}}
 rd();
}


document.addEventListener('click',e=>{
 const t=e.target.closest('[data-a]');if(!t)return;const a=t.dataset.a;
 if(a==='task-tab'){stopLessonAudio();AI_TASK_TAB=t.dataset.tab;AI_QSESSION=null;AI_REVIEW=null;AI_TRANSLATIONS=false;AI_PREVIEW_ANSWERS=false;AI_VIEW_ITEM=null;AI_RANDOM_SHORTAGE=null;rd()}
 else if(a==='task-view'||a==='mini-view'){const x=AI_SAVED.find(v=>v.id===t.dataset.id);if(x){stopLessonAudio();AI_PREVIEW_FROM=tab;AI_VIEW_ITEM=x;AI_TRANSLATIONS=false;AI_PREVIEW_ANSWERS=false;AI_TASK_TAB='detail';rd()}}
 else if(a==='sheet-close'||a==='sheet-backdrop'){if(a==='sheet-backdrop'&&e.target!==t)return;stopLessonAudio();AI_TASK_TAB='bank';AI_VIEW_ITEM=null;AI_PREVIEW_ANSWERS=false;rd()}
 else if(a==='audio-play'){
  const p=t.closest('[data-audio-player]');
  if(p){const text=(p.dataset.audioText||'').trim();if(AI_SPEECH_PAUSED&&text===AI_SPEECH_TEXT)resumeLessonAudio();else startLessonAudio(0,text,p)}
 }
 else if(a==='audio-pause'){pauseLessonAudio()}
 else if(a==='audio-download'){downloadLessonAudio(t.closest('[data-audio-player]'))}
 else if(a==='audio-stop'){
  const p=t.closest('[data-audio-player]');stopLessonAudio();
  if(p){const st=p.querySelector('[data-audio-status]');if(st)st.textContent='Đã dừng.';const progress=p.querySelector('[data-audio-progress]');if(progress)progress.textContent='0 / '+buildSpeechParts(p.dataset.audioText||'').length+' câu'}
 }
 else if(a==='preview-answer-toggle'){stopLessonAudio();AI_PREVIEW_ANSWERS=!AI_PREVIEW_ANSWERS;rd()}
 else if(a==='save-to-common'){saveToCommon()}
 else if(a==='repo-open'){openRepoDeck(t.dataset.id)}
 else if(a==='repo-start'){startRepoDeck(t.dataset.id)}
 else if(a==='repo-refresh'){loadRepoDecks(true)}
 else if(a==='repo-more'){loadRepoDecks(false)}
 else if(a==='saved-to-common'){uploadSavedToCommon(t.dataset.id)}
 else if(a==='local-delete'){deleteLocalLesson(t.dataset.id)}
 else if(a==='repo-delete'){deleteRepoDeck(t.dataset.id)}
 else if(a==='task-start'){const x=AI_SAVED.find(v=>v.id===t.dataset.id);if(x)startAITask(collectAIQuestions(x),x.result?.title||'Làm lại bài','saved',x.id)}
 else if(a==='task-random'){AI_TASK_TAB='random';tab='tasks';rd()}
  else if(a==='random-open'){AI_TASK_TAB='random';tab='tasks';AI_RANDOM_SHORTAGE=null;rd()}
 else if(a==='single-question'){const item=AI_SAVED.find(x=>x.id===t.dataset.id),q=item&&standaloneQuestions(item).find(z=>z.index===+t.dataset.i&&z.section===t.dataset.sec);if(q)startAITask([q],'Luyện câu hỏi độc lập','single',q.sourceId)}
 else if(a==='random-build'||a==='random-use'||a==='random-ai'){
  if(a==='random-ai'){AI_RANDOM_SHORTAGE=null;tab='read';rd();return}
  const level=$('#random-level')?.value||'',topics=Array.from($('#random-topic')?.selectedOptions||[]).map(o=>o.value).filter(Boolean),kw=($('#random-keyword')?.value||'').trim().toLowerCase(),useContext=$('#random-context')?.checked!==false,useSingle=$('#random-single')?.checked!==false;
  const wantR=useContext?Math.max(0,+($('#random-reading')?.value||0)):0,wantL=useContext?Math.max(0,+($('#random-listening')?.value||0)):0,wantQ=useSingle?Math.max(0,+($('#random-count')?.value||0)):0,requested=wantR+wantL+wantQ;
  const format=$('#random-format')?.value||'',matchItem=x=>(!level||(x.level||x.scope||'A1')===level)&&(!topics.length||topics.includes(x.topic))&&(!format||itemFormat(x)===format)&&(!kw||((x.topic||'')+' '+JSON.stringify(x.result||{})).toLowerCase().includes(kw));
  let reads=sh(AI_SAVED.filter(x=>(x.kind==='reading'||(x.kind==='exam'&&(x.result?.reading?.questions?.length||x.result?.reading?.items?.length)))&&matchItem(x))),listens=sh(AI_SAVED.filter(x=>(x.kind==='listening'||(x.kind==='exam'&&(x.result?.listening?.questions?.length||x.result?.listening?.items?.length)))&&matchItem(x)));
  const rankItems=arr=>$('#random-priority')?.checked?arr.sort((a,b)=>{const score=x=>contextQuestions(x,arr===reads?'reading':'listening').reduce((n,q)=>{const z=questionStats(q);return n+(z.seen===0?2:z.wrong*3)},0);return score(b)-score(a)}):arr;
  reads=rankItems(reads);listens=rankItems(listens);
  let standalone=AI_SAVED.flatMap(standaloneQuestions).filter(q=>(!level||q.level===level)&&(!topics.length||topics.includes(q.topic))&&(!kw||(q.question+' '+q.options.join(' ')+' '+q.topic).toLowerCase().includes(kw)));
  if($('#random-priority')?.checked)standalone.sort((a,b)=>{const x=questionStats(a),y=questionStats(b);return (y.seen===0?2:y.wrong*3)-(x.seen===0?2:x.wrong*3)});else standalone=sh(standalone);
  const chosenR=reads.slice(0,wantR),chosenL=listens.slice(0,wantL),chosenQ=standalone.slice(0,wantQ);let qs=chosenR.flatMap(x=>contextQuestions(x,'reading')).concat(chosenL.flatMap(x=>contextQuestions(x,'listening')),chosenQ).map(q=>({...q,selected:null}));
  const available=qs.length,requestedItems=wantQ+Math.round(wantR*(reads.length?reads.reduce((n,x)=>n+contextQuestions(x,'reading').length,0)/reads.length:3))+Math.round(wantL*(listens.length?listens.reduce((n,x)=>n+contextQuestions(x,'listening').length,0)/listens.length:3));
  const sourceShort=chosenR.length<wantR||chosenL.length<wantL||chosenQ.length<wantQ;
  if(a==='random-build'&&sourceShort){AI_RANDOM_SHORTAGE={available,requested:Math.max(available,requestedItems),questions:qs};rd();return}
  if(!qs.length){AI_RANDOM_SHORTAGE={available:0,requested:requestedItems,questions:[]};rd();return}
  AI_RANDOM_SHORTAGE=null;startAITask(qs,'Đề ngẫu nhiên · '+available+' nguồn','random',null);
 }
 else if(a==='task-answer'){const s=AI_QSESSION,q=s?.questions[s.index];if(q&&q.selected==null){q.selected=+t.dataset.j;if(q.selected===q.answer&&q.answer>=0)s.score++;rd()}}
 else if(a==='task-next'){stopLessonAudio();const s=AI_QSESSION;if(s&&s.index<s.questions.length-1){s.index++;rd();prefetchSessionAudio()}}
 else if(a==='task-prev'){stopLessonAudio();const s=AI_QSESSION;if(s&&s.index>0){s.index--;rd();prefetchSessionAudio()}}
 else if(a==='task-jump'){stopLessonAudio();const s=AI_QSESSION;if(s&&Number.isInteger(+t.dataset.i)&&+t.dataset.i>=0&&+t.dataset.i<s.questions.length){s.index=+t.dataset.i;rd();prefetchSessionAudio()}}
 else if(a==='task-flag'){const s=AI_QSESSION;if(s){s.flags=s.flags||[];s.flags.includes(s.index)?s.flags=s.flags.filter(i=>i!==s.index):s.flags.push(s.index);rd()}}
 else if(a==='task-submit'){stopLessonAudio();if(AI_QSESSION&&!AI_QSESSION.done)finishAITask()}
 else if(a==='task-exit'){
  stopLessonAudio();
  if(AI_FOCUS&&setExitModal(true))return;
  // Fail-safe: if the confirmation dialog is missing, never leave the exit button inert.
  clearInterval(AI_CLOCK);AI_CLOCK=null;AI_FOCUS=false;AI_QSESSION=null;AI_REVIEW=null;AI_TASK_TAB='bank';tab=AI_EXIT_FROM==='studio'?'read':'tasks';rd();
 }
 else if(a==='task-show-result'){AI_TASK_TAB='result';rd()}
 else if(a==='task-review'){AI_REVIEW=AI_ATTEMPTS.find(x=>x.id===t.dataset.id)||null;AI_TRANSLATIONS=false;AI_TASK_TAB='review';rd()}
 else if(a==='translation-toggle'){AI_TRANSLATIONS=!AI_TRANSLATIONS;rd()}
 else if(a==='mini-start'){const x=AI_SAVED.find(v=>v.id===t.dataset.id);if(x)startAITask(collectAIQuestions(x),x.result?.title||'Làm bài','saved',x.id)}
 else if(a==='mini-next'){AI_MINI_ID=null;R=null;rd()}
 else if(a==='random-use'){const qs=AI_RANDOM_SHORTAGE?.questions||[];AI_RANDOM_SHORTAGE=null;if(qs.length)startAITask(qs,'Đề ngẫu nhiên','random',null);else{AI_TASK_TAB='random';rd()}}
 else if(a==='exit-cancel'){setExitModal(false)}
 else if(a==='exit-confirm'){stopLessonAudio();setExitModal(false);clearInterval(AI_CLOCK);AI_CLOCK=null;AI_FOCUS=false;AI_QSESSION=null;AI_TASK_TAB='bank';tab=AI_EXIT_FROM==='studio'?'read':'tasks';rd()}
});

document.addEventListener('change',e=>{
 if(e.target.id==='ai-listen-mode'){AI_LISTEN_MODE=e.target.value;document.querySelectorAll('[data-listen]').forEach(el=>el.style.display=el.dataset.listen===AI_LISTEN_MODE?'':'none');return}
 if(e.target.matches('[data-audio-rate]')){const rate=+e.target.value;if(!Number.isFinite(rate))return;if(AI_TTS_AUDIO){AI_TTS_AUDIO.playbackRate=Math.max(.5,Math.min(2,rate));return}AI_SPEECH_RATE=rate*.85;const p=e.target.closest('[data-audio-player]');if(p&&activePlayer()===p&&AI_SPEECH_PARTS.length&&!AI_SPEECH_PAUSED&&AI_SPEECH_INDEX<AI_SPEECH_PARTS.length)startLessonAudio(AI_SPEECH_INDEX,p.dataset.audioText,p);return}
 const key={'library-level':'level','library-topic':'topic','library-format':'format'}[e.target.id];if(key){AI_LIB[key]=e.target.value;rd()}
});
document.addEventListener('keydown',e=>{if(e.key!=='Escape')return;if(AI_FOCUS){stopLessonAudio();setExitModal(true);return}if(AI_VIEW_ITEM){stopLessonAudio();AI_TASK_TAB='bank';AI_VIEW_ITEM=null;AI_PREVIEW_ANSWERS=false;rd()}});
window.addEventListener('beforeunload',stopLessonAudio);
window.addEventListener('pagehide',stopLessonAudio);

rd();loadCSV();loadRepoDecks(true);

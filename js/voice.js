/* ======================================================================
   Voice module v2 — Web Speech API cho luyện nghe tiếng Trung.
   Các biến AI_SPEECH_TEXT / RATE / TIMER / PAUSED được khai báo ở js/ai.js.
   ====================================================================== */
let AI_SPEECH_PARTS=[],AI_SPEECH_INDEX=0,AI_SPEECH_PLAYER=null,AI_SPEECH_TOKEN=0,
    AI_SPEECH_VOICE=null,AI_SPEECH_VOICE2=null,AI_SPEECH_UTT=null,AI_SPEECH_WATCH=null,
    AI_VOICES_READY=null;
const AI_VOICE_PREF_KEY='cn_voice_name';

/* Nạp danh sách giọng một lần; timeout luôn gỡ listener để tránh rò rỉ. */
function loadVoices(){
 if(AI_VOICES_READY)return AI_VOICES_READY;
 if(!('speechSynthesis'in window))return AI_VOICES_READY=Promise.resolve([]);
 const synth=window.speechSynthesis;
 AI_VOICES_READY=new Promise(resolve=>{
  let settled=false;
  const finish=list=>{
   if(settled)return;settled=true;
   clearTimeout(timer);synth.removeEventListener('voiceschanged',onChange);
   if(!list.length)AI_VOICES_READY=null;
   resolve(list);
  };
  const onChange=()=>{const list=synth.getVoices();if(list.length)finish(list)};
  const timer=setTimeout(()=>finish(synth.getVoices()),2200);
  const first=synth.getVoices();
  if(first.length){finish(first);return}
  synth.addEventListener('voiceschanged',onChange);
 });
 return AI_VOICES_READY;
}

/* Mandarin only: zh-HK / Yue never used as a fallback. */
async function pickVoices(){
 if(!('speechSynthesis'in window)||typeof SpeechSynthesisUtterance==='undefined')return {main:null,reason:'unsupported'};
 const all=await loadVoices();
 const lang=v=>(v.lang||'').replace(/_/g,'-').toLowerCase();
 const chinese=all.filter(v=>/^(zh|cmn)(-|$)/.test(lang(v)));
 if(!chinese.length)return {main:null,reason:'missing'};
 const isCantonese=v=>/-hk\b|^yue/.test(lang(v))||/cantonese|粵|粤|廣東|广东|hiu-?gaai|wan-?lung|sin-?ji/i.test(v.name||'');
 const mandarin=chinese.filter(v=>!isCantonese(v));
 if(!mandarin.length)return {main:null,reason:'cantonese-only'};
 const region=v=>/-tw\b|hant/.test(lang(v))?0:/-cn\b|hans/.test(lang(v))?1:2;
 const quality=v=>/natural|neural|online/i.test(v.name||'')?0:/google|microsoft/i.test(v.name||'')?1:2;
 let preferred='';try{preferred=localStorage.getItem(AI_VOICE_PREF_KEY)||''}catch(e){}
 mandarin.sort((a,b)=>(Number(b.name===preferred)-Number(a.name===preferred))||region(a)-region(b)||quality(a)-quality(b));
 const main=mandarin[0],second=mandarin.find(v=>v.name!==main.name&&region(v)===region(main))||null;
 return {main,second,reason:region(main)===0?'zh-TW':region(main)===1?'zh-CN':'zh'};
}

/* Each newline is a speaker turn; split long utterances without lookbehind. */
function splitSpeechSentences(text){
 const out=[];
 const sentences=String(text||'').replace(/[ \t]+/g,' ').match(/[^。！？!?；;…]+[。！？!?；;…]*/gu)||[];
 for(const raw of sentences){
  const sentence=raw.trim();if(!/[\p{L}\p{N}]/u.test(sentence))continue;
  if(sentence.length<=36){out.push(sentence);continue}
  let buffer='';
  for(const part of (sentence.match(/[^，,、]+[，,、]*/gu)||[sentence])){
   if(buffer&&(buffer+part).length>36){out.push(buffer);buffer=part}else buffer+=part;
  }
  if(buffer)out.push(buffer);
 }
 return out;
}
function buildSpeechParts(text){
 const turns=String(text||'').split(/\n+/).map(x=>x.trim()).filter(Boolean),multi=turns.length>1;
 return turns.flatMap((turn,turnIndex)=>{
  const sentences=splitSpeechSentences(turn.replace(/^※/,''));
  return sentences.map((sentence,index)=>({text:sentence,voice:multi?turnIndex%2:0,turnEnd:index===sentences.length-1}));
 });
}
function activePlayer(){
 if(AI_SPEECH_PLAYER?.isConnected)return AI_SPEECH_PLAYER;
 if(!AI_SPEECH_TEXT)return null;
 AI_SPEECH_PLAYER=[...document.querySelectorAll('[data-audio-player]')].find(p=>p.dataset.audioText===AI_SPEECH_TEXT)||null;
 return AI_SPEECH_PLAYER;
}
function speechStatus(message){const el=activePlayer()?.querySelector('[data-audio-status]');if(el)el.textContent=message}
function updateAudioUI(){const el=activePlayer()?.querySelector('[data-audio-progress]');if(el)el.textContent=AI_SPEECH_PARTS.length?Math.min(AI_SPEECH_INDEX+1,AI_SPEECH_PARTS.length)+' / '+AI_SPEECH_PARTS.length+' câu thoại':'0 / 0 câu thoại'}


/* ---------------- Azure Neural TTS client ---------------- */
let AI_TTS_AUDIO=null,AI_TTS_TOKEN=0;
const AI_TTS_URLS=new Map(),AI_TTS_PREFETCHED=new Set();
function ttsSegments(text){
 const turns=String(text||"").split(/\n+/).map(value=>value.trim()).filter(Boolean);
 let turn=0;
 return turns.map(value=>value.startsWith("※")?{speaker:2,text:value.slice(1)}:{speaker:turn++%2,text:value});
}
async function getNeuralUrl(text){
 const base=aiWorkerBase();
 if(!base)throw new Error("no-worker");
 const key=base+"\n"+text;
 if(AI_TTS_URLS.has(key))return AI_TTS_URLS.get(key);
 const pending=(async()=>{
  const response=await fetch(base+"/api/tts",{
   method:"POST",headers:{"Content-Type":"application/json"},
   body:JSON.stringify({segments:ttsSegments(text)})
  });
  if(!response.ok)throw new Error("tts-"+response.status);
  const blob=await response.blob();
  if(!blob.type.includes("audio"))throw new Error("invalid-audio");
  return URL.createObjectURL(blob);
 })();
 AI_TTS_URLS.set(key,pending);
 try{
  const url=await pending;
  AI_TTS_URLS.set(key,url);
  while(AI_TTS_URLS.size>24){
   const firstKey=AI_TTS_URLS.keys().next().value,old=AI_TTS_URLS.get(firstKey);
   AI_TTS_URLS.delete(firstKey);
   if(typeof old==="string")URL.revokeObjectURL(old);
  }
  return url;
 }catch(error){AI_TTS_URLS.delete(key);throw error}
}
function prefetchNeural(text){
 const content=String(text||"").trim();
 if(!content||content.length>1400||AI_TTS_PREFETCHED.has(content))return;
 AI_TTS_PREFETCHED.add(content);
 getNeuralUrl(content).catch(()=>{});
}
let AI_TTS_BLOCKED_UNTIL=0;
async function tryNeural(content,player,token){
 const live=()=>activePlayer()||player;
 const setMessage=message=>{const status=live()?.querySelector("[data-audio-status]");if(status)status.textContent=message};
 if(Date.now()<AI_TTS_BLOCKED_UNTIL)return false;
 try{
  setMessage("Đang tải giọng tự nhiên…");
  const url=await getNeuralUrl(content);
  if(token!==AI_TTS_TOKEN)return true;
  AI_SPEECH_TEXT=content;AI_SPEECH_PLAYER=live();
  const current=live(),audio=new Audio(url);
  audio.preload="auto";
  audio.playbackRate=Math.max(.5,Math.min(2,+(current?.querySelector("[data-audio-rate]")?.value||1)));
  audio.preservesPitch=true;
  AI_TTS_AUDIO=audio;AI_SPEECH_PAUSED=false;AI_SPEECH_PARTS=[];AI_SPEECH_INDEX=0;
  audio.onended=()=>{if(AI_TTS_AUDIO!==audio)return;AI_TTS_AUDIO=null;AI_SPEECH_PAUSED=false;setMessage("Đã phát xong · giọng Đài Loan Neural")};
  audio.onerror=()=>{if(AI_TTS_AUDIO===audio){AI_TTS_AUDIO=null;setMessage("Không phát được âm thanh Neural.")}};
  audio.ontimeupdate=()=>{
   if(AI_TTS_AUDIO!==audio)return;
   const progress=live()?.querySelector("[data-audio-progress]");
   if(progress&&Number.isFinite(audio.duration))progress.textContent=Math.floor(audio.currentTime)+" / "+Math.ceil(audio.duration)+" giây";
  };
  await audio.play();
  if(token!==AI_TTS_TOKEN){audio.pause();return true}
  setMessage("Đang phát · giọng Đài Loan Neural");return true;
 }catch(error){
  if(error?.name==="NotAllowedError"){setMessage("Trình duyệt chặn phát tự động. Hãy bấm Phát thêm lần nữa.");return true}
  if(token===AI_TTS_TOKEN&&AI_TTS_AUDIO){AI_TTS_AUDIO.pause();AI_TTS_AUDIO=null}
  AI_TTS_BLOCKED_UNTIL=Date.now()+5*60*1000;
  return false;
 }
}
window.addEventListener("pagehide",()=>{
 for(const value of AI_TTS_URLS.values())if(typeof value==="string")URL.revokeObjectURL(value);
 AI_TTS_URLS.clear();
});

/* Stop always invalidates queued callbacks. Returns whether synthesis was busy. */
function stopLessonAudio(){
 AI_TTS_TOKEN++;
 if(AI_TTS_AUDIO){try{AI_TTS_AUDIO.pause();AI_TTS_AUDIO.currentTime=0}catch(e){}AI_TTS_AUDIO=null}
 let busy=false;
 try{if('speechSynthesis'in window){const synth=window.speechSynthesis;busy=!!(synth.speaking||synth.pending);synth.cancel()}}catch(e){}
 clearTimeout(AI_SPEECH_TIMER);clearTimeout(AI_SPEECH_WATCH);
 AI_SPEECH_TIMER=null;AI_SPEECH_WATCH=null;AI_SPEECH_TOKEN++;
 AI_SPEECH_TEXT='';AI_SPEECH_PARTS=[];AI_SPEECH_INDEX=0;AI_SPEECH_PLAYER=null;
 AI_SPEECH_PAUSED=false;AI_SPEECH_UTT=null;return busy;
}
function pauseLessonAudio(){
 if(AI_TTS_AUDIO&&!AI_TTS_AUDIO.paused){AI_TTS_AUDIO.pause();AI_SPEECH_PAUSED=true;speechStatus("Đã tạm dừng.");return}
 if(!AI_SPEECH_PARTS.length||AI_SPEECH_PAUSED||AI_SPEECH_INDEX>=AI_SPEECH_PARTS.length)return;
 AI_SPEECH_PAUSED=true;AI_SPEECH_TOKEN++;
 clearTimeout(AI_SPEECH_TIMER);clearTimeout(AI_SPEECH_WATCH);
 try{window.speechSynthesis.cancel()}catch(e){}
 speechStatus('Đã tạm dừng. Bấm Phát để nghe tiếp từ câu '+(AI_SPEECH_INDEX+1)+'.');
}
function resumeLessonAudio(){
 if(AI_TTS_AUDIO&&AI_SPEECH_PAUSED){
  AI_TTS_AUDIO.play().then(()=>{AI_SPEECH_PAUSED=false;speechStatus("Đang phát · giọng Đài Loan Neural")}).catch(()=>speechStatus("Không thể tiếp tục phát. Bấm Phát lại."));
  return;
 }
 if(!AI_SPEECH_PAUSED)return;
 AI_SPEECH_PAUSED=false;const token=++AI_SPEECH_TOKEN;
 AI_SPEECH_TIMER=setTimeout(()=>speakSpeechPart(AI_SPEECH_INDEX,token),90);
}
function speakSpeechPart(index,token){
 if(token!==AI_SPEECH_TOKEN)return;
 if(index>=AI_SPEECH_PARTS.length){
  AI_SPEECH_INDEX=AI_SPEECH_PARTS.length;AI_SPEECH_PAUSED=false;speechStatus('Đã phát xong.');updateAudioUI();return;
 }
 AI_SPEECH_INDEX=index;updateAudioUI();
 const part=AI_SPEECH_PARTS[index],utterance=new SpeechSynthesisUtterance(part.text);
 AI_SPEECH_UTT=utterance;
 const second=part.voice===1,voice=(second&&AI_SPEECH_VOICE2)||AI_SPEECH_VOICE;
 utterance.voice=voice;utterance.lang=(voice?.lang||'zh-TW').replace(/_/g,'-');
 utterance.rate=Math.max(.6,Math.min(1.3,AI_SPEECH_RATE*(/[？?]$/.test(part.text) ? 0.94 : 1)));
 utterance.pitch=second&&!AI_SPEECH_VOICE2?1.18:1;
 let started=false;
 utterance.onstart=()=>{started=true;clearTimeout(AI_SPEECH_WATCH);if(token===AI_SPEECH_TOKEN)speechStatus('Đang đọc câu '+(index+1)+' / '+AI_SPEECH_PARTS.length+'…')};
 utterance.onend=()=>{
  if(token!==AI_SPEECH_TOKEN)return;
  const last=index===AI_SPEECH_PARTS.length-1,gap=last?0:part.turnEnd?650:/[。！？!?]$/.test(part.text)?300:180;
  AI_SPEECH_TIMER=setTimeout(()=>speakSpeechPart(index+1,token),gap);
 };
 utterance.onerror=event=>{
  if(token!==AI_SPEECH_TOKEN||event.error==='canceled'||event.error==='interrupted')return;
  clearTimeout(AI_SPEECH_WATCH);speechStatus('Không phát được câu này ('+(event.error||'lỗi trình duyệt')+'). Hãy thử lại.');
 };
 clearTimeout(AI_SPEECH_WATCH);
 AI_SPEECH_WATCH=setTimeout(()=>{if(!started&&token===AI_SPEECH_TOKEN)speechStatus('Giọng đọc không phản hồi. Hãy bấm Dừng rồi Phát lại, hoặc tải lại trang.')},4500);
 try{window.speechSynthesis.resume()}catch(e){}
 try{window.speechSynthesis.speak(utterance)}catch(e){speechStatus('Trình duyệt không thể phát giọng đọc lúc này.')}
}
async function startLessonAudio(from=0,text=AI_SPEECH_TEXT,player=null){
 const content=String(text||'').trim(),setMessage=message=>{const el=player?.querySelector('[data-audio-status]');if(el)el.textContent=message};
 if(!content){setMessage('Bài này chưa có lời thoại.');return}
 const busy=stopLessonAudio(),requestToken=AI_TTS_TOKEN;
 if(await tryNeural(content,player,requestToken))return;
 if(requestToken!==AI_TTS_TOKEN)return;
 if(!('speechSynthesis'in window)||typeof SpeechSynthesisUtterance==='undefined'){setMessage('Azure Neural TTS chưa sẵn sàng và trình duyệt không hỗ trợ Web Speech.');return}
 const speechBusy=busy,speechRequestToken=AI_SPEECH_TOKEN;
 setMessage('Đang tìm giọng đọc tiếng Trung…');
 const selected=await pickVoices();
 if(speechRequestToken!==AI_SPEECH_TOKEN)return;
 if(!selected.main){setMessage(selected.reason==='cantonese-only'?'Thiết bị chỉ có giọng Quảng Đông (zh-HK). Hãy cài giọng Mandarin / Chinese (Taiwan).':'Không tìm thấy giọng Mandarin. Hãy cài giọng Chinese / Mandarin trong cài đặt hệ thống.');return}
 const parts=buildSpeechParts(content);
 if(!parts.length){setMessage('Không tách được nội dung để phát.');return}
 AI_SPEECH_TEXT=content;AI_SPEECH_PARTS=parts;
 AI_SPEECH_INDEX=Math.max(0,Math.min(Math.floor(Number(from)||0),parts.length-1));
 AI_SPEECH_RATE=+(player?.querySelector('[data-audio-rate]')?.value||1)*.85;
 AI_SPEECH_PLAYER=player;AI_SPEECH_VOICE=selected.main;AI_SPEECH_VOICE2=selected.second||null;AI_SPEECH_PAUSED=false;
 const token=AI_SPEECH_TOKEN;updateAudioUI();
 const label=selected.reason==='zh-TW'?'zh-TW':selected.reason==='zh-CN'?'zh-CN (Mandarin đại lục)':selected.main.lang;
 speechStatus('Đang dùng '+label+' · '+(selected.main.name||'giọng hệ thống')+(parts.some(part=>part.voice===1)?' · 2 người nói':''));
 if(speechBusy)AI_SPEECH_TIMER=setTimeout(()=>speakSpeechPart(AI_SPEECH_INDEX,token),90);else speakSpeechPart(AI_SPEECH_INDEX,token);
}
function say(text){
 (async()=>{
  try{
   const busy=stopLessonAudio();
   const selected=await pickVoices();
   if(!selected.main){alert(selected.reason==='cantonese-only'?'Thiết bị chỉ có giọng Quảng Đông. Hãy cài giọng Mandarin / Chinese (Taiwan).':'Thiết bị chưa có giọng Mandarin. Hãy cài Chinese / Mandarin trong cài đặt giọng nói.');return}
   const raw=String(text||'');if(!raw)return;
   const clean=raw.length<14?raw.replace(/\(.*?\)/g,'').split('/')[0]:raw;
   const parts=buildSpeechParts(clean);if(!parts.length)return;
   AI_SPEECH_TEXT=clean;AI_SPEECH_PARTS=parts;AI_SPEECH_RATE=.8;
   AI_SPEECH_VOICE=selected.main;AI_SPEECH_VOICE2=null;
   const token=AI_SPEECH_TOKEN;
   if(busy)AI_SPEECH_TIMER=setTimeout(()=>speakSpeechPart(0,token),90);else speakSpeechPart(0,token);
  }catch(e){alert('Không thể phát giọng đọc trên thiết bị này. Hãy kiểm tra cài đặt giọng nói và thử lại.')}
 })();
}
async function downloadLessonAudio(player){
 const status=player?.querySelector('[data-audio-status]');
 try{
  if(status)status.textContent='Đang tạo file MP3…';
  const link=document.createElement('a');
  link.href=await getNeuralUrl(String(player?.dataset.audioText||'').trim());
  link.download='tocfl-nghe.mp3';document.body.appendChild(link);link.click();link.remove();
  if(status)status.textContent='Đã tải file MP3.';
 }catch(e){if(status)status.textContent='Không tạo được MP3. Kiểm tra cấu hình Azure TTS.'}
}
function audioPlayerHTML(text){
 const content=String(text||'').trim();
 if(!content)return '<p class=mut>Không có lời thoại để phát. Hãy tạo lại bài nghe.</p>';
 const count=buildSpeechParts(content).length;
 return '<div class="ai-audio-player" data-audio-player data-audio-text="'+E(content)+'"><div class=ai-audio-controls><button data-a=audio-play>▶ Phát lời thoại</button><button data-a=audio-pause>Ⅱ Tạm dừng</button><button data-a=audio-stop>■ Dừng</button><button data-a=audio-download>⬇ MP3</button><select data-audio-rate aria-label="Tốc độ"><option value=.85>Chậm</option><option value=1 selected>Bình thường</option><option value=1.15>Nhanh</option></select><span class=ai-audio-status data-audio-status role=status aria-live=polite>Sẵn sàng phát · '+count+' câu</span></div><div class=ai-audio-progress><span data-audio-progress>0 / '+count+' câu thoại</span><span>Đọc lần lượt từng câu</span></div></div>';
}
loadVoices();

/* Voice module: sentence-based Web Speech API playback for Mandarin practice. */
let AI_SPEECH_TEXT='',AI_SPEECH_OFFSET=0,AI_SPEECH_STARTED=0,AI_SPEECH_RATE=.8,AI_SPEECH_TIMER=null,AI_SPEECH_PAUSED=false;
let AI_SPEECH_PARTS=[],AI_SPEECH_INDEX=0,AI_SPEECH_PLAYER=null,AI_SPEECH_TOKEN=0;

async function getChineseVoice(){
 if(!('speechSynthesis' in window))return {voice:null,reason:'unsupported'};
 const synth=window.speechSynthesis;
 let voices=synth.getVoices();
 if(!voices.length)voices=await new Promise(resolve=>{
  let elapsed=0;
  const poll=()=>{const list=synth.getVoices();if(list.length||elapsed>=1800)return resolve(list);elapsed+=150;setTimeout(poll,150)};
  poll();
 });
 const chinese=voices.filter(v=>/^(zh|cmn)([_-]|$)/i.test(v.lang||''));
 if(!chinese.length)return {voice:null,reason:'missing-chinese'};
 const langRank=v=>{
  const lang=(v.lang||'').replace('_','-').toLowerCase();
  if(/^zh-tw/.test(lang)||/^cmn-tw/.test(lang))return 0;
  if(/^zh-hk/.test(lang)||/^cmn-hk/.test(lang))return 1;
  if(/^zh-cn/.test(lang)||/^cmn-cn/.test(lang))return 2;
  return 3;
 };
 const qualityRank=v=>/neural|natural|google|microsoft/i.test(v.name||'')?0:1;
 chinese.sort((a,b)=>langRank(a)-langRank(b)||qualityRank(a)-qualityRank(b));
 const voice=chinese[0],lang=(voice.lang||'').replace('_','-').toLowerCase();
 return {voice,exact:/^(zh|cmn)-tw/.test(lang),reason:langRank(voice)===0?'zh-TW':langRank(voice)===1?'zh-HK':langRank(voice)===2?'zh-CN':'fallback'};
}

function splitSpeechSentences(text){
 return String(text||'').replace(/\\s+/g,' ').trim()
  .split(/(?<=[。！？!?；;，,])/u).map(s=>s.trim()).filter(Boolean);
}
function speechStatus(message){
 const el=AI_SPEECH_PLAYER?.querySelector('[data-audio-status]');
 if(el)el.textContent=message;
}
function updateAudioUI(){
 const el=AI_SPEECH_PLAYER?.querySelector('[data-audio-progress]');
 if(el)el.textContent=AI_SPEECH_PARTS.length?Math.min(AI_SPEECH_INDEX+1,AI_SPEECH_PARTS.length)+' / '+AI_SPEECH_PARTS.length+' câu':'0 / 0 câu';
}
function stopLessonAudio(){
 try{if('speechSynthesis'in window)window.speechSynthesis.cancel()}catch(e){}
 clearTimeout(AI_SPEECH_TIMER);AI_SPEECH_TIMER=null;
 AI_SPEECH_TOKEN++;AI_SPEECH_TEXT='';AI_SPEECH_OFFSET=0;AI_SPEECH_STARTED=0;
 AI_SPEECH_PARTS=[];AI_SPEECH_INDEX=0;AI_SPEECH_PLAYER=null;AI_SPEECH_PAUSED=false;
}
function speakSpeechPart(index,token){
 if(token!==AI_SPEECH_TOKEN||index>=AI_SPEECH_PARTS.length){
  if(token===AI_SPEECH_TOKEN){AI_SPEECH_INDEX=AI_SPEECH_PARTS.length;AI_SPEECH_PAUSED=false;speechStatus('Đã phát xong.');updateAudioUI()}
  return;
 }
 AI_SPEECH_INDEX=index;updateAudioUI();
 const sentence=AI_SPEECH_PARTS[index],u=new SpeechSynthesisUtterance(sentence);
 u.voice=AI_SPEECH_VOICE;u.lang=AI_SPEECH_VOICE?.lang||'zh-TW';
 const base=AI_SPEECH_RATE;
 u.rate=Math.max(.65,Math.min(1.3,/[？?]$/.test(sentence)?base*.94:base));
 u.onstart=()=>{if(token===AI_SPEECH_TOKEN){AI_SPEECH_STARTED=Date.now();speechStatus('Đang đọc câu '+(index+1)+' / '+AI_SPEECH_PARTS.length+'…')}};
 u.onend=()=>{
  if(token!==AI_SPEECH_TOKEN)return;
  AI_SPEECH_OFFSET+=sentence.length;
  AI_SPEECH_TIMER=setTimeout(()=>speakSpeechPart(index+1,token),/[。！？!?]$/.test(sentence)?380:260);
 };
 u.onerror=e=>{
  if(token!==AI_SPEECH_TOKEN||e.error==='canceled'||e.error==='interrupted')return;
  speechStatus('Không phát được câu này ('+(e.error||'lỗi trình duyệt')+'). Hãy thử lại.');
 };
 window.speechSynthesis.speak(u);
}
let AI_SPEECH_VOICE=null;
function say(t){
 (async()=>{try{
  const result=await getChineseVoice();
  if(!result.voice){alert('Thiết bị chưa có giọng đọc tiếng Trung. Hãy cài thêm giọng Mandarin/Chinese trong cài đặt giọng nói rồi thử lại.');return}
  const text=String(t||'');if(!text)return;
  const clean=text.length<14?text.replace(/\\(.*?\\)/g,'').split('/')[0]:text;
  stopLessonAudio();AI_SPEECH_VOICE=result.voice;
  AI_SPEECH_TEXT=clean;AI_SPEECH_PARTS=splitSpeechSentences(clean);AI_SPEECH_RATE=.8;
  const token=AI_SPEECH_TOKEN;speakSpeechPart(0,token);
 }catch(e){alert('Không thể phát giọng đọc trên thiết bị này. Hãy kiểm tra cài đặt giọng nói và thử lại.')}})();
}
function audioPlayerHTML(text){
 const t=String(text||'').trim();
 if(!t)return '<p class=mut>Không có lời thoại để phát. Hãy tạo lại bài nghe.</p>';
 const count=splitSpeechSentences(t).length;
 return '<div class="ai-audio-player" data-audio-player data-audio-text="'+E(t)+'"><div class=ai-audio-controls><button data-a=audio-play>▶ Phát lời thoại</button><button data-a=audio-pause>Ⅱ Tạm dừng</button><button data-a=audio-stop>■ Dừng</button><select data-audio-rate aria-label="Tốc độ"><option value=.75>0.75x</option><option value=.8 selected>0.8x</option><option value=1>1.0x</option><option value=1.2>1.2x</option></select><span class=ai-audio-status data-audio-status role=status aria-live=polite>Sẵn sàng phát · '+count+' câu</span></div><div class=ai-audio-progress><span data-audio-progress>0 / '+count+' câu</span><span>Đọc lần lượt từng câu</span></div></div>';
}
async function startLessonAudio(from=0,text=AI_SPEECH_TEXT,player=null){
 const content=String(text||'').trim();
 if(!content){const status=player?.querySelector('[data-audio-status]');if(status)status.textContent='Bài này chưa có lời thoại.';return}
 if(!('speechSynthesis'in window)||typeof SpeechSynthesisUtterance==='undefined'){const status=player?.querySelector('[data-audio-status]');if(status)status.textContent='Trình duyệt không hỗ trợ phát giọng đọc.';return}
 const status=player?.querySelector('[data-audio-status]');
 if(status)status.textContent='Đang tìm giọng đọc tiếng Trung…';
 const selected=await getChineseVoice();
 if(!selected.voice){if(status)status.textContent='Không tìm thấy giọng đọc tiếng Trung. Hãy cài giọng Mandarin/Chinese trong cài đặt hệ thống.';return}
 stopLessonAudio();
 AI_SPEECH_TEXT=content;AI_SPEECH_PARTS=splitSpeechSentences(content);
 AI_SPEECH_INDEX=0;AI_SPEECH_OFFSET=0;AI_SPEECH_RATE=+(player?.querySelector('[data-audio-rate]')?.value||.8);
 AI_SPEECH_PLAYER=player;AI_SPEECH_VOICE=selected.voice;AI_SPEECH_PAUSED=false;
 const token=AI_SPEECH_TOKEN;updateAudioUI();
 const label=selected.reason==='zh-TW'?'zh-TW':selected.reason==='zh-HK'?'zh-HK':selected.reason==='zh-CN'?'zh-CN':selected.voice.lang;
 speechStatus('Đang dùng '+label+' · '+(selected.voice.name||'giọng hệ thống'));
 speakSpeechPart(0,token);
}

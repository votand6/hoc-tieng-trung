/* Voice module: Web Speech API helpers for Mandarin practice. */
async function getChineseVoice(){
 if(!('speechSynthesis' in window))return {voice:null,reason:'unsupported'};
 const synth=window.speechSynthesis;let voices=synth.getVoices();
 if(!voices.length)voices=await new Promise(resolve=>{let elapsed=0;const poll=()=>{const list=synth.getVoices();if(list.length||elapsed>=1200)return resolve(list);elapsed+=150;setTimeout(poll,150)};poll()});
 const chinese=voices.filter(v=>/^(zh|cmn)([_-]|$)/i.test(v.lang||''));
 const taiwan=chinese.find(v=>/^(zh|cmn)[-_]TW$/i.test(v.lang||'')||/^(zh|cmn)[-_]Hant.*TW/i.test(v.lang||''));
 const traditional=chinese.find(v=>/Hant/i.test(v.lang||''));
 return {voice:taiwan||traditional||chinese[0]||null,exact:!!taiwan,reason:chinese.length?'missing-tw':'missing-chinese'};
}
function say(t){
 (async()=>{try{
  const result=await getChineseVoice();
  if(!result.voice){alert('Thiết bị chưa có giọng đọc tiếng Trung. Hãy cài thêm giọng Mandarin/Chinese trong cài đặt Giọng nói hoặc Văn bản thành giọng nói của thiết bị rồi thử lại.');return}
  const text=String(t||'');if(!text)return;
  const clean=text.length<14?text.replace(/\\(.*?\\)/g,'').split('/')[0]:text;
  window.speechSynthesis.cancel();const u=new SpeechSynthesisUtterance(clean);u.voice=result.voice;u.lang=result.voice.lang||'zh-TW';u.rate=.8;
  if(!result.exact)alert('Thiết bị không có giọng zh-TW. Đang dùng giọng tiếng Trung thay thế: '+result.voice.name+' ('+result.voice.lang+').');
  window.speechSynthesis.speak(u);
 }catch(e){alert('Không thể phát giọng đọc trên thiết bị này. Hãy kiểm tra cài đặt giọng nói và thử lại.')}})();
}
function stopLessonAudio(){
 try{if('speechSynthesis'in window)window.speechSynthesis.cancel()}catch(e){}
 clearInterval(AI_SPEECH_TIMER);AI_SPEECH_TIMER=null;AI_SPEECH_TEXT='';AI_SPEECH_OFFSET=0;AI_SPEECH_PAUSED=false;
}
function speechDuration(){return Math.max(1,Math.ceil(AI_SPEECH_TEXT.length/(7*AI_SPEECH_RATE)))}
function speechPosition(){return Math.min(speechDuration(),AI_SPEECH_OFFSET/(7*AI_SPEECH_RATE)+(AI_SPEECH_STARTED?((Date.now()-AI_SPEECH_STARTED)/1000):0))}
function audioPlayerHTML(text){
 const t=String(text||'').trim();AI_SPEECH_TEXT=t;if(!t)return '<p class=mut>Không có lời thoại để phát. Hãy tạo lại bài nghe.</p>';
 const sec=Math.max(1,Math.ceil(t.length/7));
 return '<div class="ai-audio-player" data-audio-player data-audio-text="'+E(t)+'"><div class=ai-audio-controls><button data-a=audio-play>▶ Phát lời thoại</button><button data-a=audio-pause>Ⅱ Tạm dừng</button><button data-a=audio-stop>■ Dừng</button><select data-audio-rate aria-label="Tốc độ"><option value=.8>0.8x</option><option value=1 selected>1.0x</option><option value=1.2>1.2x</option></select><span class=ai-audio-status data-audio-status role=status aria-live=polite>Sẽ kiểm tra giọng đọc khi phát</span></div><input data-audio-seek type=range min=0 max='+sec+' value=0 step=1 aria-label="Tua lời thoại"><div class=ai-audio-time><span data-audio-current>00:00</span><span data-audio-duration>'+formatAITime(sec*1000)+'</span></div></div>';
}
async function startLessonAudio(from=0,text=AI_SPEECH_TEXT,player=null){
 const content=String(text||'').trim();
 if(!content){const status=player?.querySelector('[data-audio-status]')||document.querySelector('[data-audio-status]');if(status)status.textContent='Bài này chưa có lời thoại.';return}
 if(!('speechSynthesis'in window)||typeof SpeechSynthesisUtterance==='undefined'){const status=player?.querySelector('[data-audio-status]')||document.querySelector('[data-audio-status]');if(status)status.textContent='Trình duyệt không hỗ trợ phát giọng đọc.';return}
 const voiceStatus=player?.querySelector('[data-audio-status]')||document.querySelector('[data-audio-status]');
 if(voiceStatus)voiceStatus.textContent='Đang kiểm tra giọng đọc tiếng Trung…';
 const selected=await getChineseVoice();
 if(!selected.voice){if(voiceStatus)voiceStatus.textContent='Không tìm thấy giọng đọc tiếng Trung trên thiết bị. Hãy cài giọng Mandarin/Chinese trong cài đặt hệ thống rồi tải lại trang.';return}
 AI_SPEECH_TEXT=content;window.speechSynthesis.cancel();clearInterval(AI_SPEECH_TIMER);
 AI_SPEECH_OFFSET=Math.max(0,Math.min(AI_SPEECH_TEXT.length-1,from));AI_SPEECH_RATE=+(document.querySelector('[data-audio-rate]')?.value||1);
 const u=new SpeechSynthesisUtterance(AI_SPEECH_TEXT.slice(AI_SPEECH_OFFSET));u.voice=selected.voice;u.lang=selected.voice.lang||'zh-TW';u.rate=AI_SPEECH_RATE;
 u.onboundary=e=>{if(e.charIndex!=null){AI_SPEECH_OFFSET=from+e.charIndex;AI_SPEECH_STARTED=Date.now()}};
 u.onend=()=>{clearInterval(AI_SPEECH_TIMER);AI_SPEECH_TIMER=null;AI_SPEECH_STARTED=0;AI_SPEECH_OFFSET=AI_SPEECH_TEXT.length;const status=player?.querySelector('[data-audio-status]')||document.querySelector('[data-audio-status]');if(status)status.textContent='Đã phát xong.';updateAudioUI()};
 u.onerror=e=>{clearInterval(AI_SPEECH_TIMER);AI_SPEECH_TIMER=null;const status=player?.querySelector('[data-audio-status]')||document.querySelector('[data-audio-status]');if(status)status.textContent='Không phát được giọng đọc ('+(e.error||'lỗi trình duyệt')+'). Hãy thử trình duyệt khác hoặc kiểm tra giọng tiếng Trung.'};
 const status=player?.querySelector('[data-audio-status]')||document.querySelector('[data-audio-status]');if(status)status.textContent=selected.exact?'Đang phát bằng giọng zh-TW…':'Không có giọng zh-TW; đang dùng '+selected.voice.name+' ('+selected.voice.lang+').';
 AI_SPEECH_STARTED=Date.now();AI_SPEECH_PAUSED=false;window.speechSynthesis.speak(u);
 clearInterval(AI_SPEECH_TIMER);AI_SPEECH_TIMER=setInterval(updateAudioUI,250);
}
function updateAudioUI(){
 const slider=document.querySelector('[data-audio-seek]');if(!slider)return;
 const dur=speechDuration(),pos=AI_SPEECH_PAUSED?AI_SPEECH_OFFSET/(7*AI_SPEECH_RATE):speechPosition();
 slider.max=dur;slider.value=Math.min(dur,pos);
 const c=document.querySelector('[data-audio-current]');if(c)c.textContent=formatAITime(pos*1000);
 const d=document.querySelector('[data-audio-duration]');if(d)d.textContent=formatAITime(dur*1000);
}

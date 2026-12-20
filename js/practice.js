function finishPractice(){
 C.done=1;H.unshift({d:new Date().toLocaleDateString('vi-VN'),m:C.kind,s:C.s,n:C.it.length});H=H.slice(0,50);sv();clearInterval(practiceClock);practiceClock=null;rd();
}
function nextPracticeQuestion(){
 if(!C||!C.session)return;
 C.i++;
 if(C.i>=C.it.length){finishPractice();return}
 C.answer=null;C.correct=null;C.deadline=C.limit?Date.now()+C.limit*1000:0;qnPractice();rd();syncPracticeClock();
 if(C.kind==='listenpick')say(C.it[C.i].w);
}
function qnPractice(){
 const w=C.it[C.i],mode=C.kind,key=mode==='py'?'p':mode==='vi2zh'?'w':'m';
 const related=W.filter(x=>x!==w&&x[key]&&x[key]!==w[key]&&w.tp&&x.tp===w.tp),other=W.filter(x=>x!==w&&x[key]&&x[key]!==w[key]&&!related.includes(x));
 C.o=sh([w,...sh(related).concat(sh(other)).slice(0,3)]);
 C.answer=null;C.correct=null;C.typed='';C.hint=0;
}
function startPractice(kind,review=false){
 let it=review?W.filter(w=>w.srs&&srsTime(w.srs.due)<=Date.now()).sort((a,b)=>srsTime(a.srs.due)-srsTime(b.srs.due)):pool();
 if(review&&!it.length)it=W.filter(w=>!w.k||!w.srs).slice(0,20);
 if(kind==='py')it=it.filter(w=>w.p&&w.m);
 if(kind==='listenpick'||kind==='py')it=it.filter(w=>w.w&&w.m);
 it=sh(it).slice(0,Math.max(1,cfg.n||20));
 if(!it.length){C={kind,session:1,empty:1};tab='card';rd();return}
 const limit=Number(cfg.time??30);
 C={kind,session:1,it,i:0,s:0,bad:0,wrong:[],answer:null,correct:null,limit,deadline:limit?Date.now()+limit*1000:0,review,seed:it.map(w=>w.w)};
 if(kind!=='flash')qnPractice();
 tab='card';rd();syncPracticeClock();
 if(kind==='listenpick')say(C.it[0].w);
}
let practiceClock=null;
function syncPracticeClock(){
 clearInterval(practiceClock);practiceClock=null;
 practiceClock=setInterval(()=>{
  if(!C||!C.session||C.done||C.kind==='flash'||!C.limit||C.answer!=null)return;
  const left=Math.max(0,Math.ceil((C.deadline-Date.now())/1000));
  const label=$('#timer-label'),fill=$('#timer-fill');
  if(label)label.textContent=left+'s';
  if(fill)fill.style.width=Math.max(0,left/C.limit*100)+'%';
  if(left===0){
   C.answer=-1;C.correct=false;C.bad=(C.bad||0)+1;(C.wrong||(C.wrong=[])).push(C.it[C.i]);scheduleWord(C.it[C.i],false);
   const panel=$('#v');if(panel){panel.innerHTML=V.card();applyProgressWidths();} 
  }
 },250);
}
document.addEventListener('click',e=>{
 const t=e.target.closest('[data-t],[data-a],[data-say]');if(!t)return;
 if(t.dataset.say){say(t.dataset.say);return}
 if(t.dataset.t){stopLessonAudio();if(C?.session&&t.dataset.t!=='card'){clearInterval(practiceClock);C=null}tab=t.dataset.t;return rd()}
 const a=t.dataset.a,i=+t.dataset.i;
 if(a==='practice-mode'){startPractice(t.dataset.mode);return}
 if(a==='practice-start'){startPractice(C?.kind||'quiz');return}
 if(a==='srs-start'){startPractice('quiz',true);return}
 if(a==='practice-exit'){clearInterval(practiceClock);C=null;tab='card';return rd()}
 if(a==='practice-retry'){startPractice(C.kind,C.review);return}
 if(a==='review-wrong'){const it=[...new Map((C.wrong||[]).map(w=>[w.w,w])).values()];if(!it.length)return;C={kind:'quiz',session:1,it,i:0,s:0,bad:0,wrong:[],answer:null,correct:null,limit:0,deadline:0,review:true};qnPractice();rd();return}
 if(a==='flip'){C.f=C.f?0:1;rd();say(C.it[C.i].w);return}
 if(a==='play'){if(C?.it?.[C.i])say(C.it[C.i].w);return}
 if(a==='playq'){if(C?.it?.[C.i])say(C.it[C.i].w);return}
 if(a==='prev'){if(C&&C.i>0){C.i--;C.f=0;rd()}return}
 if(a==='next'){if(C&&C.i<C.it.length-1){C.i++;C.f=0;rd()}return}
 if(a==='mark0'||a==='mark1'){
  if(C?.it?.[C.i]&&C.f){scheduleWord(C.it[C.i],a==='mark1');if(a==='mark1'){C.s=(C.s||0)+1;C.it[C.i].k=1;sv()}if(C.i<C.it.length-1){C.i++;C.f=0;rd()}else finishPractice()}return
 }
 if(a==='answer'){
  if(!C||C.answer!=null)return;
  C.answer=i;const w=C.it[C.i];C.correct=C.o[i]===w;say(w.w);
  if(C.correct){C.s++;scheduleWord(w,true);rd();setTimeout(()=>{if(C?.session&&C.answer!=null)nextPracticeQuestion()},900)}
  else{C.bad=(C.bad||0)+1;(C.wrong||(C.wrong=[])).push(w);scheduleWord(w,false);rd()}
  return
 }
 if(a==='next-question'){nextPracticeQuestion();return}
 if(a==='py-hint'){if(C?.kind==='py'&&C.answer==null){C.hint=Math.min(2,(C.hint||0)+1);rd();$('#han-input')?.focus()}return}
 if(a==='py-submit'){if(C?.kind==='py'&&C.answer==null){const w=C.it[C.i],v=String(C.typed||$('#han-input')?.value||'').normalize('NFC').replace(/[\s，。！？、,.!?]/g,'');if(!v){$('#han-input')?.focus();return}C.answer=0;C.correct=v===w.w.normalize('NFC');say(w.w);if(C.correct){C.s++;scheduleWord(w,true);rd();setTimeout(()=>{if(C?.session&&C.answer!=null)nextPracticeQuestion()},700)}else{C.bad=(C.bad||0)+1;(C.wrong||(C.wrong=[])).push(w);scheduleWord(w,false);rd()}}return}
 if(a==='add'){imp($('#ta').value);rd()}else if(a==='demo')loadCSV(1);else if(a==='tk'){W[i].k=W[i].k?0:1;recordStudyDay();sv();rd()}
 else if(a==='ai')ai();else if(a==='health')checkWorker();
  else if(a==='ai-kind'){AI_KIND=t.dataset.kind;R=null;rd()}
  else if(a==='ai-save')saveAILesson();
  else if(a==='ai-open'){const x=AI_SAVED.find(v=>v.id===t.dataset.id);if(x){R={...JSON.parse(JSON.stringify(x)),answers:{}};AI_KIND=x.kind;rd()}}
  else if(a==='ai-delete'){AI_SAVED=AI_SAVED.filter(x=>x.id!==t.dataset.id);persistAISaved();rd()}
  else if(a==='ai-back'){R=null;rd()}
  else if(a==='ai-answer'){const sec=t.dataset.section||'main',qi=+t.dataset.i;R.answers=R.answers||{};R.answers[sec]=R.answers[sec]||{};if(R.answers[sec][qi]===undefined){R.answers[sec][qi]=+t.dataset.j;rd()}}
 else if(a==='rq'){if(R.answers&&R.answers[i]==null){R.answers[i]=+t.dataset.j;rd()}}
});

document.addEventListener('change',e=>{
 const t=e.target;
 if(t.id==='practice-time'){cfg.time=+t.value;sv();return}
 if(t.id==='st'||t.id==='sl'){cfg[t.id==='st'?'tp':'lv']=t.value;sv();Q=null;C=null;return rd()}
 if(t.id==='cmode'&&C){C.mode=t.value;C.f=0;C.checked=false;rd();if(C.auto)say(C.it[C.i].w);return}
 if(t.id==='cauto'&&C){C.auto=t.checked;if(C.auto)say(C.it[C.i].w);return}
 if(t.id==='sf'||t.id==='sn'||t.id==='sm'){cfg[t.id==='sf'?'f':t.id==='sn'?'n':'m']=t.id==='sn'?+t.value:t.value;sv();Q=null;C=null;rd()}
 if(t.id==='fl'&&t.files[0]){const r=new FileReader();r.onload=()=>{imp(String(r.result));rd()};r.readAsText(t.files[0])}
});

document.addEventListener('keydown',e=>{
 if(!C?.session||C.done||C.empty||e.ctrlKey||e.metaKey||e.altKey||e.repeat)return;
 const target=e.target;
 const editing=target?.matches?.('input,textarea,select,[contenteditable="true"]');
 // Enter vẫn gửi câu trả lời khi đang gõ chữ Hán; các phím khác không làm gián đoạn nhập liệu.
 if(editing){
  if(target.id==='han-input'&&e.key==='Enter'&&C.kind==='py'&&C.answer==null){
   e.preventDefault();document.querySelector('[data-a=py-submit]')?.click();
  }
  return;
 }
 const key=e.key.toLowerCase();
 if(e.key==='Escape'){
  e.preventDefault();
  if(confirm('Thoát phiên luyện tập? Tiến độ các từ đã trả lời vẫn được lưu.')){
   clearInterval(practiceClock);C=null;tab='card';rd();
  }
  return;
 }
 if(C.kind==='flash'){
  if(e.code==='Space'||e.key==='Enter'){
   e.preventDefault();C.f=C.f?0:1;rd();
   if(C.f)say(C.it[C.i].w);
   return;
  }
  if(e.key==='ArrowRight'){
   e.preventDefault();
   if(C.i<C.it.length-1){C.i++;C.f=0;rd();say(C.it[C.i].w)}
   else finishPractice();
   return;
  }
  if(e.key==='ArrowLeft'){
   e.preventDefault();
   if(C.i>0){C.i--;C.f=0;rd();say(C.it[C.i].w)}
   return;
  }
  if(C.f&&(key==='1'||key==='2')){
   e.preventDefault();
   const b=document.querySelector('[data-a="'+(key==='1'?'mark0':'mark1')+'"]');
   b?.click();return;
  }
 }else{
  if(key==='s'){
   e.preventDefault();say(C.it[C.i].w);return;
  }
  if(C.kind==='py'&&key==='h'&&C.answer==null){
   e.preventDefault();C.hint=Math.min(2,(C.hint||0)+1);rd();return;
  }
  if(e.key==='Enter'){
   e.preventDefault();
   if(C.kind==='py'&&C.answer==null)document.querySelector('[data-a=py-submit]')?.click();
   else if(C.answer!=null&&!C.correct)document.querySelector('[data-a=next-question]')?.click();
   return;
  }
  if(C.answer==null&&/^[1-4]$/.test(e.key)){
   e.preventDefault();
   document.querySelectorAll('[data-a=answer]')[Number(e.key)-1]?.click();
  }
 }
});
document.addEventListener('keydown',e=>{
 const s=AI_QSESSION;
 if(!AI_FOCUS||AI_TASK_TAB!=='session'||!s||s.done||e.ctrlKey||e.metaKey||e.altKey||e.repeat)return;
 const target=e.target;if(target?.matches?.('input,textarea,select,[contenteditable="true"]'))return;
 const k=e.key.toLowerCase();
 if(/^[1-4]$/.test(e.key)||/^[a-d]$/.test(k)){e.preventDefault();const j=/^[1-4]$/.test(e.key)?Number(e.key)-1:k.charCodeAt(0)-97;const q=s.questions[s.index];if(q&&q.selected==null&&j<q.options.length)document.querySelector('[data-a=task-answer][data-j="'+j+'"]')?.click();return}
 if(e.key==='ArrowLeft'){e.preventDefault();document.querySelector('[data-a=task-prev]')?.click();return}
 if(e.key==='ArrowRight'||e.key==='Enter'){e.preventDefault();document.querySelector('[data-a=task-next], [data-a=task-submit]')?.click();return}
 if(e.key.toLowerCase()==='f'){e.preventDefault();document.querySelector('[data-a=task-flag]')?.click()}
});
document.addEventListener('input',e=>{if(e.target.id==='han-input'&&C?.kind==='py'){C.typed=e.target.value;return}if(e.target.id=='q'){S=e.target.value.toLowerCase();$('#tb').innerHTML=rows();return}if(e.target.id==='library-keyword'){AI_LIB.kw=e.target.value;const pos=e.target.selectionStart;rd();const input=document.getElementById('library-keyword');if(input){input.focus();input.setSelectionRange(pos,pos)}}});
document.addEventListener('change',e=>{if(e.target.id==='ai-scope')localStorage.setItem('cn_ai_scope',e.target.value)});



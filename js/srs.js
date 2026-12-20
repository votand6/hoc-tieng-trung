/* SRS timestamps are stored as ISO-8601 UTC strings. Legacy numeric timestamps remain readable. */
function srsTime(value){
 if(value==null||value==='')return 0;
 const n=typeof value==='number'?value:Date.parse(value);
 return Number.isFinite(n)?n:0;
}
function countDueWords(now=Date.now()){
 return W.filter(w=>w.srs&&srsTime(w.srs.due)<=now).length;
}
function recordStudyDay(){
 const key='cn_study_days',today=new Date().toISOString().slice(0,10);
 let days=[];try{days=JSON.parse(localStorage.getItem(key)||'[]')}catch(e){}
 if(!Array.isArray(days))days=[];
 if(!days.includes(today))days.push(today);
 days=[...new Set(days)].sort().slice(-400);
 try{localStorage.setItem(key,JSON.stringify(days))}catch(e){}
}
function getStudyStreak(){
 const key='cn_study_days';let days=[];
 try{days=JSON.parse(localStorage.getItem(key)||'[]')}catch(e){}
 if(!Array.isArray(days)||!days.length)return 0;
 const set=new Set(days),today=new Date().toISOString().slice(0,10);
 const yesterday=new Date(Date.now()-86400000).toISOString().slice(0,10);
 let cursor=set.has(today)?today:set.has(yesterday)?yesterday:null;
 if(!cursor)return 0;
 let streak=0;
 while(set.has(cursor)){
  streak++;
  const d=new Date(cursor+'T00:00:00.000Z');
  d.setUTCDate(d.getUTCDate()-1);
  cursor=d.toISOString().slice(0,10);
 }
 return streak;
}
function scheduleWord(w,correct){
 const now=Date.now(),old=w.srs||{step:0};
 const step=correct?Math.min(6,(old.step||0)+1):0;
 const delays=correct?[0,1,3,7,14,30,60]:[1/144,1/24,1];
 w.srs={step,last:new Date(now).toISOString(),due:new Date(now+delays[step]*86400000).toISOString(),correct:!!correct,seen:(old.seen||0)+1};
 w.k=step>=2?1:0;
 recordStudyDay();
 sv();
}

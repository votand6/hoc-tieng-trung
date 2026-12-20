function scheduleWord(w,correct){
 const now=Date.now(),old=w.srs||{step:0};
 const step=correct?Math.min(6,(old.step||0)+1):0;
 const delays=correct?[0,1,3,7,14,30,60]:[1/144,1/24,1];
 w.srs={step,last:now,due:now+delays[step]*86400000,correct:!!correct,seen:(old.seen||0)+1};
 w.k=step>=2?1:0;sv();
}

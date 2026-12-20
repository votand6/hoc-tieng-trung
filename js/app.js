function applyTheme(choice){
 const root=document.documentElement;
 if(choice==='light'||choice==='dark'){root.dataset.theme=choice;localStorage.setItem('cn_theme',choice)}
 else{delete root.dataset.theme;localStorage.removeItem('cn_theme')}
 const btn=document.querySelector('[data-theme-toggle]');
 if(btn){const dark=(choice==='dark')||(choice==='system'&&window.matchMedia('(prefers-color-scheme: dark)').matches);btn.textContent=dark?'☀ Sáng':'☾ Tối';btn.setAttribute('aria-label',dark?'Chuyển sang giao diện sáng':'Chuyển sang giao diện tối');btn.dataset.themeNext=dark?'light':'dark'}
}
function ensureThemeButton(){
 let footer=document.querySelector('.nav-footer');
 if(!footer){$('#nav').insertAdjacentHTML('beforeend','<div class="nav-footer"><div class="nav-coins">★ TOCFL A1</div><button class="nav-theme" type="button" data-theme-toggle>☾ Tối</button></div>')}
 applyTheme(localStorage.getItem('cn_theme')||'system');
}
document.addEventListener('click',e=>{const b=e.target.closest('[data-theme-toggle]');if(b)applyTheme(b.dataset.themeNext||'dark')});
function applyProgressWidths(){document.querySelectorAll('#v [data-progress]').forEach(el=>{const raw=String(el.dataset.progress??'0').trim();const value=Number.parseFloat(raw);el.style.width=(Number.isFinite(value)?Math.max(0,Math.min(100,value)):0)+'%'})}
function rd(){document.body.classList.toggle('practice-view',tab==='card');document.body.classList.toggle('practice-session',tab==='card'&&!!C?.session);document.body.classList.toggle('ai-focus-mode',AI_FOCUS&&tab==='tasks'&&AI_TASK_TAB==='session'&&!AI_QSESSION?.done);$('#nav').innerHTML=Object.entries(TABS).map(([k,v])=>`<button class="${k==tab?'on':''}" data-t=${k} aria-current=${k==tab}><span class=ic>${IC[k]}</span>${v}</button>`).join('');ensureThemeButton();$('#v').innerHTML=V[tab]();if($('#ai-scope'))$('#ai-scope').value=localStorage.getItem('cn_ai_scope')||'A1';if(!document.querySelector('#ai-exit-modal'))document.body.insertAdjacentHTML('beforeend','<div id=ai-exit-modal class=ai-modal hidden><div class=ai-modal-card><h3>Thoát bài tập?</h3><p>Bài làm chưa hoàn tất. Bạn muốn tiếp tục hay thoát?</p><div><button data-a=exit-cancel>Tiếp tục làm</button><button class=pri data-a=exit-confirm>Xác nhận thoát</button></div></div></div>');applyProgressWidths();$('#cnt').textContent=W.filter(w=>w.k).length+'/'+W.length+' thuộc';const a=$('#sf');if(a){a.value=cfg.f;$('#sn').value=cfg.n;if($('#sm'))$('#sm').value=cfg.m}}
function qn(){const w=Q.it[Q.i],m=Q.mode||'zh2vi',k=m==='vi2zh'||m==='fill'?'w':m==='py'?'p':'m';Q.o=sh([w,...sh(W.filter(x=>x!==w&&x[k]&&x[k]!==w[k])).slice(0,3)]);Q.a=null}

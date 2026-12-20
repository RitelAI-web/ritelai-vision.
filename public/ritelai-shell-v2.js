/* RitelAI mobile drawer interaction hardening */
(()=>{
 const $=s=>document.querySelector(s);
 const menu=()=>$('#mainNavMenu'),backdrop=()=>$('#rvNavBackdrop'),toggle=()=>$('#navMenuToggle');
 function setOpen(open){
  const m=menu(),b=backdrop(),t=toggle(); if(!m)return;
  // Legacy header markup calls toggleMainNav() without an argument.
  // Preserve that public contract instead of treating undefined as "close".
  const next=typeof open==='boolean'?open:m.classList.contains('hidden');
  m.classList.toggle('hidden',!next);
  m.setAttribute('aria-hidden',String(!next));
  m.toggleAttribute('inert',!next);
  if(b){b.classList.toggle('hidden',!next);b.setAttribute('aria-hidden',String(!next));b.style.pointerEvents=next?'auto':'none';}
  if(t){t.setAttribute('aria-expanded',String(next));t.setAttribute('aria-label',next?'Tutup menu navigasi':'Buka menu navigasi');}
  document.body.classList.toggle('rv-drawer-open',next);
  if(next){const close=m.querySelector('.rv-drawer-close');if(close)close.focus({preventScroll:true});}
  else if(t)t.focus({preventScroll:true});
 }
 window.toggleMainNav=setOpen;
 function boot(){
  let splash=document.getElementById('ritelai-startup-splash');
  if(!splash){
   splash=document.createElement('div');splash.id='ritelai-startup-splash';splash.setAttribute('role','status');splash.setAttribute('aria-label','RitelAI sedang dibuka');
   splash.innerHTML='<div style="text-align:center"><div class="rv-splash-mark">R</div><div class="rv-splash-word">RitelAI Chart Vision</div><div class="rv-splash-sub">MARKET INTELLIGENCE</div><div class="rv-splash-track"></div></div>';
   document.body.appendChild(splash);
  }
  // Splash is decorative only: never intercept taps, and always remove it even if pre-existing.
  splash.style.pointerEvents='none';
  window.setTimeout(()=>{if(!splash.isConnected)return;splash.classList.add('is-leaving');window.setTimeout(()=>splash.remove(),480);},1500);
  window.setTimeout(()=>{if(splash.isConnected)splash.remove();},2300);
  document.body.classList.add('rtl-booting');
  window.setTimeout(()=>document.body.classList.remove('rtl-booting'),900);
  const m=menu();if(!m)return;
  // Start from a guaranteed closed state; stale cached drawer/backdrop state must not cover the page.
  const b=backdrop();if(b){b.classList.add('hidden');b.setAttribute('aria-hidden','true');b.style.pointerEvents='none';}
  m.classList.add('hidden');m.setAttribute('aria-hidden','true');m.setAttribute('inert','');
  m.setAttribute('aria-hidden',String(m.classList.contains('hidden')));
  if(m.classList.contains('hidden'))m.setAttribute('inert','');
  document.addEventListener('click',e=>{
   const close=e.target.closest('#rvNavBackdrop,.rv-drawer-close');
   if(close){e.preventDefault();e.stopImmediatePropagation();setOpen(false);return;}
   const opener=e.target.closest('#navMenuToggle');
   if(opener){e.preventDefault();e.stopImmediatePropagation();setOpen(menu().classList.contains('hidden'));return;}
  },true);
  document.addEventListener('click',e=>{
   const account=e.target.closest('#mainNavMenu .rv-drawer-account>button');
   const item=e.target.closest('#mainNavMenu .navbtn');
   if(account||item){
    // Let the target's own onclick complete before making the drawer inert.
    Promise.resolve().then(()=>setOpen(false));
   }
  });
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&m&&!m.classList.contains('hidden')){e.preventDefault();setOpen(false);}});
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();
})();
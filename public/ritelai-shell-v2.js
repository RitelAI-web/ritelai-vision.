/* RitelAI navigation + startup: one authoritative interaction path. */
(()=>{
 const byId=id=>document.getElementById(id);
 const menu=()=>byId('mainNavMenu'), backdrop=()=>byId('rvNavBackdrop'), trigger=()=>byId('navMenuToggle');
 function setOpen(next){
  const m=menu(), b=backdrop(), t=trigger();
  if(!m)return false;
  const mobile=window.matchMedia('(max-width: 767px)').matches;
  next=mobile?(typeof next==='boolean'?next:m.classList.contains('hidden')):true;
  m.classList.toggle('hidden',!next);
  m.setAttribute('aria-hidden',String(!next));
  m.toggleAttribute('inert',!next);
  m.style.pointerEvents=next?'auto':'none';
  m.style.visibility=next?'visible':'hidden';
  if(window.matchMedia('(max-width: 767px)').matches){
   m.style.position=next?'fixed':'';
   m.style.zIndex=next?'2147483001':'';
   m.style.inset=next?'0 auto 0 0':'';
  }
  if(b){
   const backdropOpen=mobile&&next;
   b.classList.toggle('hidden',!backdropOpen);
   b.setAttribute('aria-hidden',String(!backdropOpen));
   b.style.pointerEvents=backdropOpen?'auto':'none';
   b.style.visibility=backdropOpen?'visible':'hidden';
   b.style.zIndex=backdropOpen?'2147483000':'';
  }
  if(t){t.setAttribute('aria-expanded',String(next));t.setAttribute('aria-label',next?'Tutup menu navigasi':'Buka menu navigasi');}
  document.body.classList.remove('rv-drawer-open');
  return true;
 }
 window.toggleMainNav=setOpen;
 function boot(){
  const splash=byId('ritelai-startup-splash');
  if(splash){
   splash.style.pointerEvents='none';
   const remove=()=>{if(splash.isConnected)splash.remove();};
   window.setTimeout(remove,900);
   window.addEventListener('pageshow',remove,{once:true});
  }
  const m=menu(),b=backdrop(),t=trigger();
  if(!m)return;
  // Mobile starts closed; desktop navigation remains visible because its drawer toggle is intentionally hidden.
  const mobile=window.matchMedia('(max-width: 767px)').matches;
  m.classList.toggle('hidden',mobile);m.setAttribute('aria-hidden',String(mobile));m.toggleAttribute('inert',mobile);
  m.style.pointerEvents=mobile?'none':'auto';m.style.visibility=mobile?'hidden':'visible';
  if(b){b.classList.add('hidden');b.setAttribute('aria-hidden','true');b.style.pointerEvents='none';b.style.visibility='hidden';}
  if(t){t.setAttribute('aria-expanded','false');t.setAttribute('aria-label','Buka menu navigasi');}
  const close=m.querySelector('.rv-drawer-close');
  close?.addEventListener('click',()=>setOpen(false));
  b?.addEventListener('click',()=>setOpen(false));
  // Inline tab actions run first; this delegated close guarantees every drawer item closes it.
  m.addEventListener('click',event=>{if(window.matchMedia('(max-width: 767px)').matches&&event.target.closest('.navbtn'))setOpen(false);});
  document.addEventListener('keydown',event=>{
   if(event.key==='Escape'&&!m.classList.contains('hidden')){
    event.preventDefault();setOpen(false);t?.focus({preventScroll:true});
   }
  });
 }
 function restoreClosedTouchState(){
  const m=menu(),b=backdrop(),t=trigger();
  if(m&&!m.classList.contains('hidden'))return;
  if(m){
   m.classList.add('hidden');
   m.setAttribute('aria-hidden','true');
   m.toggleAttribute('inert',true);
   m.style.pointerEvents='none';
   m.style.visibility='hidden';
   m.style.removeProperty('z-index');
   m.style.removeProperty('inset');
   m.style.removeProperty('position');
  }
  if(b){
   b.classList.add('hidden');
   b.setAttribute('aria-hidden','true');
   b.style.pointerEvents='none';
   b.style.visibility='hidden';
   b.style.removeProperty('display');
   b.style.removeProperty('z-index');
  }
  if(t)t.setAttribute('aria-expanded','false');
  document.body.classList.remove('rv-drawer-open');
 }
 function startTouchWatchdog(){
  restoreClosedTouchState();
  window.addEventListener('pageshow',restoreClosedTouchState);
  window.addEventListener('orientationchange',restoreClosedTouchState);
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>{boot();startTouchWatchdog();},{once:true});
 else{boot();startTouchWatchdog();}

 // v19 recovery: clear stale mobile drawer/scroll-lock state after cached restores.
 function releaseStalePageLock(){
  const m=menu(),b=backdrop();
  if(m&&m.classList.contains('hidden')){
   m.setAttribute('aria-hidden','true');
   m.toggleAttribute('inert',true);
   m.style.pointerEvents='none';
   m.style.visibility='hidden';
   m.style.removeProperty('position');
   m.style.removeProperty('inset');
   m.style.removeProperty('z-index');
  }
  if(b&&(!m||m.classList.contains('hidden'))){
   b.classList.add('hidden');
   b.setAttribute('aria-hidden','true');
   b.style.pointerEvents='none';
   b.style.visibility='hidden';
   b.style.removeProperty('display');
   b.style.removeProperty('z-index');
  }
  document.body.classList.remove('rv-drawer-open');
  document.documentElement.style.removeProperty('overflow');
  document.body.style.removeProperty('overflow');
  document.documentElement.style.removeProperty('position');
  document.body.style.removeProperty('position');
 }
 function installTouchRecovery(){
  releaseStalePageLock();
  window.addEventListener('pageshow',releaseStalePageLock);
  window.addEventListener('focus',releaseStalePageLock);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)releaseStalePageLock();});
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',installTouchRecovery,{once:true});
 else installTouchRecovery();
})();

/* RitelAI navigation + startup: one authoritative interaction path. */
(()=>{
 const byId=id=>document.getElementById(id);
 const menu=()=>byId('mainNavMenu'), backdrop=()=>byId('rvNavBackdrop'), trigger=()=>byId('navMenuToggle');
 function setOpen(next){
  const m=menu(), b=backdrop(), t=trigger();
  if(!m)return false;
  next=typeof next==='boolean'?next:m.classList.contains('hidden');
  m.classList.toggle('hidden',!next);
  m.setAttribute('aria-hidden',String(!next));
  m.toggleAttribute('inert',!next);
  m.style.pointerEvents=next?'auto':'none';
  m.style.visibility=next?'visible':'hidden';
  if(window.matchMedia('(max-width: 767px)').matches){
   m.style.position=next?'fixed':'';
   m.style.zIndex=next?'10002':'';
   m.style.inset=next?'0 auto 0 0':'';
  }
  if(b){
   b.classList.toggle('hidden',!next);
   b.setAttribute('aria-hidden',String(!next));
   b.style.pointerEvents=next?'auto':'none';
   b.style.visibility=next?'visible':'hidden';
   b.style.zIndex=next?'10001':'';
  }
  if(t){t.setAttribute('aria-expanded',String(next));t.setAttribute('aria-label',next?'Tutup menu navigasi':'Buka menu navigasi');}
  document.body.classList.toggle('rv-drawer-open',next);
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
  // Normalize all hidden-state channels together, regardless of stale DOM restored by browser cache.
  m.classList.add('hidden');m.setAttribute('aria-hidden','true');m.toggleAttribute('inert',true);
  m.style.pointerEvents='none';m.style.visibility='hidden';
  if(b){b.classList.add('hidden');b.setAttribute('aria-hidden','true');b.style.pointerEvents='none';b.style.visibility='hidden';}
  if(t){t.setAttribute('aria-expanded','false');t.setAttribute('aria-label','Buka menu navigasi');}
  const close=m.querySelector('.rv-drawer-close');
  close?.addEventListener('click',()=>setOpen(false));
  b?.addEventListener('click',()=>setOpen(false));
  // Inline tab actions run first; this delegated close guarantees every drawer item closes it.
  m.addEventListener('click',event=>{if(event.target.closest('.navbtn'))setOpen(false);});
  document.addEventListener('keydown',event=>{
   if(event.key==='Escape'&&!m.classList.contains('hidden')){
    event.preventDefault();setOpen(false);t?.focus({preventScroll:true});
   }
  });
 }
 function restoreClosedTouchState(){
  const m=menu(),b=backdrop();
  if(m&&!m.classList.contains('hidden'))return;
  if(b){
   b.classList.add('hidden');
   b.setAttribute('aria-hidden','true');
   b.style.setProperty('display','none','important');
   b.style.setProperty('visibility','hidden','important');
   b.style.setProperty('pointer-events','none','important');
   b.style.setProperty('z-index','-1','important');
  }
  if(m){
   m.style.setProperty('pointer-events','none','important');
   m.style.setProperty('visibility','hidden','important');
  }
  document.body.classList.remove('rv-drawer-open');
 }
 function startTouchWatchdog(){
  restoreClosedTouchState();
  window.setInterval(restoreClosedTouchState,500);
  window.addEventListener('pageshow',restoreClosedTouchState);
  window.addEventListener('orientationchange',restoreClosedTouchState);
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>{boot();startTouchWatchdog();},{once:true});
 else{boot();startTouchWatchdog();}
})();
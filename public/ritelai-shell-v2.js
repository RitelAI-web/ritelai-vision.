/* RitelAI navigation + startup: one authoritative interaction path. */
(()=>{
 const byId=id=>document.getElementById(id);
 const menu=()=>byId('mainNavMenu'), backdrop=()=>byId('rvNavBackdrop'), trigger=()=>byId('navMenuToggle');
 function setOpen(force){
  const m=menu(), b=backdrop(), t=trigger();
  if(!m)return false;
  const open=typeof force==='boolean'?force:m.classList.contains('hidden');
  m.classList.toggle('hidden',!open);
  m.setAttribute('aria-hidden',String(!open));
  if(open)m.removeAttribute('inert');else m.setAttribute('inert','');
  m.style.pointerEvents=open?'auto':'none';
  m.style.visibility=open?'visible':'hidden';
  if(window.matchMedia('(max-width: 767px)').matches){
   m.style.position=open?'fixed':'';
   m.style.zIndex=open?'10002':'';
   m.style.inset=open?'0 auto 0 0':'';
  }
  if(b){
   b.classList.toggle('hidden',!open);
   b.setAttribute('aria-hidden',String(!open));
   b.style.pointerEvents=open?'auto':'none';
   b.style.zIndex=open?'10001':'';
  }
  if(t){t.setAttribute('aria-expanded',String(open));t.setAttribute('aria-label',open?'Tutup menu navigasi':'Buka menu navigasi');}
  document.body.classList.toggle('rv-drawer-open',open);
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
  // Start closed. Inline onclick handlers remain the sole action path for controls.
  m.classList.add('hidden');m.setAttribute('aria-hidden','true');m.setAttribute('inert','');
  m.style.pointerEvents='none';m.style.visibility='hidden';
  if(b){b.classList.add('hidden');b.setAttribute('aria-hidden','true');b.style.pointerEvents='none';}
  if(t){t.setAttribute('aria-expanded','false');t.setAttribute('aria-label','Buka menu navigasi');}
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!m.classList.contains('hidden')){e.preventDefault();setOpen(false);t?.focus({preventScroll:true});}});
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();
})();
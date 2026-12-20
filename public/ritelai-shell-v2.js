/* RitelAI interaction recovery v8 — deterministic touch navigation and bounded splash */
(()=> {
 const $=s=>document.querySelector(s);
 const menu=()=>$('#mainNavMenu'),backdrop=()=>$('#rvNavBackdrop'),toggle=()=>$('#navMenuToggle');
 let booted=false;
 function setOpen(open){
  const m=menu(),b=backdrop(),t=toggle();
  if(!m)return false;
  const next=typeof open==='boolean'?open:m.classList.contains('hidden');
  m.classList.toggle('hidden',!next);
  m.style.display=next?'flex':'none';
  m.setAttribute('aria-hidden',String(!next));
  if(next)m.removeAttribute('inert');else m.setAttribute('inert','');
  if(b){
   b.classList.toggle('hidden',!next);
   b.style.display=next?'block':'none';
   b.setAttribute('aria-hidden',String(!next));
   b.style.visibility=next?'visible':'hidden';
   b.style.pointerEvents=next?'auto':'none';
  }
  if(t){t.setAttribute('aria-expanded',String(next));t.setAttribute('aria-label',next?'Tutup menu navigasi':'Buka menu navigasi');}
  document.body.classList.toggle('rv-drawer-open',next);
  return true;
 }
 window.toggleMainNav=setOpen;
 function boot(){
  if(booted)return;booted=true;
  const splash=$('#ritelai-startup-splash');
  if(splash){
   splash.style.pointerEvents='none';
   const remove=()=>{splash.style.opacity='0';splash.style.visibility='hidden';splash.setAttribute('aria-hidden','true');if(splash.parentNode)splash.parentNode.removeChild(splash);};
   // A hard deadline prevents a stalled CSS animation from covering the workspace.
   window.setTimeout(remove,900);
   window.addEventListener('pageshow',remove,{once:true});
  }
  const m=menu();if(!m)return;
  setOpen(false);
  document.addEventListener('click',e=>{
   const target=e.target instanceof Element?e.target:null;if(!target)return;
   if(target.closest('#rvNavBackdrop,.rv-drawer-close')){e.preventDefault();setOpen(false);return;}
   if(target.closest('#navMenuToggle')){e.preventDefault();setOpen(m.classList.contains('hidden'));return;}
   const item=target.closest('#mainNavMenu .navbtn,#mainNavMenu .rv-drawer-account>button');
   if(item)window.setTimeout(()=>setOpen(false),0);
  },true);
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!m.classList.contains('hidden')){e.preventDefault();setOpen(false);toggle()?.focus({preventScroll:true});}});
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();
})();
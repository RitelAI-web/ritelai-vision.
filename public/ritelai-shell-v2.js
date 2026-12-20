/* RitelAI mobile drawer interaction hardening — preserve existing navigation contract */
(()=> {
 const $=s=>document.querySelector(s);
 const menu=()=>$('#mainNavMenu'),backdrop=()=>$('#rvNavBackdrop'),toggle=()=>$('#navMenuToggle');
 function setOpen(open){
  const m=menu(),b=backdrop(),t=toggle(); if(!m)return false;
  const next=typeof open==='boolean'?open:m.classList.contains('hidden');
  m.classList.toggle('hidden',!next);
  m.setAttribute('aria-hidden',String(!next));
  if(next)m.removeAttribute('inert');else m.setAttribute('inert','');
  if(b){b.classList.toggle('hidden',!next);b.setAttribute('aria-hidden',String(!next));b.style.pointerEvents=next?'auto':'none';}
  if(t){t.setAttribute('aria-expanded',String(next));t.setAttribute('aria-label',next?'Tutup menu navigasi':'Buka menu navigasi');}
  document.body.classList.toggle('rv-drawer-open',next);
  if(next){const close=m.querySelector('.rv-drawer-close');if(close)close.focus({preventScroll:true});}
  else if(t)t.focus({preventScroll:true});
  return true;
 }
 window.toggleMainNav=setOpen;
 function boot(){
  document.body.classList.add('rtl-booting');
  window.setTimeout(()=>document.body.classList.remove('rtl-booting'),420);
  const splash=$('#ritelai-startup-splash');
  if(splash){
   splash.style.pointerEvents='none';
   const remove=()=>{splash.style.opacity='0';splash.style.visibility='hidden';splash.setAttribute('aria-hidden','true');if(splash.parentNode)splash.parentNode.removeChild(splash);};
   window.setTimeout(remove,900);
   window.addEventListener('pageshow',remove,{once:true});
  }
  const m=menu();if(!m)return;
  const b=backdrop();
  if(b){b.classList.add('hidden');b.setAttribute('aria-hidden','true');b.style.pointerEvents='none';}
  m.classList.add('hidden');m.setAttribute('aria-hidden','true');m.setAttribute('inert','');
  document.addEventListener('click',e=>{
   const target=e.target instanceof Element?e.target:null;if(!target)return;
   if(target.closest('#rvNavBackdrop,.rv-drawer-close')){e.preventDefault();e.stopImmediatePropagation();setOpen(false);return;}
   if(target.closest('#navMenuToggle')){e.preventDefault();e.stopImmediatePropagation();setOpen(m.classList.contains('hidden'));return;}
  },true);
  document.addEventListener('click',e=>{
   const target=e.target instanceof Element?e.target:null;if(!target)return;
   if(target.closest('#mainNavMenu .rv-drawer-account>button,#mainNavMenu .navbtn'))Promise.resolve().then(()=>setOpen(false));
  });
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!m.classList.contains('hidden')){e.preventDefault();setOpen(false);}});
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();
})();
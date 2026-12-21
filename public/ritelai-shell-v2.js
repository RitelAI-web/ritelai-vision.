/* RitelAI mobile shell: one controller owns drawer, backdrop, breakpoint and splash state. */
(()=> {
 'use strict';
 const $=id=>document.getElementById(id);
 const menu=$('mainNavMenu'), backdrop=$('rvNavBackdrop'), trigger=$('navMenuToggle');
 const mobileQuery=window.matchMedia('(max-width: 767px)');
 if(!menu)return;

 let opened=false;
 const setA11y=(el,hidden)=>{
  if(!el)return;
  el.setAttribute('aria-hidden',String(hidden));
  el.toggleAttribute('inert',hidden);
 };
 function applyState(open,{focus=false}={}){
  const isMobile=mobileQuery.matches;
  opened=isMobile&&!!open;
  const menuHidden=isMobile&&!opened;
  menu.classList.toggle('hidden',menuHidden);
  setA11y(menu,menuHidden);
  menu.style.pointerEvents=menuHidden?'none':'auto';
  menu.style.visibility=menuHidden?'hidden':'visible';
  menu.style.zIndex=opened?'2147483001':'';
  menu.style.position=opened?'fixed':'';
  menu.style.inset=opened?'0 auto 0 0':'';
  if(backdrop){
   backdrop.classList.toggle('hidden',!opened);
   setA11y(backdrop,!opened);
   backdrop.style.pointerEvents=opened?'auto':'none';
   backdrop.style.visibility=opened?'visible':'hidden';
   backdrop.style.zIndex=opened?'2147483000':'';
  }
  if(trigger){
   trigger.setAttribute('aria-expanded',String(opened));
   trigger.setAttribute('aria-label',opened?'Tutup menu navigasi':'Buka menu navigasi');
  }
  document.body.classList.remove('rv-drawer-open');
  if(focus&&opened)menu.querySelector('.rv-drawer-close')?.focus({preventScroll:true});
  if(!opened&&focus)trigger?.focus({preventScroll:true});
  return opened;
 }
 function toggle(next){return applyState(typeof next==='boolean'?next:!opened);}
 window.toggleMainNav=toggle;

 function boot(){
  const splash=$('ritelai-startup-splash');
  if(splash){
   splash.style.pointerEvents='none';
   const remove=()=>{if(splash.isConnected)splash.remove();};
   window.setTimeout(remove,900);
   window.addEventListener('pageshow',remove,{once:true});
  }
  // Start deterministically closed on mobile; desktop keeps its inline navigation.
  applyState(false);
  trigger?.addEventListener('click',()=>toggle());
  backdrop?.addEventListener('click',()=>applyState(false,{focus:true}));
  menu.querySelector('.rv-drawer-close')?.addEventListener('click',()=>applyState(false,{focus:true}));
  menu.addEventListener('click',event=>{
   const item=event.target instanceof Element?event.target.closest('.navbtn'):null;
   if(item&&mobileQuery.matches)applyState(false);
  });
  document.addEventListener('keydown',event=>{
   if(event.key==='Escape'&&opened){event.preventDefault();applyState(false,{focus:true});}
  });
  const onBreakpoint=()=>applyState(false);
  if(mobileQuery.addEventListener)mobileQuery.addEventListener('change',onBreakpoint);
  else mobileQuery.addListener(onBreakpoint);
  window.addEventListener('pageshow',()=>applyState(false));
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});
 else boot();
})();
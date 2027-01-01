/* Owner workspace navigation v4: rebuild drawer from existing controls, preserve original actions. */
(()=>{'use strict';
 const init=()=>{
  const menu=document.getElementById('mainNavMenu');if(!menu||menu.dataset.ownerMenuV4==='1')return;
  menu.dataset.ownerMenuV4='1';menu.classList.add('rv-owner-menu-v3');
  const buttons=[...menu.querySelectorAll(':scope > button.navbtn')];
  const accountHead=menu.querySelector(':scope > .rv-drawer-head'),accountRow=menu.querySelector(':scope > .rv-drawer-account'),foot=menu.querySelector(':scope > .rv-drawer-foot');
  const groups=[
   {id:'market',title:'MARKET INTELLIGENCE',match:b=>b.dataset.tab==='analyze'&&b.getAttribute('onclick')?.includes('showTab')},
   {id:'chart',title:'CHART & MARKET TOOLS',match:b=>b.dataset.tab==='analyze'&&b.getAttribute('onclick')?.includes('openWorkspaceSection')},
   {id:'trade',title:'TRADING & RISK',match:b=>['simulator','tools'].includes(b.dataset.tab)},
   {id:'news',title:'NEWS & MACRO',match:b=>b.dataset.tab==='news'},
   {id:'owner',title:'OWNER INTELLIGENCE',owner:true,match:b=>b.dataset.tab==='zero-floating'},
   {id:'learn',title:'PERFORMANCE & LEARNING',match:b=>['history','journal','guide'].includes(b.dataset.tab)},
   {id:'connect',title:'BROKER & INTEGRATIONS',match:b=>b.dataset.tab==='mt5'},
   {id:'account',title:'ACCOUNT & SUBSCRIPTION',match:b=>!b.dataset.tab}
  ];
  const sections=new Map(),assigned=new Set();
  for(const g of groups){const el=document.createElement('details');el.className='rv-nav-section rv-nav-accordion'+(g.owner?' owner-only':'');el.dataset.section=g.id;el.open=['market','trade','owner'].includes(g.id);const summary=document.createElement('summary');summary.className='rv-nav-section-title';summary.textContent=g.title;el.append(summary);sections.set(g.id,el);}
  for(const g of groups){const section=sections.get(g.id);const candidates=buttons.filter(b=>!assigned.has(b)&&g.match(b));let settingsKept=false;
   for(const b of candidates){const label=(b.textContent||'').trim().toLowerCase(),action=b.getAttribute('onclick')||'';
    if(g.id==='account'&&action.includes("openModal('accountModal')")&&/pengaturan akun/.test(label))continue;
    if(g.id==='account'&&action.includes("openModal('accountModal')")&&/pengaturan/.test(label)){if(settingsKept)continue;settingsKept=true;}
    section.append(b);assigned.add(b);
   }
  }
  const extra=buttons.filter(b=>!assigned.has(b));
  if(extra.length){const el=document.createElement('details');el.className='rv-nav-section rv-nav-accordion';el.dataset.section='other';const s=document.createElement('summary');s.className='rv-nav-section-title';s.textContent='OTHER TOOLS';el.append(s,...extra);sections.set('other',el);}
  menu.querySelectorAll(':scope > .nav-group-label,:scope > .rv-nav-section').forEach(n=>n.remove());
  const fragment=document.createDocumentFragment();if(accountHead)fragment.append(accountHead);if(accountRow)fragment.append(accountRow);
  for(const id of ['market','chart','trade','news','owner','learn','connect','account','other'])if(sections.has(id))fragment.append(sections.get(id));
  if(foot)fragment.append(foot);menu.append(fragment);
  const syncOwner=()=>{const admin=document.getElementById('adminTopBtn');const visible=!!admin&&!admin.classList.contains('hidden')&&getComputedStyle(admin).display!=='none';const section=sections.get('owner');if(section)section.hidden=!visible;};
  syncOwner();const admin=document.getElementById('adminTopBtn');if(admin)new MutationObserver(syncOwner).observe(admin,{attributes:true,attributeFilter:['class','style','hidden']});
  menu.addEventListener('click',e=>{const section=e.target.closest('.rv-nav-section');if(section?.dataset.section==='owner'&&section.hidden){e.preventDefault();e.stopImmediatePropagation();}},true);
 };
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();

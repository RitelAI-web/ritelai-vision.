/* RitelAI owner navigation organizer. Existing buttons and handlers are moved, never recreated. */
(()=>{'use strict';
 const init=()=>{
  const menu=document.getElementById('mainNavMenu');if(!menu||menu.dataset.ownerMenuV3==='1')return;
  menu.dataset.ownerMenuV3='1';menu.classList.add('rv-owner-menu-v3');
  const groups=[
   {id:'market',title:'MARKET INTELLIGENCE',tabs:['analyze']},
   {id:'execution',title:'TRADING & RISK',tabs:['simulator','tools']},
   {id:'news',title:'NEWS & MACRO',tabs:['news']},
   {id:'owner',title:'OWNER INTELLIGENCE',tabs:['zero-floating'],owner:true},
   {id:'review',title:'PERFORMANCE & LEARNING',tabs:['history','journal','guide']},
   {id:'connect',title:'BROKER & INTEGRATIONS',tabs:['mt5']}
  ];
  const known=new Set(groups.flatMap(g=>g.tabs));
  const nodes=[...menu.querySelectorAll(':scope > .navbtn[data-tab]')];
  const sections=new Map();
  for(const g of groups){const section=document.createElement('section');section.className='rv-nav-section'+(g.owner?' owner-only':'');section.dataset.section=g.id;const title=document.createElement('div');title.className='rv-nav-section-title';title.textContent=g.title;section.append(title);sections.set(g.id,section);}
  const head=menu.querySelector(':scope > .rv-drawer-head');
  const account=menu.querySelector(':scope > .rv-drawer-account');
  const foot=menu.querySelector(':scope > .rv-drawer-foot');
  for(const g of groups){const section=sections.get(g.id);if(foot)menu.insertBefore(section,foot);else menu.append(section);}
  for(const node of nodes){const tab=node.dataset.tab;const group=groups.find(g=>g.tabs.includes(tab));if(group)sections.get(group.id).append(node);}
  const extras=nodes.filter(n=>!known.has(n.dataset.tab));
  if(extras.length){const section=document.createElement('section');section.className='rv-nav-section';const title=document.createElement('div');title.className='rv-nav-section-title';title.textContent='LAINNYA';section.append(title,...extras);menu.insertBefore(section,foot||null);}
  const syncOwner=()=>{
   const admin=document.getElementById('adminTopBtn');
   const owner=!!admin&&!admin.classList.contains('hidden')&&getComputedStyle(admin).display!=='none';
   const section=sections.get('owner');if(section)section.hidden=!owner;
  };
  syncOwner();
  const admin=document.getElementById('adminTopBtn');
  if(admin)new MutationObserver(syncOwner).observe(admin,{attributes:true,attributeFilter:['class','style','hidden']});
  menu.addEventListener('click',e=>{if(e.target.closest('.navbtn')){const section=e.target.closest('.rv-nav-section');if(section?.dataset.section==='owner'&&section.hidden){e.preventDefault();e.stopImmediatePropagation();}}},true);
 };
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();

/* Turn long method catalogues into compact plus/minus accordions without changing method content. */
(()=>{'use strict';
 const init=()=>{
  ['xauMethodLibrary','btcMethodLibrary'].forEach(id=>{
   const root=document.getElementById(id);if(!root||root.dataset.rvAccordions==='1')return;
   root.dataset.rvAccordions='1';
   root.querySelectorAll(':scope .grid article').forEach(article=>{
    if(article.closest('details')||article.dataset.rvAccordionWrapped==='1')return;
    const title=article.querySelector('b,h3,h4');if(!title)return;
    const details=document.createElement('details');details.className='rv-expand-card';
    const summary=document.createElement('summary');summary.textContent=(title.textContent||'Metode').trim();
    article.dataset.rvAccordionWrapped='1';
    article.parentNode.insertBefore(details,article);details.append(summary,article);
   });
  });
 };
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();

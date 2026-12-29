import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const css=fs.readFileSync(new URL('../public/ritelai-shell-v2.css',import.meta.url),'utf8');
const js=fs.readFileSync(new URL('../public/ritelai-shell-v2.js',import.meta.url),'utf8');
const final=css.slice(css.lastIndexOf('v33: single source of truth for touch, drawer and backdrop hit-testing.'));

test('shell assets use the expected cache-busted URLs',()=>{
 assert.ok(html.includes('ritelai-shell-v2.css?v=20261230-39'));
 assert.ok(html.includes('ritelai-shell-v2.js?v=20261230-39'));
});

test('backdrop precedes drawer in DOM and close controls are wired',()=>{
 const backdrop=html.indexOf('id="rvNavBackdrop"'),drawer=html.indexOf('id="mainNavMenu"');
 assert.ok(backdrop>=0&&drawer>backdrop);
 assert.ok(html.includes('id="navMenuToggle"')&&html.includes('onclick="window.toggleMainNav()"'));
 assert.ok(html.includes('class="rv-drawer-close"'));
 assert.doesNotMatch(html.match(/<button id="rvNavBackdrop"[^>]*>/)?.[0]||'',/onclick=/i);
 assert.doesNotMatch(html.match(/<button type="button" class="rv-drawer-close"[^>]*>/)?.[0]||'',/onclick=/i);
 assert.ok(js.includes("backdrop?.addEventListener('click'"));
 assert.ok(js.includes("menu.querySelector('.rv-drawer-close')?.addEventListener('click'"));
});

test('one controller synchronizes drawer, backdrop, inert and trigger state',()=>{
 for(const s of ['window.toggleMainNav=toggle',"menu.classList.toggle('hidden',menuHidden)",'setA11y(menu,menuHidden)','setA11y(backdrop,!opened)',"event.key==='Escape'", "closest('.navbtn')"]) assert.ok(js.includes(s),s);
 assert.equal((js.match(/function applyState\(/g)||[]).length,1);
 assert.ok(!js.includes("trigger?.addEventListener('click'"),'toggle must not be bound twice; HTML inline handler is the sole trigger');
 assert.ok(!js.includes('restoreClosedTouchState'));
 assert.ok(!js.includes('releaseStalePageLock'));
 assert.ok(!js.includes('installTouchRecovery'));
});

test('drawer and backdrop are moved outside main to escape page stacking contexts',()=>{
 const mainClose=html.indexOf('</main>');
 const backdrop=html.indexOf('id="rvNavBackdrop"');
 const drawer=html.indexOf('id="mainNavMenu"');
 assert.ok(backdrop>mainClose&&drawer>mainClose,'overlay nodes must be outside main');
 assert.ok(!html.includes('#mainNavMenu.hidden{display:flex!important}'),'desktop must not force hidden drawer visible');
});

test('mobile drawer is above clickable backdrop and toggle',()=>{
 assert.ok(final.includes('z-index:2147483000!important'));
 assert.ok(final.includes('z-index:2147483001!important'));
 assert.ok(final.includes('z-index:2147483002!important'));
 const backdropRule=final.indexOf('#rvNavBackdrop:not(.hidden)');
 const drawerRule=final.lastIndexOf('#mainNavMenu:not(.hidden){');
 assert.ok(backdropRule>=0&&drawerRule>backdropRule);
});

test('hidden overlays are removed from layout and hit testing',()=>{
 assert.ok(final.includes('#mainNavMenu.hidden,#rvNavBackdrop.hidden'));
 assert.ok(final.includes('display:none!important'));
 assert.ok(final.includes('pointer-events:none!important'));
});

test('desktop menu remains visible while mobile backdrop and toggle are hidden',()=>{
 const desktop=final.slice(final.indexOf('@media(min-width:768px)'));
 assert.ok(desktop.includes('#rvNavBackdrop{display:none!important'));
 assert.ok(desktop.includes('#mainNavMenu:not(.hidden){'));
 assert.ok(js.includes('const menuHidden=isMobile&&!opened'));
});

test('splash is non-interactive and removed within 900ms',()=>{
 assert.ok(js.includes('setTimeout(remove,900)'));
 assert.ok(final.includes('#ritelai-startup-splash{pointer-events:none!important;touch-action:none!important'));
});

test('scroll remains available and drawer has independent vertical scrolling',()=>{
 assert.ok(final.includes('overflow-y:auto!important'));
 assert.ok(final.includes('overscroll-behavior:contain!important'));
 assert.ok(!js.includes('rv-drawer-open'));
 assert.ok(!css.includes('body.rv-drawer-open'),'no page-level scroll lock may be applied by drawer styles');
});

test('obsolete inline emergency overrides remain absent',()=>{
 for(const id of ['ritelai-v29-final-input-recovery','ritelai-v29-final-input-recovery-js','ritelai-mobile-hit-testing-v23','ritelai-v31-touch-contract','ritelai-v31-touch-contract-js']) assert.ok(!html.includes(id),id);
 assert.ok(!html.includes('ritelai-mobile-drawer-trigger-v19'),'legacy drawer CSS block must remain removed');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const css=fs.readFileSync(new URL('../public/ritelai-shell-v2.css',import.meta.url),'utf8');
const js=fs.readFileSync(new URL('../public/ritelai-shell-v2.js',import.meta.url),'utf8');
const final=css.slice(css.lastIndexOf('v32: single source of truth for touch, drawer and backdrop hit-testing.'));

test('mobile shell assets are cache-busted to the consolidated revision',()=>{
 assert.ok(html.includes('ritelai-shell-v2.css?v=20261221-32'));
 assert.ok(html.includes('ritelai-shell-v2.js?v=20261221-22'));
});

test('drawer markup places the scrim before the drawer and wires close actions',()=>{
 const backdrop=html.indexOf('id="rvNavBackdrop"');
 const drawer=html.indexOf('id="mainNavMenu"');
 assert.ok(backdrop>=0&&drawer>backdrop,'scrim must precede drawer in DOM');
 assert.ok(html.includes('id="navMenuToggle"')&&html.includes('onclick="toggleMainNav()"'));
 assert.ok(html.includes('id="rvNavBackdrop"')&&html.includes('onclick="toggleMainNav(false)"'));
 assert.ok(html.includes('class="rv-drawer-close"')&&html.includes('onclick="toggleMainNav(false)"'));
});

test('shell interaction synchronizes hidden, inert, scrim and trigger states',()=>{
 for(const s of ['window.toggleMainNav=setOpen',"m.classList.toggle('hidden',!next)","m.toggleAttribute('inert',!next)",'const backdropOpen=mobile&&next',"b.classList.toggle('hidden',!backdropOpen)","event.key==='Escape'","closest('.navbtn')"]) assert.ok(js.includes(s),s);
});

test('splash is non-interactive and removed within one second',()=>{
 assert.ok(js.includes('setTimeout(remove,900)'));
 assert.ok(css.includes('@keyframes rvSplashFailsafe'));
 assert.ok(css.includes('display:none!important'));
 assert.ok(final.includes('#ritelai-startup-splash{pointer-events:none!important;touch-action:none!important'));
 assert.ok(final.includes('pointer-events:none!important'));
});

test('open mobile scrim is clickable and strictly below drawer and trigger',()=>{
 assert.ok(final.includes('z-index:2147483000!important'));
 assert.ok(final.includes('z-index:2147483001!important'));
 assert.ok(final.includes('z-index:2147483002!important'));
 const scrim=final.lastIndexOf('#rvNavBackdrop:not(.hidden)');
 const drawer=final.lastIndexOf('#mainNavMenu:not(.hidden)');
 assert.ok(scrim>=0&&drawer>scrim);
 const scrimRule=final.slice(scrim,final.indexOf('}',scrim));
 assert.ok(scrimRule.includes('pointer-events:auto!important'));
});

test('closed overlays are removed from layout and hit testing',()=>{
 assert.ok(final.includes('#mainNavMenu.hidden,#rvNavBackdrop.hidden'));
 assert.ok(final.includes('display:none!important'));
 assert.ok(final.includes('pointer-events:none!important'));
});

test('desktop hides the mobile scrim and keeps the desktop menu visible',()=>{
 const desktop=final.slice(final.indexOf('@media(min-width:768px)'));
 assert.ok(desktop.includes('#rvNavBackdrop{display:none!important'));
 assert.match(desktop,/#mainNavMenu:not\(\.hidden\)\{\s*display:flex!important/);
});

test('document stays scrollable and drawer scrolls without locking the page',()=>{
 assert.ok(final.includes('overflow-y:auto!important'));
 assert.ok(final.includes('overscroll-behavior:contain!important'));
 assert.ok(!final.includes('body.rv-drawer-open{overflow:hidden'));
 assert.ok(!css.includes('v9 emergency touch recovery'));
 assert.ok(!css.includes('v10 touch/scroll authority'));
 assert.ok(!css.includes('v31: one authoritative touch/overlay contract'));
});


test('separate virtual outcome panel is pruned after dynamically inserted headings',()=>{
 assert.ok(html.includes('ritelai-hide-separate-virtual-history-v2'));
 assert.ok(html.includes("label.includes('riwayat hasil virtual')"));
 assert.ok(html.includes("txt.includes('WIN · TP3')&&txt.includes('STOP LOSS')&&txt.includes('VOID · INVALID')"));
 assert.ok(html.includes("new MutationObserver(function(){prune();})"));
 assert.ok(!html.includes('node.dataset.ritelaiHistoryChecked'));
});


test('obsolete inline emergency overrides are removed; one shell controller owns drawer state',()=>{
 for(const id of ['ritelai-v29-final-input-recovery','ritelai-v29-final-input-recovery-js','ritelai-mobile-hit-testing-v23','ritelai-v31-touch-contract','ritelai-v31-touch-contract-js']) assert.ok(!html.includes(id),id);
 assert.ok(html.includes('ritelai-shell-v2.css?v=20261221-32'));
 assert.ok(js.includes('window.toggleMainNav=setOpen'));
 assert.ok(js.includes('m.toggleAttribute(\'inert\',!next)'));
});

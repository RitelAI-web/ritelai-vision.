import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const css=fs.readFileSync(new URL('../public/ritelai-shell-v2.css',import.meta.url),'utf8');
const js=fs.readFileSync(new URL('../public/ritelai-shell-v2.js',import.meta.url),'utf8');
const final=css.slice(css.lastIndexOf('v31: one authoritative touch/overlay contract'));

test('mobile shell assets are cache-busted to the consolidated revision',()=>{
 assert.match(html,/ritelai-shell-v2\\.css\\?v=20261221-31/);
 assert.match(html,/ritelai-shell-v2\\.js\\?v=20261221-22/);
});

test('drawer markup places the scrim before the drawer and wires real close actions',()=>{
 const backdrop=html.indexOf('id="rvNavBackdrop"');
 const drawer=html.indexOf('id="mainNavMenu"');
 assert.ok(backdrop>=0&&drawer>backdrop,'scrim must precede drawer in DOM');
 assert.match(html,/id="navMenuToggle"[^>]*onclick="toggleMainNav\\(\\)"/);
 assert.match(html,/id="rvNavBackdrop"[^>]*onclick="toggleMainNav\\(false\\)"/);
 assert.match(html,/class="rv-drawer-close"[^>]*onclick="toggleMainNav\\(false\\)"/);
});

test('shell interaction synchronizes hidden, inert, scrim and trigger states',()=>{
 assert.match(js,/window\\.toggleMainNav=setOpen/);
 assert.match(js,/m\\.classList\\.toggle\\('hidden',!next\\)/);
 assert.match(js,/m\\.toggleAttribute\\('inert',!next\\)/);
 assert.match(js,/const backdropOpen=mobile&&next/);
 assert.match(js,/b\\.classList\\.toggle\\('hidden',!backdropOpen\\)/);
 assert.match(js,/event\\.key==='Escape'/);
 assert.match(js,/closest\\('\\.navbtn'\\)/);
});

test('splash is non-interactive and removed within one second',()=>{
 assert.ok(js.includes('setTimeout(remove,900)'));
 assert.match(final,/#ritelai-startup-splash\\{display:none!important/);
 assert.match(final,/#ritelai-startup-splash[^}]*pointer-events:none!important/);
});

test('open mobile scrim is clickable and strictly below drawer and trigger',()=>{
 assert.match(final,/#rvNavBackdrop:not\\(\\.hidden\\)[\\s\\S]*?z-index:2147483000!important[\\s\\S]*?pointer-events:auto!important/);
 assert.match(final,/#mainNavMenu:not\\(\\.hidden\\)[\\s\\S]*?z-index:2147483001!important[\\s\\S]*?pointer-events:auto!important/);
 assert.match(final,/#navMenuToggle[\\s\\S]*?z-index:2147483002!important/);
});

test('closed overlays are removed from layout and hit testing',()=>{
 assert.match(final,/#mainNavMenu\\.hidden,#rvNavBackdrop\\.hidden\\{[\\s\\S]*?display:none!important[\\s\\S]*?pointer-events:none!important/);
});

test('desktop hides the mobile scrim and keeps the desktop menu visible',()=>{
 assert.match(final,/@media\\(min-width:768px\\)[\\s\\S]*?#rvNavBackdrop\\{display:none!important/);
 assert.match(final,/@media\\(min-width:768px\\)[\\s\\S]*?#mainNavMenu:not\\(\\.hidden\\)\\{display:flex!important/);
});

test('document stays scrollable and drawer scrolls without locking the page',()=>{
 assert.match(final,/overflow-y:auto!important/);
 assert.match(final,/overscroll-behavior:contain!important/);
 assert.doesNotMatch(final,/body\\.rv-drawer-open\\{overflow:hidden/);
});

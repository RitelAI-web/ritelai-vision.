import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const css=fs.readFileSync(new URL('../public/ritelai-shell-v2.css',import.meta.url),'utf8');
const js=fs.readFileSync(new URL('../public/ritelai-shell-v2.js',import.meta.url),'utf8');

test('mobile shell assets are cache-busted',()=>{
 assert.match(html,/ritelai-shell-v2\.css\?v=20261221-27/);
 assert.match(html,/ritelai-shell-v2\.js\?v=20261221-21/);
});

test('latest inline contract keeps closed overlays out of hit testing',()=>{
 const v31=html.split('id="ritelai-v31-touch-contract"')[1];
 assert.ok(v31,'v31 contract exists');
 assert.match(v31,/#rvNavBackdrop\.hidden[^}]*pointer-events:none!important/);
 assert.match(v31,/#mainNavMenu\.hidden[^}]*display:none!important/);
 assert.match(v31,/#rvNavBackdrop:not\(\.hidden\)[^{]*\{[^}]*pointer-events:auto!important/);
});

test('mobile drawer is above scrim and trigger is above drawer',()=>{
 const v31=html.split('id="ritelai-v31-touch-contract"')[1];
 assert.match(v31,/z-index:2147483000!important;pointer-events:auto!important/);
 assert.match(v31,/z-index:2147483001!important/);
 assert.match(v31,/z-index:2147483002!important/);
});

test('document remains scrollable and drawer can scroll independently',()=>{
 const v31=html.split('id="ritelai-v31-touch-contract"')[1];
 assert.match(v31,/overflow-y:auto!important/);
 assert.match(v31,/overflow-y:auto!important;flex-direction:column/);
});

test('drawer JS synchronizes hidden, inert, backdrop and close paths',()=>{
 assert.ok(js.includes("m.classList.toggle('hidden',!next)"));
 assert.ok(js.includes("const backdropOpen=mobile&&next"));
 assert.ok(js.includes("b.classList.toggle('hidden',!backdropOpen)"));
 assert.ok(js.includes("m.toggleAttribute('inert',!next)"));
 assert.ok(js.includes("event.key==='Escape'"));
 assert.ok(js.includes("closest('.navbtn')"));
});


test('desktop hidden drawer is removed from layout and hit testing',()=>{
 const v31=html.split('id="ritelai-v31-touch-contract"')[1];
 assert.match(v31,/@media\(min-width:768px\)[\s\S]*?#mainNavMenu\.hidden\{display:none!important;visibility:hidden!important;opacity:0!important;pointer-events:none!important\}/);
 assert.match(v31,/#rvNavBackdrop\{display:none!important;pointer-events:none!important\}/);
});

test('startup splash removal is bounded and non-blocking',()=>{
 assert.ok(js.includes('setTimeout(remove,900)'));
 assert.ok(html.includes('ritelai-startup-splash'));
});

test('pageshow recovery does not leave scroll locked',()=>{
 assert.ok(js.includes("window.addEventListener('pageshow',restoreClosedTouchState)"));
 assert.ok(js.includes("document.body.classList.remove('rv-drawer-open')"));
});

test('history arranger cannot observe and rewrite its own DOM mutations',()=>{
 const block=html.split('<script id="ritelai-signal-desk-v19">')[1]?.split('</script>')[0]||'';
 assert.ok(block,'history arranger script exists');
 assert.doesNotMatch(block,/new MutationObserver/);
 assert.match(block,/some\(el=>el\.tagName==='ARTICLE'\)/);
 assert.match(block,/host\.dataset\.v19Arranged=''/);
});

test('outcome dashboard does not observe the subtree it mutates',()=>{
 const block=html.split('<script id="ritelai-outcome-dashboard-v21">')[1]?.split('</script>')[0]||'';
 assert.ok(block,'outcome dashboard script exists');
 assert.doesNotMatch(block,/new MutationObserver/);
 assert.match(block,/__ritelaiOutcomeDashboardTimerV21/);
});

test('open mobile scrim remains clickable behind drawer in final CSS cascade',()=>{
 assert.match(css,/#rvNavBackdrop:not\(\.hidden\)\{[^}]*z-index:2147483000!important;pointer-events:auto!important;touch-action:manipulation!important/);
 assert.match(css,/#mainNavMenu:not\(\.hidden\)\{[^}]*z-index:2147483001!important;[^}]*pointer-events:auto!important/);
});
test('cached-page recovery preserves open drawer scrim hit testing',()=>{
 const recover=html.split('<script id="ritelai-v29-final-input-recovery-js">')[1]?.split('</script>')[0]||'';
 assert.match(recover,/const closed=!m\|\|m\.classList\.contains\('hidden'\);b\.style\.pointerEvents=closed\?'none':'auto'/);
 assert.match(recover,/if\(closed\)\{b\.classList\.add\('hidden'\)/);
 assert.match(recover,/else\{b\.classList\.remove\('hidden'\)/);
});

test('market overview mirrors actual bias and does not misread WAIT reasons as BUY/SELL',()=>{
 const block=html.split('<script>\\n(()=>{const $=id=>document.getElementById(id);const mirror=')[1]?.split('</script>')[0]||'';
 assert.ok(html.includes("mirror('rvDashBias','ownerAutoBiasDirection'"));
 assert.ok(html.includes("mirror('rvDashConfidence','ownerAutoBiasPercent'"));
 assert.match(html,/const match=\/\^\(BUY\|SELL\)\(\?:\\s\|\$\)\/i\.exec\(label\)/);
 assert.doesNotMatch(html,/mirror\('rvDashBias','ownerAutoBiasPercent'/);
});


test('desktop navigation boots visible while mobile drawer boots closed',()=>{
 assert.match(js,/const mobile=window\.matchMedia\('\(max-width: 767px\)'\)\.matches;\s*m\.classList\.toggle\('hidden',mobile\)/);
 assert.match(js,/next=mobile\?\(typeof next==='boolean'\?next:m\.classList\.contains\('hidden'\)\):true/);
 assert.match(css,/#mainNavMenu\.hidden,html body #rvNavBackdrop\.hidden\{display:none!important/);
});
test('drawer backdrop is below the drawer and header trigger on mobile',()=>{
 const final=css.slice(css.lastIndexOf('v31: one authoritative touch\/overlay contract'));
 assert.match(final,/#rvNavBackdrop:not\(\.hidden\)[^{]*\{[^}]*z-index:2147483000!important/);
 assert.match(final,/#mainNavMenu:not\(\.hidden\)[^{]*\{[^}]*z-index:2147483001!important/);
 assert.match(final,/#navMenuToggle\{z-index:2147483002!important/);
});
test('desktop hidden state cannot be forced visible by the previous v14 rule',()=>{
 assert.match(html,/#mainNavMenu\.hidden\{display:none!important\}/);
 assert.match(css,/html body #mainNavMenu:not\(\.hidden\)\{display:flex!important/);
});

test('drawer DOM order places scrim before and beneath the interactive drawer',()=>{
 const backdrop=html.indexOf('id="rvNavBackdrop"');
 const drawer=html.indexOf('id="mainNavMenu"');
 assert.ok(backdrop>=0&&drawer>backdrop,'Backdrop must precede drawer in DOM');
 assert.match(css,/rvNavBackdrop:not\(\.hidden\)[\s\S]*?z-index:2147483000!important/);
 assert.match(css,/mainNavMenu:not\(\.hidden\)[\s\S]*?z-index:2147483001!important/);
});
test('final CSS contract has no later blanket rule disabling the open backdrop',()=>{
 const final=css.slice(css.lastIndexOf('v31: one authoritative touch/overlay contract'));
 assert.match(final,/#rvNavBackdrop:not\(\.hidden\)[\s\S]*?pointer-events:auto!important/);
 assert.doesNotMatch(final,/#rvNavBackdrop:not\(\.hidden\)[^}]*pointer-events:none!important/);
});

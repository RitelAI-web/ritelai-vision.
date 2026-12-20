import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const css=fs.readFileSync(new URL('../public/ritelai-shell-v2.css',import.meta.url),'utf8');
const js=fs.readFileSync(new URL('../public/ritelai-shell-v2.js',import.meta.url),'utf8');

test('shared mobile shell assets are linked from canonical website and Android source',()=>{
 assert.match(html,/\.\/public\/ritelai-shell-v2\.css\?v=20261221-17/);
 assert.match(html,/\.\/public\/ritelai-shell-v2\.js\?v=20261221-17/);
});

test('mobile drawer has a bounded width and a single vertical flow',()=>{
 assert.match(css,/width:min\(86vw,326px\)!important/);
 assert.match(css,/flex-flow:column nowrap!important/);
 assert.match(css,/#mainNavMenu\.hidden\{display:none!important/);
 assert.match(css,/#rvNavBackdrop:not\(\.hidden\)/);
 const backdropZ=Number(css.match(/#rvNavBackdrop:not\(\.hidden\)\{[^}]*z-index:(\d+)/)?.[1]);
 const drawerZ=Number(css.match(/body #mainNavMenu:not\(\.hidden\)\{[^}]*z-index:(\d+)/)?.[1]);
 assert.ok(drawerZ>backdropZ, `drawer (${drawerZ}) must be above backdrop (${backdropZ})`);
});

test('final mobile CSS never hides an open backdrop and keeps it below the drawer',()=>{
 const finalRule=html.match(/<style id="ritelai-mobile-hit-testing-v23">([\s\S]*?)<\/style>/)?.[1]??'';
 assert.ok(finalRule);
 assert.doesNotMatch(finalRule,/html body #rvNavBackdrop,html body \.rv-nav-backdrop\{/);
 assert.match(finalRule,/#rvNavBackdrop\.hidden[^}]*display:none!important/);
 assert.match(finalRule,/#rvNavBackdrop:not\(\.hidden\)[\s\S]*?z-index:10001!important/);
 assert.match(finalRule,/#mainNavMenu:not\(\.hidden\)[\s\S]*?z-index:10002!important/);
});

test('drawer supports close button, backdrop, Escape, and closes after navigation',()=>{
 assert.match(js,/window\.toggleMainNav=setOpen/);
 assert.match(js,/querySelector\('\.rv-drawer-close'\)/);
 assert.match(js,/rvNavBackdrop/);
 assert.match(js,/event\.key==='Escape'/);
 assert.match(js,/closest\('\.navbtn'\)/);
 assert.match(js,/aria-hidden/);
 assert.match(js,/toggleAttribute\('inert'/);
});

test('startup splash is non-blocking and removed within one second when present',()=>{
 const splash=html.match(/<div id="ritelai-startup-splash"[^>]*>/)?.[0];
 if(splash) assert.match(html,/#ritelai-startup-splash[^}]*pointer-events:none!important/);
 assert.match(js,/setTimeout\(remove,900\)/);
});

test('drawer boot resets stale overlay state and synchronizes backdrop accessibility',()=>{
 assert.match(js,/b\.classList\.add\('hidden'\)/);
 assert.match(js,/b\.setAttribute\('aria-hidden','true'\)/);
 assert.match(js,/b\.style\.pointerEvents='none'/);
});

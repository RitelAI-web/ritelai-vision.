import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const navigation = readFileSync(new URL('../public/ritelai-owner-menu-v3.js', import.meta.url), 'utf8');

test('owner navigation enhancement is loaded as a versioned external asset', () => {
  assert.match(html, /\.\/public\/ritelai-owner-menu-v3\.js\?v=20270102-owner-nav-v4/);
  assert.match(html, /<script defer src="\.\/public\/ritelai-owner-menu-v3\.js/);
});

test('drawer groups preserve existing navigation controls instead of cloning them', () => {
  assert.match(navigation, /const buttons=\[\.\.\.menu\.querySelectorAll\(':scope > button\.navbtn'\)\]/);
  assert.match(navigation, /const sections=new Map\(\),assigned=new Set\(\)/);
  assert.match(navigation, /buttons\.filter\(b=>!assigned\.has\(b\)/);
  assert.match(navigation, /section\.append\(b\);assigned\.add\(b\)/);
  assert.match(navigation, /const extra=buttons\.filter\(b=>!assigned\.has\(b\)\)/);
});

test('owner-only navigation group follows authenticated owner visibility and blocks hidden clicks', () => {
  assert.match(navigation, /owner:true,match:b=>b\.dataset\.tab==='zero-floating'/);
  assert.match(navigation, /admin&&!admin\.classList\.contains\('hidden'\)/);
  assert.match(navigation, /section\.hidden=!visible/);
  assert.match(navigation, /section\?\.dataset\.section==='owner'&&section\.hidden/);
  assert.match(navigation, /new MutationObserver\(syncOwner\)/);
});

test('drawer sections expose native accessible disclosure controls and remain keyboard-operable', () => {
  assert.match(navigation, /document\.createElement\('details'\)/);
  assert.match(navigation, /document\.createElement\('summary'\)/);
  assert.match(navigation, /el\.append\(summary\)/);
});

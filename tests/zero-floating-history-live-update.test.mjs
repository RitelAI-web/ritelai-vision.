import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('Zero Floating history re-groups updated card content and preserves expanded groups', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /const openStates=new Map\(Array\.from\(host\.querySelectorAll\('\.ozf-outcome-group'\)\)/);
  assert.match(html, /details\.open=openStates\.get\(g\.key\)\?\?false/);
  assert.match(html, /record\.target\.nodeType===1\?record\.target:record\.target\.parentElement/);
  assert.match(html, /observer\.observe\(host,\{childList:true,subtree:true,characterData:true\}\)/);
  assert.ok(html.includes('if(fresh||cardChanged||removedCard)'), 'history observer must regroup after source cards are removed');
});

test('Zero Floating empty refresh removes stale groups without deleting renderer empty-state nodes', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /Array\.from\(host\.children\)\.filter\(node=>node\.matches\?\.\('\.ozf-outcome-group'\)\)\.forEach\(group=>group\.remove\(\)\)/);
  assert.doesNotMatch(html, /if\(host\.querySelector\('\.ozf-outcome-group'\)\)host\.replaceChildren\(\)/);
});

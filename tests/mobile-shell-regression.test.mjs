import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const shell = readFileSync(new URL('../public/ritelai-shell-v2.js', import.meta.url), 'utf8');

test('mobile drawer close controls have one event owner', () => {
  const backdrop = html.match(/<button id="rvNavBackdrop"[^>]*>/)?.[0] ?? '';
  const closeButton = html.match(/<button type="button" class="rv-drawer-close"[^>]*>/)?.[0] ?? '';
  assert.match(backdrop, /id="rvNavBackdrop"/);
  assert.match(closeButton, /class="rv-drawer-close"/);
  assert.doesNotMatch(backdrop, /onclick=/i);
  assert.doesNotMatch(closeButton, /onclick=/i);
  assert.match(shell, /backdrop\?\.addEventListener\('click'/);
  assert.match(shell, /querySelector\('\.rv-drawer-close'\)\?\.addEventListener\('click'/);
});

test('drawer state synchronizes visibility, pointer access and accessibility', () => {
  assert.match(shell, /menu\.classList\.toggle\('hidden',menuHidden\)/);
  assert.match(shell, /menu\.style\.pointerEvents=menuHidden\?'none':'auto'/);
  assert.match(shell, /setA11y\(menu,menuHidden\)/);
  assert.match(shell, /setA11y\(backdrop,!opened\)/);
});


test('Zero Floating speedometer samples local state without a 2-second DOM polling loop', () => {
  const block = html.match(/<script id="ritelai-owner-zero-v18">([\\s\\S]*?)<\\/script>/)?.[1] ?? '';
  assert.ok(block, 'owner speedometer script exists');
  assert.match(block, /setInterval\\(tick,5000\\)/);
  assert.doesNotMatch(block, /setInterval\\(tick,2000\\)/);
  assert.match(block, /Date\\.now\\(\\)-(window\\.__ozfV18LastRefreshAt\\|\\|0\\)>30000/);
});

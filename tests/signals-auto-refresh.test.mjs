import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');

test('Signals navigation refresh is bound once and ignores unrelated navigation', () => {
  assert.match(html, /function bindSignalsAutoRefresh\(\)\{\s*if\(window\.__ritelSignalsAutoRefreshBound\)return;/);
  assert.match(html, /event\.target\?\.closest\?\.\('\[data-tab="signals"\],\[data-rv-nav="signals"\]'\)/);
});

test('rapid repeated Signals taps are collapsed before forcing a market refresh', () => {
  assert.match(html, /if\(now-\(window\.__ritelSignalsLastNavRefreshAt\|\|0\)<2000\)return;/);
  assert.match(html, /window\.__ritelSignalsLastNavRefreshAt=now;\s*\/\/ Navigation should refresh the actual market data/);
});

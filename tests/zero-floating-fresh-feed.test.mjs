import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const start = html.indexOf('<script id="ritelai-entry-plan-zero-floating-sync-v1">');
const end = html.indexOf('</script>', start);
assert.ok(start >= 0 && end > start, 'Zero Floating owner sync renderer must exist');
const renderer = html.slice(start, end);

test('Zero Floating renderer rejects FRESH without a recent live quote', () => {
  assert.match(renderer, /fresh_feed_status\|\|''\)\)\.toUpperCase\(\)==='LIVE'/);
  assert.match(renderer, /Number\(s\.fresh_live_price\)>0/);
  assert.match(renderer, /freshAge>=0&&freshAge<600000/);
  assert.match(renderer, /&&liveFresh/);
});

test('Zero Floating summary displays the feed price or an explicit feed state', () => {
  assert.match(renderer, /LIVE · '\+fmt\(Number\(s\.fresh_live_price\)\)/);
  assert.match(renderer, /FEED BELUM TERVALIDASI/);
  assert.match(renderer, /Harga\/feed:/);
});

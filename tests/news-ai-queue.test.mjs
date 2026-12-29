import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const source = fs.readFileSync(new URL('../supabase/functions/quick-service/index.ts', import.meta.url), 'utf8');
const start = source.indexOf('async function analyzeEvents');
const end = source.indexOf('\n}\n\n\nconst NEWS_CACHE', start);
const block = source.slice(start, end);

test('News AI prioritizes upcoming high/medium events and the 24-hour post-release review window', () => {
  assert.match(block, /const preWindowMs = 7 \* 24 \* 60 \* 60 \* 1000/);
  assert.match(block, /const postWindowMs = 24 \* 60 \* 60 \* 1000/);
  assert.match(block, /importance === "high" \|\| importance === "medium"/);
  assert.match(block, /importance === "low" && delta >= -4 \* 60 \* 60 \* 1000/);
  assert.match(block, /return da - db \|\| impactRank\(a\) - impactRank\(b\)/);
});

test('Unanalyzed macro events are PENDING, never fabricated WAIT 100 percent', () => {
  assert.match(block, /bias: "PENDING"/);
  assert.match(block, /impacts: \[\]/);
  assert.match(block, /PENDING bukan keputusan WAIT/);
  assert.match(block, /reason: reason \+ " Status PENDING bukan keputusan WAIT\."/);
  assert.doesNotMatch(block, /bias: "WAIT", buyPct: 0, sellPct: 0, waitPct: 100/);
});

test('News AI processes two eligible events per refresh to improve queue throughput', () => {
  assert.match(block, /const batchSize = 2/);
  assert.match(block, /ready\.slice\(i, i \+ batchSize\)/);
});

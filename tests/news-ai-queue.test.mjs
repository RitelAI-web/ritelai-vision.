import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const source = fs.readFileSync(new URL('../supabase/functions/quick-service/index.ts', import.meta.url), 'utf8');
const start = source.indexOf('async function analyzeEvents');
const end = source.indexOf('\n}\n\n\nconst NEWS_CACHE', start);
const block = source.slice(start, end);

test('News AI prioritizes near-term events and uses impact as a tie-breaker', () => {
  assert.match(block, /const impactRank =/);
  assert.match(block, /ready\.sort\(/);
  assert.match(block, /return da - db \|\| impactRank\(a\) - impactRank\(b\)/);
  assert.match(block, /eventTimestamp\(a\.time\)/);
});

test('Unanalyzed macro events remain pending without fabricated directional percentages', () => {
  assert.match(block, /bias: "PENDING"/);
  assert.match(block, /impacts: \[\]/);
  assert.match(block, /belum ada bias pasar yang dinilai/);
  assert.doesNotMatch(block, /bias: "WAIT", buyPct: 0, sellPct: 0, waitPct: 100/);
});

test('News AI processes one eligible event per refresh to keep six-instrument payloads complete', () => {
  assert.match(block, /const batchSize = 1/);
  assert.match(block, /ready\.slice\(i, i \+ batchSize\)/);
  assert.match(block, /const deferred = ready\.slice\(batchSize\)/);
});

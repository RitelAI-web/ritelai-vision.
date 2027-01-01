import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('Zero Floating exposes the source of each TP target in candidate and position details', () => {
  const tracker = readFileSync(new URL('../supabase/functions/owner-virtual-tracker/index.ts', import.meta.url), 'utf8');
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

  assert.match(tracker, /const targetOrigin=\(v:number\)=>\{[\s\S]*?"proyeksi risiko \(fallback\)"/);
  for (const target of ['tp1Target', 'tp2Target', 'tp3Target']) {
    assert.ok(tracker.includes('targetOrigin(' + target + ')'), target + ' must have an explicit provenance label');
  }
  assert.ok(tracker.includes('TARGET_BASIS='), 'stored position reason must carry target provenance');

  assert.ok(html.includes('targetBasisMatch=posReason.match(/TARGET_BASIS=([^·]+)/)'), 'position detail must parse the stored target basis');
  assert.match(html, /Target berdasarkan swing liquidity\/ekstrem candle searah:[\s\S]*?escapeHtml\(targetBasis\)/);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('Zero Floating exposes the source of each TP target in candidate and position details', () => {
  const tracker = readFileSync(new URL('../supabase/functions/owner-virtual-tracker/index.ts', import.meta.url), 'utf8');
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

  assert.match(tracker, /const targetOrigin=\(v:number\)=>\{[\s\S]*?"proyeksi risiko \(fallback\)"/);
  assert.match(tracker, /TP1 \+targetOrigin\(tp1Target\).*?TP2 \+targetOrigin\(tp2Target\).*?TP3 \+targetOrigin\(tp3Target\)/);
  assert.match(tracker, /TARGET_BASIS=/);

  assert.match(html, /TARGET_BASIS\|BASIS/);
  assert.match(html, /targetBasisMatch=posReason\.match\(\/TARGET_BASIS=\(\[\^·\]\+\)\/\)/);
  assert.match(html, /Target berdasarkan swing liquidity\/ekstrem candle searah:[\s\S]*?escapeHtml\(targetBasis\)/);
});

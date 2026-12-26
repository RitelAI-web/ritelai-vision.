import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('Zero Floating history keeps previously grouped cards when new raw cards arrive', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(
    html,
    /querySelectorAll\(['"]:\s*scope\s*>\s*article,\s*:\s*scope\s*>\s*\.ozf-outcome-group\s+\.ozf-outcome-items\s*>\s*article['"]\)/,
    'history regrouping must collect both newly rendered cards and cards already inside outcome groups'
  );
});

test('Zero Floating history clears stale grouped outcomes when the source list becomes empty', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /if\(!cards\.length\)\{[\s\S]*?host\.querySelector\('\.ozf-outcome-group'\)[\s\S]*?host\.replaceChildren\(\)/);
  assert.match(html, /host\.dataset\.v19Arranged='1'/);
});

test('Zero Floating history regroups when the source renderer removes the last grouped card', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /const removedCard=\\(records\\|\\|\\[\\]\\)\\.some\\(record=>record\\.type==='childList'/);
  assert.match(html, /return removed\\.some\\(card=>!host\\.contains\\(card\\)\\)/);
  assert.match(html, /if\\(fresh\\|\\|cardChanged\\|\\|removedCard\\)/);
});

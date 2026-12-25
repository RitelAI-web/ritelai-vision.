import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('mobile browser theme color matches the published dark workspace surface', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /<meta name="theme-color" content="#060b14">/i);
  assert.match(html, /--rv-bg:\s*#060b14/i);
  assert.match(html, /:root\s*\{[^}]*color-scheme\s*:\s*dark/i);
});

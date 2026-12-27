import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('browser and installed-app chrome match the published light workspace surface', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const manifest = JSON.parse(readFileSync(new URL('../manifest.webmanifest', import.meta.url), 'utf8'));
  assert.match(html, /<meta name="theme-color" content="#f5f7f8">/i);
  assert.match(html, /color-scheme:light!important/);
  assert.match(html, /html,body\{background:#f5f7f8!important;color:#17212b!important;color-scheme:light!important\}/);
  assert.equal(manifest.theme_color, '#f5f7f8');
  assert.equal(manifest.background_color, '#f5f7f8');

  assert.match(html, /:root\\{color-scheme:light\\}/);
  assert.match(html, /--rv-bg:#f5f7f8;--rv-panel:#ffffff;--rv-panel-2:#f0f4f6/);
  assert.match(html, /background:linear-gradient\\(155deg,#ffffff,#f7f9fa\\)!important/);
  assert.match(html, /background:#ffffff!important;border:1px solid #cbd5df!important/);
});

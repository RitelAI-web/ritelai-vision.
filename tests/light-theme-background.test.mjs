import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

test('light theme tokens and page canvas stay aligned', () => {
  assert.match(html, /--rv-bg:#f5f7f8/);
  const bodyTheme = html.match(/body\\{\\s*background:([\\s\\S]*?)!important;\\s*color:var\\(--rv-text\\)/);
  assert.ok(bodyTheme, 'the main body theme block must remain present');
  assert.match(bodyTheme[1], /linear-gradient\\(180deg,#f8fafb 0%,#eef3f6 58%,#f7f9fa 100%\\)/);
  assert.doesNotMatch(bodyTheme[1], /#060b14|#080f1b/);
});

test('decorative page texture cannot intercept touch input', () => {
  const texture = html.match(/body:before\\{([^}]+)\\}/)?.[1] ?? '';
  assert.match(texture, /pointer-events:none/);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

test('mobile drawer closes before account modal markup', () => {
  const drawerOpen = html.indexOf('<aside id="mainNavMenu"');
  const drawerClose = html.indexOf('</aside>', drawerOpen);
  const accountModal = html.indexOf('<div id="accountModal"');
  assert.ok(drawerOpen >= 0, 'drawer opening tag exists');
  assert.ok(drawerClose > drawerOpen, 'drawer has a valid closing tag');
  assert.ok(accountModal > drawerClose, 'account modal is not nested inside the drawer');
  assert.ok(html.includes('\n </aside>\n\n<div id="accountModal"'));
});

test('head closes on a real line boundary after the owner navigation assets', () => {
  assert.ok(html.includes('</script>\n</head>'));
  assert.ok(!html.includes('</script>\\n</head>'), 'literal backslash-n must not remain in the head');
});

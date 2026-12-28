import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const workflow = readFileSync(new URL('../.github/workflows/pages.yml', import.meta.url), 'utf8');

test('GitHub Pages artifact keeps all runtime asset roots and required boot files', () => {
  assert.match(workflow, /cp index\\.html site\\/index\\.html/);
  assert.match(workflow, /for path in assets public src; do[\\s\\S]*cp -R "\\$path" site\\/[\\s\\S]*done/);
  assert.match(workflow, /for file in manifest\\.webmanifest sw\\.js; do[\\s\\S]*cp "\\$file" site\\/[\\s\\S]*done/);
  for (const file of [
    'manifest.webmanifest',
    'sw.js',
    'assets/ritelai-app-icon.svg',
    'src/market/boot.mjs',
    'src/market/technical-engine.mjs'
  ]) {
    assert.match(workflow, new RegExp('test -s site/' + file.replaceAll('.', '\\\\.')));
  }
  assert.match(workflow, /touch site\\/\\.nojekyll/);
});

test('Pages workflow validates inline JavaScript and runs regression tests before deployment', () => {
  const validate = workflow.indexOf('name: Validate inline JavaScript');
  const regression = workflow.indexOf('name: Run mobile interaction regression tests');
  const configure = workflow.indexOf('name: Configure GitHub Pages');
  const deploy = workflow.indexOf('name: Deploy website');
  assert.ok(validate >= 0 && regression > validate, 'JavaScript validation must precede regression tests');
  assert.ok(configure > regression && deploy > configure, 'deployment must follow both validation stages');
  assert.match(workflow, /node --check \\/tmp\\/ritelai-inline\\.js/);
  assert.match(workflow, /node --test tests\\/\\*\\.test\\.mjs/);
});

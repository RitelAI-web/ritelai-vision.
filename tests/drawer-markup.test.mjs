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

test('long method lists are grouped into nested plus/minus accordions', async () => {
  assert.match(html, /rv-method-accordion-groups-v1/);
  assert.match(html, /rv-method-group-body/);
  assert.match(html, /rv-method-group-count/);
  assert.match(html, /STRUKTUR & LIKUIDITAS/);
  assert.match(html, /VOLATILITAS/);
  assert.match(html, /MOMENTUM/);
  assert.match(html, /TREND & MOVING AVERAGE/);
});

test('owner live market-bias workbench is scoped inside the Market Bias tab', () => {
  const mount = html.indexOf('rv-owner-live-workbench-scope-v1-script');
  assert.ok(mount >= 0, 'workspace scoping script exists');
  assert.match(html, /#tab-bias:not\(\.active\) #ownerLiveWorkbench\{display:none!important\}/);
  assert.match(html, /if\(live\.parentElement!==bias\)bias\.appendChild\(live\)/);
});

test('SMC and Entry Plan fail closed when validated timeframe data is unavailable', () => {
  assert.match(html, /if\(!rows\.length\)throw new Error/);
  assert.match(html, /Data timeframe terpilih belum tervalidasi/);
  assert.match(html, /Menunggu data analisis tervalidasi/);
  assert.match(html, /Belum ada setup BUY\/SELL aktif dari Zero Floating/);
  assert.match(html, /Entry tidak dibuat-buat/);
});

test('precision entry panel only surfaces the top two fully validated setups', () => {
  assert.match(html, /REKOMENDASI SETUP TERPILIH/);
  assert.match(html, /!alignedStructure\|\|!alignedFvg\|\|score<75/);
  assert.match(html, /riskPips>50\|\|targetR<1\.5/);
  assert.match(html, /slice\(0,2\)/);
  assert.match(html, /KONFLUENSI '\+score\+'\/100/);
  assert.match(html, /Fundamental belum terverifikasi|fundamental belum terverifikasi/i);
});

test('market price bias weights higher timeframes and blocks conflicting higher-timeframe trends', () => {
  assert.match(html, /const tfWeight=\{W1:5,D1:4,H4:3,H1:2/);
  assert.match(html, /const higher=tfScores\.filter/);
  assert.match(html, /higherConflict/);
  assert.match(html, /higherDirection===dominant/);
  assert.match(html, /directionalPct>=55/);
});

test('all statically declared HTML element IDs are unique', () => {
  const ids = [...html.matchAll(/<([a-zA-Z][\w:-]*)\b[^>]*\bid=["']([^"']+)["'][^>]*>/g)].map(match => match[2]);
  assert.equal(ids.length, new Set(ids).size, 'duplicate static element IDs can cause cross-workspace selectors and event handlers to target the wrong panel');
});

test('owner live market-engine method list is grouped into persistent plus/minus accordions', () => {
  assert.match(html, /rvLiveMethodSignature/);
  assert.match(html, /data-rv-method-group/);
  assert.match(html, /rv-method-group-body/);
  assert.match(html, /const opened=new Set/);
  assert.match(html, /host\.dataset\.rvLiveMethodSignature!==signature/);
});

test('signal reference and Zero Floating detail lists expose consistent plus/minus disclosures', () => {
  assert.match(html, /rv-clean-method-watch>summary:after\\{content:\\"\\+\\"/);
  assert.match(html, /rv-clean-method-watch\\[open\\]>summary:after\\{content:\\"−\\"/);
  assert.match(html, /\\[data-ozf-entry-plan-list\\] details>summary:after\\{content:\\"\\+\\"/);
  assert.match(html, /\\[data-ozf-entry-plan-list\\] details\\[open\\]>summary:after\\{content:\\"−\\"/);
});

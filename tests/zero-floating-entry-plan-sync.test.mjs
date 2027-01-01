import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');

test('Signals entry plan consumes the same Zero Floating snapshot', () => {
  assert.match(html, /window\.__ozfActiveSignals=activeSignals/);
  assert.match(html, /ritelai:zero-floating-signals-updated/);
  assert.match(html, /SEMUA SETUP ZERO FLOATING/);
  assert.match(html, /FRESH · LIVE/);
  assert.match(html, /READY · TUNGGU RETEST/);
  assert.match(html, /WATCH · PEMETAAN/);
  assert.match(html, /stop_loss/);
  assert.match(html, /take_profit_1/);
  assert.match(html, /take_profit_2/);
  assert.match(html, /take_profit_3/);
});

test('Signals never invents a setup when Zero Floating has no valid candidate', () => {
  assert.match(html, /Belum ada setup BUY\/SELL aktif dari Zero Floating/);
  assert.match(html, /Entry tidak dibuat-buat/);
});

test('Entry Plan sync is event-driven and does not poll the DOM', () => {
  const start = html.indexOf('<script id="ritelai-entry-plan-zero-floating-sync-v1">');
  const end = html.indexOf('</script>', start);
  assert.ok(start >= 0 && end > start, 'entry plan sync script exists');
  const script = html.slice(start, end);
  assert.doesNotMatch(script, /setInterval|setTimeout/);
  assert.match(script, /ritelai:zero-floating-signals-updated/);
  assert.match(script, /ritelai:role-change/);
});

test('Entry Plan owner-only output requires an authenticated owner session', () => {
  const start = html.indexOf('<script id="ritelai-entry-plan-zero-floating-sync-v1">');
  const end = html.indexOf('</script>', start);
  const script = html.slice(start, end);
  assert.match(script, /authenticated=typeof currentUser!=='undefined'&&!!currentUser/);
  assert.match(script, /isOwnerRole\(role\)/);
  assert.match(script, /authenticated&&typeof isOwnerRole==='function'&&isOwnerRole\(role\)/);
  assert.doesNotMatch(script, /\[['"]owner['"],['"]super_admin['"]\]\.includes\(role\)/);
});

test('Entry Plan falls back to active Zero Floating candidates without promoting them to live entries', () => {
  assert.match(html, /function zeroPlan\(\)/);
  assert.match(html, /Array\.isArray\(window\.__ozfActiveSignals\)\?window\.__ozfActiveSignals:\[\]/);
  assert.match(html, /const p=plan\(window\.lastSMCChartData\)\|\|zeroPlan\(\)/);
  assert.match(html, /kandidat, tunggu konfirmasi live/);
  assert.match(html, /FRESH · LIVE/);
});

test('Method workbench refreshes when Zero Floating candidates change and groups them by timeframe', () => {
  assert.match(html, /zeroFingerprint=zeroActive\.map/);
  assert.match(html, /host\.innerHTML=summary\+sections\+zeroGroups/);
  assert.match(html, /kandidat Zero Floating/);
  assert.match(html, /FRESH · LIVE/);
  assert.match(html, /Expiry /);
});
test('Method workbench Zero Floating detail uses its local formatter and cannot throw on candidate expansion', () => {
  const start = html.indexOf('const zeroFmt=');
  const end = html.indexOf('const openPlans=', start);
  assert.ok(start >= 0 && end > start, 'Zero Floating method group exists');
  const block = html.slice(start, end);
  assert.match(block, /zeroFmt\(x\.entry_price\)/);
  assert.match(block, /zeroFmt\(x\.stop_loss\)/);
  assert.match(block, /zeroFmt\(x\.take_profit_3\)/);
  assert.doesNotMatch(block, /priceFmt\(x\./);
});

test('Method workbench keeps Zero Floating candidates visible when no SMC timeframe rows are ready', () => {
  const start = html.indexOf('function renderMethods()');
  const end = html.indexOf('window.__ritelaiRenderSignals=render', start);
  assert.ok(start >= 0 && end > start, 'method renderer exists');
  const block = html.slice(start, end);
  const groups = block.indexOf('const zeroFmt=');
  const emptyBranch = block.indexOf('if(!ready.length)');
  assert.ok(groups >= 0 && emptyBranch > groups, 'Zero Floating groups are built before the empty SMC branch');
  assert.match(block, /host\.innerHTML=\(zeroGroups\|\|'\'\)\+missingTf\|\|/);
  assert.match(block, /kandidat Zero Floating aktif/);
});

test('Zero Floating cards keep secondary price levels collapsed until requested', () => {
  assert.match(html, /<details style=\\"margin-top:8px;border-top:1px solid #e2e8f0;padding-top:7px\\"><summary/);
  assert.match(html, /Detail Entry · SL · TP · Zona/);
  assert.match(html, /<span>TP3 /);
});

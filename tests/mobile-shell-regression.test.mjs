import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const shell = readFileSync(new URL('../public/ritelai-shell-v2.js', import.meta.url), 'utf8');

test('mobile drawer close controls have one event owner', () => {
  const backdrop = html.match(/<button id="rvNavBackdrop"[^>]*>/)?.[0] ?? '';
  const closeButton = html.match(/<button type="button" class="rv-drawer-close"[^>]*>/)?.[0] ?? '';
  assert.match(backdrop, /id="rvNavBackdrop"/);
  assert.match(closeButton, /class="rv-drawer-close"/);
  assert.doesNotMatch(backdrop, /onclick=/i);
  assert.doesNotMatch(closeButton, /onclick=/i);
  assert.match(shell, /backdrop\?\.addEventListener\('click'/);
  assert.match(shell, /querySelector\('\.rv-drawer-close'\)\?\.addEventListener\('click'/);
});

test('drawer state synchronizes visibility, pointer access and accessibility', () => {
  assert.match(shell, /menu\.classList\.toggle\('hidden',menuHidden\)/);
  assert.match(shell, /menu\.style\.pointerEvents=menuHidden\?'none':'auto'/);
  assert.match(shell, /setA11y\(menu,menuHidden\)/);
  assert.match(shell, /setA11y\(backdrop,!opened\)/);
});


test('Zero Floating speedometer samples local state without a 2-second DOM polling loop', () => {
  const block = html.match(/<script id="ritelai-owner-zero-v18">([\s\S]*?)<\/script>/)?.[1] ?? '';
  assert.ok(block, 'owner speedometer script exists');
  assert.match(block, /setInterval\(tick,5000\)/);
  assert.doesNotMatch(block, /setInterval\(tick,2000\)/);
  assert.ok(block.includes('Date.now()-(window.__ozfV18LastRefreshAt||0)>30000'));
});


test('market bias and speedometer retain directional reference when candles are stale without enabling live methods', () => {
  const biasStart = html.indexOf('function updateOwnerAutoBias');
  const bias = html.slice(biasStart, biasStart + 14000);
  assert.match(bias, /referenceRows=rows\.filter\(x=>\(x\.status==='ok'\|\|x\.status==='stale'\)/);
  assert.match(bias, /const tfScores=referenceRows\.map/);
  assert.match(bias, /weighted\.valid_timeframes\)>0/);
  const gaugeStart = html.indexOf('<script id="ritelai-owner-zero-v18">');
  const gaugeEnd = html.indexOf('</script>', gaugeStart);
  const gauge = html.slice(gaugeStart, gaugeEnd);
  assert.match(gauge, /r\?\.status==='ok'\|\|r\?\.status==='stale'/);
  assert.match(gauge, /const liveRows=validRows\.filter\(r=>r\.status==='ok'\)/);
  assert.match(gauge, /const methods=liveRows\.filter/);
  assert.match(gauge, /REFERENSI TERTUNDA/);
});


test('Owner method results group timeframes into accessible disclosures', () => {
  const start = html.indexOf('function renderMethods()');
  const end = html.indexOf('window.__ritelaiRenderSignals=render', start);
  const renderer = html.slice(start, end);
  assert.match(renderer, /<details class="rv-method-tf" data-method-tf-key=/);
  assert.match(renderer, /<summary class="rv-method-tf-summary">/);
  assert.match(renderer, /rv-method-tf-content/);
  assert.match(renderer, /openTimeframes=new Set\(Array\.from\(host\.querySelectorAll\('details\[data-method-tf-key\]\[open\]'\)\)/);
  assert.match(renderer, /node\.open=true/);
  assert.match(html, /#rvMethodResults \.rv-method-tf\[open\]>.rv-method-tf-summary:after/);
  assert.match(html, /#rvMethodResults \.rv-method-tf\[open\]>.rv-method-tf-summary:after/);
});

test('timeframe grouping keeps method-level plan disclosures and live validation gates', () => {
  const start = html.indexOf('function renderMethods()');
  const end = html.indexOf('window.__ritelaiRenderSignals=render', start);
  const renderer = html.slice(start, end);
  assert.match(renderer, /details class="rv-method-plan"/);
  assert.match(renderer, /filter\(x=>x&&x\.status==='ok'&&Array\.isArray\(x\.confluence\?\.methods\)\)/);
  assert.match(renderer, /data-method-tf-key/);
  assert.match(renderer, /data-method-plan-key/);
});

test('market engine uses authenticated fresh MT5 OHLC as a multi-timeframe fallback', async () => {
  const engine = readFileSync(new URL('../supabase/functions/market-engine/index.ts', import.meta.url), 'utf8');
  assert.match(engine, /const mt5=async\(\)=>\{const result=await getBrokerBars\(admin,userId,symbol,label,interval\)/);
  assert.match(engine, /const providers=\[primary,yahoo,\.\.\.\(symbol==="BTCUSD"\?\[binance\]:\[\]\),mt5\]/);\n  assert.match(engine, /const value=await providers\[i\]\(\)/);\n  assert.match(engine, /if\(value\.bars\.length>=30&&fresh\)\{bars=value\.bars;feedSource=value\.source;break;\}/);
  assert.match(engine, /mt5_error:mt5FallbackError/);
  assert.match(engine, /\.eq\("user_id",userId\).*\.eq\("enabled",true\)/s);
});

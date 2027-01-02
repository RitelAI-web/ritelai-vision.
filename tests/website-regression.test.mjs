import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';

const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const quickService = fs.readFileSync(new URL('../supabase/functions/quick-service/index.ts', import.meta.url), 'utf8');
const newsPush = fs.readFileSync(new URL('../supabase/functions/news-push/index.ts', import.meta.url), 'utf8');
const supabaseDeploy = fs.readFileSync(new URL('../.github/workflows/supabase-deploy.yml', import.meta.url), 'utf8');
const backendDeploy = fs.readFileSync(new URL('../.github/workflows/deploy-backend.yml', import.meta.url), 'utf8');


test('quick-service browser calls pass the active Supabase bearer token', () => {
  assert.match(html, /functions\.invoke\('quick-service',\{headers:\{Authorization:'Bearer '\+session\.access_token\},body:\{action:'market_calendar'\}\}\)/);
  assert.match(html, /functions\.invoke\('quick-service',\{headers:\{Authorization:'Bearer '\+session\.access_token\},body:\{action:'check_news_access'\}\}\)/);
  assert.match(html, /functions\.invoke\('quick-service',\{headers:\{Authorization:'Bearer '\+session\.access_token\},body:\{action:'check_smc_access'\}\}\)/);
});

test('SMC analysis step controls use one delegated click handler', () => {
  const handlers = html.match(/document\.addEventListener\('click',e=>\{const b=e\.target\.closest\('#smcSteps \[data-step\]'\)/g) || [];
  assert.equal(handlers.length, 1, 'SMC step click handler must not be registered twice');
  assert.match(html, /function selectSMCAnalysisStep\(n\)/);
  assert.match(html, /if\(b\)selectSMCAnalysisStep\(b\.dataset\.step\)/);
});

test('modal open/close handlers tolerate missing modal targets', () => {
  assert.match(html, /function openModal\(id\)\{const m=document\.getElementById\(id\);if\(!m\)\{console\.warn\('Modal tidak ditemukan:',id\);return false;\}/);
  assert.match(html, /function closeModal\(id\)\{const m=document\.getElementById\(id\);if\(!m\)\{console\.warn\('Modal tidak ditemukan:',id\);return false;\}/);
});

test('website shell and mobile navigation remain present', () => {
  assert.match(html, /\.rv-native-bottom\{display:grid!important/);
  assert.match(html, /grid-template-columns:repeat\(6,minmax\(0,1fr\)\)/);

  assert.match(html, /<html lang="id">/i);
  assert.match(html, /name="viewport"/i);
  assert.match(html, /rv-native-bottom/);
  assert.match(html, /data-rv-nav="market"/);
  assert.doesNotMatch(html, /data-rv-nav="menu"/); // Menu is intentionally in the header drawer, not the bottom bar.
  assert.match(html, /data-tab="news" onclick="showTab\('news',this\)"/);
});

test('official 2027 JOLTS releases are scheduled with verified DST-aware UTC times and medium impact', () => {
  const expected = [
    ['2027-01-05','2027-01-05T15:00:00.000Z'],
    ['2027-02-02','2027-02-02T15:00:00.000Z'],
    ['2027-03-09','2027-03-09T15:00:00.000Z'],
    ['2027-03-30','2027-03-30T14:00:00.000Z'],
    ['2027-05-04','2027-05-04T14:00:00.000Z'],
    ['2027-06-02','2027-06-02T14:00:00.000Z'],
    ['2027-06-29','2027-06-29T14:00:00.000Z'],
    ['2027-08-03','2027-08-03T14:00:00.000Z'],
    ['2027-08-31','2027-08-31T14:00:00.000Z'],
    ['2027-10-05','2027-10-05T14:00:00.000Z'],
    ['2027-11-02','2027-11-02T14:00:00.000Z'],
    ['2027-12-01','2027-12-01T15:00:00.000Z']
  ];
  for (const [date, time] of expected) {
    const row = quickService.split('\n').find(line => line.includes('official-jolts-' + date));
    assert.ok(row, 'Missing official JOLTS release: ' + date);
    assert.ok(row.includes(time), 'Incorrect UTC release time for JOLTS ' + date);
    assert.match(row, /"importance":"medium"/);
  }
  assert.match(quickService, /if \(\["medium", "med", "medium impact", "2", "2\.0", "moderate", "orange", "kuning"\]\.includes\(raw\) \|\| Number\(raw\) === 2\) return "medium";/);
  // Each official JOLTS row above is independently checked for its medium-impact label.
});

test('official 2027 macro calendar includes all scheduled FOMC and missing BEA releases', () => {
  for (const date of ['2027-01-27','2027-03-17','2027-04-28','2027-06-09','2027-07-28','2027-09-15','2027-11-17']) {
    assert.ok(quickService.includes('official-fomc-' + date), 'Missing FOMC release: ' + date);
  }
  assert.ok(!quickService.includes('official-fomc-2027-10-27'), 'October 2027 is strategy-only, not a rate decision');
  for (const id of [
    'official-gdp-2027-01-28','official-pce-2027-01-28',
    'official-gdp-2027-02-25','official-pce-2027-02-25',
    'official-gdp-2027-03-31','official-pce-2027-03-31',
    'official-gdp-2027-11-24','official-pce-2027-11-24'
  ]) assert.ok(quickService.includes(id), 'Missing BEA release: ' + id);
});

test('quick-service has one deployment owner to prevent overlapping Edge Function deploys', () => {
    assert.match(backendDeploy, /supabase functions deploy quick-service/);
  assert.doesNotMatch(supabaseDeploy, /supabase functions deploy quick-service/);
  assert.doesNotMatch(supabaseDeploy, /supabase\/functions\/quick-service/);
});

test('market quote parsing preserves the compatible provider contract', () => {
  assert.match(quickService, /const quoteTime = data\?\.timestamp \?\? data\?\.lastQuoteAt \?\? null/);
  assert.match(quickService, /const ageSeconds = Number\(data\?\.quoteAgeSeconds\)/);
  assert.match(quickService, /Boolean\(data\?\.stale\) \|\| \(Number\.isFinite\(ageSeconds\) && ageSeconds > 300\)/);
  assert.match(quickService, /data\?\.mid/);
  assert.match(quickService, /data\?\.price/);
  assert.match(quickService, /data\?\.bid/);
  assert.match(quickService, /data\?\.ask/);
  assert.doesNotMatch(quickService, /!Number\.isFinite\(parsedTime\) \|\| parsedTime <= 0/);
});

test('dashboard labels measured timeframe confluence rather than entry win probability', () => {
  assert.match(html, /BIAS CONFLUENCE/);
  assert.doesNotMatch(html, /ENTRY CONFIDENCE/);
  assert.ok(html.includes("mirror('rvDashConfidence','ownerAutoBiasPercent'"));
  assert.match(html, /KEKUATAN KONFLUENSI TF/);
});

test('core trading and account feature surfaces remain in the website bundle', () => {
  const required = [
    'multi-timeframe', 'XAUUSD', 'BTCUSD', 'TradingView',
    'Parabolic SAR', 'EMA', 'order block', 'FVG', 'BOS', 'CHOCH',
    'liquidity', 'supply', 'demand', 'Zero Floating',
    'economicCalendar', 'journal', 'history', 'simulator',
    'risk', 'plansModal', 'payment', 'admin', 'Supabase'
  ];
  const missing = required.filter(marker => !html.toLowerCase().includes(marker.toLowerCase()));
  assert.deepEqual(missing, [], `Missing feature markers: ${missing.join(', ')}`);
});

test('every declared workspace tab has a corresponding panel', () => {
  const tabs = new Set([...html.matchAll(/data-tab=["']([^"']+)["']/g)].map(match => match[1]));
  const panels = new Set([...html.matchAll(/id=["']tab-([^"']+)["']/g)].map(match => match[1]));
  const dynamicPanels = ['bias','smc','methods','zero-floating'].filter(name =>
    html.includes("makePanel('tab-" + name + "'") || html.includes("add('tab-" + name + "'")
  );
  const missing = [...tabs].filter(tab => !panels.has(tab) && !dynamicPanels.includes(tab));
  assert.deepEqual(missing, [], `Tabs without static or dynamically-created panels: ${missing.join(', ')}`);
  assert.ok(tabs.size >= 8, `Unexpectedly few workspace tabs: ${tabs.size}`);
});

test('market technical engine modules are cache-busted together after indicator fixes', () => {
  assert.ok(html.includes('src="./src/market/boot.mjs?v=20270102-42"'));
  const boot = fs.readFileSync(new URL('../src/market/boot.mjs', import.meta.url), 'utf8');
  assert.ok(boot.includes("technical-engine.mjs?v=20270102-41"));
  assert.ok(boot.includes("version:'1.1.0'"));
});

test('all non-empty inline JavaScript blocks parse', () => {
  const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)]
    .filter(([, attrs, code]) => !/\bsrc\s*=/.test(attrs) && code.trim().length > 0);
  assert.ok(scripts.length > 0, 'No inline application scripts found');
  for (let index = 0; index < scripts.length; index++) {
    const [, , code] = scripts[index];
    const result = spawnSync(process.execPath, ['--check', '-'], {
      input: code, encoding: 'utf8', maxBuffer: 2 * 1024 * 1024
    });
    assert.equal(result.status, 0, `Inline script ${index + 1} syntax error: ${result.stderr || result.stdout}`);
  }
});

test('Android adaptive icon generation writes into Capacitor canonical density folders without duplicate qualifiers', () => {
  const generator = fs.readFileSync(new URL('../scripts/fix-android-launcher-foreground.mjs', import.meta.url), 'utf8');
  assert.ok(generator.includes('await fs.mkdir(`android/app/src/main/res/mipmap-${density}`, { recursive: true });'));
  assert.ok(generator.includes('const target = `android/app/src/main/res/mipmap-${density}/ic_launcher_foreground.png`;'));
  assert.ok(!generator.includes('mipmap-${density}-v4'));
  assert.ok(generator.includes('await sharp(source).resize(size, size, { fit: \'contain\' }).png().toFile(target);'));
  assert.ok(!generator.includes('await fs.access(target)'));
});

test('premium orbital brand identity is present in the actual website source', () => {
  assert.match(html, /aria-label="Logo geometris RitelAI Chart Vision"/);
  assert.match(html, /--rv-accent:#54e6dc/);
  assert.match(html, /reference-inspired professional trading terminal/);
  assert.match(html, /#workspaceLauncher/);
  assert.match(html, /#workspaceLauncher button/);
  assert.match(html, /class="rv-brand-mark/);
  assert.match(html, /rel="icon" type="image\/svg\+xml"/);
});

test('owner XAUUSD strategy and news workspaces stay behind owner-role visibility', () => {
  assert.match(html, /id="ownerRlmFramework" class="hidden/);
  assert.match(html, /id="xauMethodLibrary" class="hidden/);
  assert.match(html, /id="ownerNewsIntelligence" class="hidden/);
  assert.match(html, /\['ownerRlmFramework','xauMethodLibrary','ownerNewsIntelligence'\]/);
  assert.match(html, /isOwnerRole\(currentRole\)/);
  assert.match(html, /ALUR KONFLUENSI · XAUUSD/);
  assert.match(html, /PRE-RELEASE → ACTUAL → REVIEW/);
});

test('fixed mobile navigation handlers are exported from the app closure', () => {
  assert.match(html, /function showTab\(/);
  assert.match(html, /function openWorkspaceSection\(/);
  assert.match(html, /function openWorkspaceTab\(/);
  assert.match(html, /window\.ritelaiQuickAccess\s*=\s*async function/);
  for (const key of ['market','journal','news','analyze']) {
    assert.match(html, new RegExp("data-rv-quick=\"" + key + "\""));
    assert.match(html, new RegExp("window\\.ritelaiQuickAccess\\('" + key + "'\\)"));
  }
  assert.match(html, /onclick="window\.ritelMobileNavigate\('analyze',event\)"/);
  for (const destination of ['home','market','analyze']) {
    assert.match(html, new RegExp("window\\.ritelMobileNavigate\\('" + destination + "',event\\)"));
  }
  assert.doesNotMatch(html, /data-rv-nav="menu"/);
  assert.match(html, /id="navMenuToggle"[^>]*onclick="window\.toggleMainNav\(\)"/);
  assert.match(html, /window\.ritelMobileNavigate\s*=\s*async function/);
  assert.match(html, /Target navigasi .* tidak ditemukan/);
  assert.match(html, /destination==='news'\?'inbox'/);
});

test('mobile navigation routes to existing panels and guards missing targets', () => {
  assert.match(html, /destination==='market'\?'analyze':destination/);
  assert.match(html, /document\.getElementById\('tab-market'\)/);
  assert.match(html, /openModal\('accountModal'\)/);
  assert.match(html, /document\.getElementById\('tab-'\+tab\)/);
  assert.match(html, /button\.setAttribute\('aria-busy','true'\)/);
  assert.match(html, /button\.removeAttribute\('aria-busy'\)/);
});

test('manual market chart selection cannot bypass the WIB instrument priority', () => {
  assert.match(html, /function ritelScheduledSymbol\(at=new Date\(\)\)[\s\S]*?timeZone:'Asia\/Jakarta'[\s\S]*?return weekday==='Sat'\|\|weekday==='Sun'\?'BTCUSD':'XAUUSD'/);
  assert.match(html, /function setMarketChartSymbol\(symbol\)\{[\s\S]*?const scheduled=ritelScheduledSymbol\(\);[\s\S]*?if\(symbol!==scheduled\)[\s\S]*?ritelSetInstrumentEverywhere\(symbol\);/);
});

test('interactive controls do not declare empty inline click handlers', () => {
  const emptyHandlers = [...html.matchAll(/onclick\s*=\s*["']\s*["']/gi)];
  assert.equal(emptyHandlers.length, 0, 'Found empty onclick handler(s)');
});

test('Tratio-inspired trading tools use explicit broker inputs and verified journal records', () => {
  assert.match(html, /id="tab-tools" class="panel"/);
  assert.match(html, /data-tab="tools"/);
  assert.match(html, /id="rtLotPipValue"/);
  assert.match(html, /id="rtRrResult"/);
  assert.match(html, /id="rtPipResult"/);
  assert.match(html, /loadTratioParityStats/);
  assert.match(html, /from\('trade_journal'\)\.select\('status,pnl_amount,opened_at,closed_at'\)/);
  assert.match(html, /\.eq\('user_id',session\.user\.id\)/);
  assert.match(html, /const decided=filtered\.filter\(x=>Number\(x\.pnl_amount\)!==0\)/);
  assert.match(html, /winRate=decided\.length\?/);
  assert.match(html, /status\|\|''\)\.toUpperCase\(\)==='CLOSED'/);
  assert.match(html, /Tidak ada angka contoh yang ditampilkan/);
});

test('journal statistics date ranges exclude invalid and future close timestamps', () => {
  assert.match(html, /const timestamp=Date\.parse\(date\);if\(!Number\.isFinite\(timestamp\)\)return false/);
  assert.match(html, /const age=now-timestamp;return age>=0&&age<=Number\(range\)\*86400000/);
});

test('all workspace panels receive readable light surfaces without altering chart embeds', () => {
  assert.match(html, /id="ritelai-all-workspace-contrast-v17"/);
  assert.match(html, /html body main \.panel\{color:#172b43!important\}/);
  assert.match(html, /\[class\*="bg-slate-950"\].*background:#f3f7fb/s);
  assert.match(html, /input,select,textarea\)\{background:#fff!important;color:#172b43!important/);
  assert.match(html, /prefers-reduced-motion:reduce/);
});


test('legacy history cleanup never deletes an unverified parent container',()=>{
  const start=html.indexOf('<script id="ritelai-remove-separate-virtual-history-v3">');
  const end=html.indexOf('</script>',start);
  assert.ok(start>=0&&end>start,'Legacy history cleanup script remains available');
  const cleanup=html.slice(start,end);
  assert.match(cleanup,/hasOutcome&&isCard/);
  assert.match(cleanup,/preserve it/);
  assert.doesNotMatch(cleanup,/if\(parent&&parent!==document\.body\)parent\.remove\(\)/);
});

test('owner entry plan enforces the configured 50-pip stop distance instead of only a percentage cap',()=>{assert.match(html,/const maxStopDistance=\(symbol\)=>\{const p=pipSizeForSymbol\(symbol\);return p\?50\*p:null;\}/);assert.match(html,/if\(!maxRisk\|\|risk>maxRisk\|\|risk\/Math\.max\(entryMid,Number\.EPSILON\)>\.02\)/);assert.match(html,/jarak SL '\+\(risk\/pip\)\.toFixed\(1\)\+' pip melebihi batas 50 pip/);});

test('Zero Floating FRESH entries reject missing, stale, and future-dated live validations',()=>{assert.match(html,/freshValidatedAt=Date\.parse\(s\.validated_at\|\|s\.fresh_at\|\|''\)/);assert.match(html,/freshAge>=0&&freshAge<600000/);assert.match(html,/fresh_feed_status\|\|''\)\.toUpperCase\(\)==='LIVE'/);});

test('owner live workbench uses the canonical owner-role guard',()=>{assert.match(html,/const owner=typeof window\.isOwnerRole==='function'&&window\.isOwnerRole\(role\);/);});

test('owner live gauge refuses stale or cross-instrument snapshots',()=>{
  assert.match(html,/window\.lastSMCInstrument=symbol/);
  assert.match(html,/const selected=String\(window\.ritelMarketSymbol\|\|window\.lastSMCInstrument\|\|''\)\.toUpperCase\(\)/);
  assert.match(html,/dataSymbol===selected&&ageMs>=-60000&&ageMs<=300000/);
  assert.match(html,/WAIT · Snapshot /);
  assert.match(html,/LIVE · '\+validRows\.length\+'\/'\+rows\.length\+' TF VALID/);
});
test('Zero Floating history preserves unrecognized outcome cards in a review group',()=>{
  assert.match(html,/key:'REVIEW',title:'PERLU REVIEW'/);
  assert.match(html,/Status hasil belum dikenali; kartu dipertahankan/);
  assert.match(html,/if\(b\)b\.items\.push\(card\);else buckets\.find\(x=>x\.g\.key==='REVIEW'\)\.items\.push\(card\)/);
  assert.match(html,/host\.replaceChildren\(frag\);host\.dataset\.v19Arranged='1'/);
});


test('owner-only visibility refreshes on auth role changes without recurring DOM polling',()=>{
  assert.match(html,/window\.addEventListener\('ritelai:role-change',apply\)/);
  assert.match(html,/window\.dispatchEvent\(new Event\('ritelai:role-change'\)\)/);
  assert.doesNotMatch(html,/setInterval\(apply,1500\)/);
});

test('Zero Floating countdown matches the actual automatic scan cadence',()=>{
  assert.match(html,/window\.__ozfNextScanAt=Date\.now\(\)\+30000/);
  assert.match(html,/ownerVirtualScanTimer=setInterval\(\(\)=>\{if\(!document\.hidden\)runOwnerVirtualScan\(false\);\},30000\)/);
  assert.doesNotMatch(html,/window\.__ozfNextScanAt=Date\.now\(\)\+10000/);
});

test('Zero Floating outcome dashboard updates without recurring DOM polling',()=>{
  const start=html.indexOf('<script id="ritelai-outcome-dashboard-v21">');
  const end=html.indexOf('</script>',start);
  assert.ok(start>=0&&end>start,'Outcome dashboard script remains present');
  const script=html.slice(start,end);
  assert.match(script,/new MutationObserver\(\(\)=>mount\(\)\)/);
  assert.match(script,/observer\.observe\(host,\{childList:true,subtree:true,characterData:true\}\)/);
  assert.match(script,/observer\.observe\(validHost,\{childList:true,subtree:true,characterData:true\}\)/);
  assert.match(script,/__ritelaiOutcomeDashboardObserverV21/);
  assert.doesNotMatch(script,/setInterval\(mount,2500\)/);
  assert.match(script,/btn\.setAttribute\('aria-expanded',String\(details\.open\)\)/);
});


test('owner-exclusive feature gates refresh on the shared auth role-change event',()=>{
  const start=html.indexOf('<script id="ritelai-owner-exclusive-access-v23">');
  const end=html.indexOf('</script>',start);
  assert.ok(start>=0&&end>start,'Owner-exclusive access controller remains present');
  const gate=html.slice(start,end);
  assert.match(gate,/window\.addEventListener\('ritelai:role-change',gate\)/);
  assert.match(html,/window\.dispatchEvent\(new Event\('ritelai:role-change'\)\)/);
});

test('Zero Floating outcome dashboard exposes separate WIN, LOSS, VOID and OPEN counts',()=>{
  const start=html.indexOf('<script id="ritelai-outcome-dashboard-v21">');
  const end=html.indexOf('</script>',start);
  assert.ok(start>=0&&end>start,'Outcome dashboard script remains present');
  const script=html.slice(start,end);
  for(const marker of ['data-open-outcome="WIN"','data-open-outcome="LOSS"','data-open-outcome="VOID"','data-open-outcome="VALID"','rvCountVoid']) assert.ok(script.includes(marker),'Missing outcome dashboard marker: '+marker);
  assert.match(script,/if\(key==='VOID'\)voids=count/);
  assert.match(script,/voids=cards\.filter/);
  assert.match(script,/\$\('rvCountVoid'\)\.textContent=String\(voids\)/);
  assert.match(html,/grid-template-columns:repeat\(4,minmax\(0,1fr\)\)/);
});

test('Zero Floating outcome summary stays visible when the history accordion is collapsed',()=>{
  const start=html.indexOf('<script id="ritelai-outcome-dashboard-v21">');
  const end=html.indexOf('</script>',start);
  assert.ok(start>=0&&end>start,'Outcome dashboard script remains present');
  const script=html.slice(start,end);
  assert.match(script,/const historyDetails=host\.closest\('details'\)/);
  assert.match(script,/const dashboardParent=historyDetails\?\.parentElement\|\|host\.parentNode/);
  assert.match(script,/dashboardParent\.insertBefore\(dash,historyDetails\)/);
});

test('News calendar normalizes provider actual/forecast aliases and never overwrites provider release timestamps',()=>{
  assert.match(html,/function ritelCanonicalNewsEvent\(e\)\{[\s\S]*?e\.release_time/);
  assert.match(html,/const actual=pick\(e\.actual,e\.actualValue,e\.actual_value,e\.actual_result,e\.actualResult,e\.result\)/);
  assert.match(html,/const forecast=pick\(e\.forecast,e\.forecastValue,e\.forecast_value,e\.consensus,e\.consensus_value\)/);
  const canonical=html.slice(html.indexOf('function ritelCanonicalNewsEvent(e){'),html.indexOf('function renderNextNewsReminder(){'));
  assert.doesNotMatch(canonical,/2026-12-10T02:00:00|2026-12-10T02:30:00/);
  assert.match(html,/actual\?\?e\.actualValue\?\?e\.actual_value\?\?e\.actual_result/);
  assert.match(html,/forecast\?\?e\.forecastValue\?\?e\.forecast_value\?\?e\.consensus/);
});

test('macro release archive passes normalized provider actual fields into the news card',()=>{
  assert.match(html,/const normalized=ritelCanonicalNewsEvent\(\{\.\.\.r,time:r\.date\|\|r\.time\|\|r\.event_time\}\)/);
  assert.match(html,/const actualRaw=event\?\.actual\?\?event\?\.actualValue\?\?event\?\.actual_value\?\?event\?\.actual_result/);
});

test('NFP actual panel uses verified calendar history and does not inject fixed sample outcomes',()=>{
  const start=html.indexOf('function ritelRenderNfpDecision(){');
  const end=html.indexOf('function ritelRenderMacroPrepDecisions(){',start);
  assert.ok(start>=0&&end>start,'NFP decision panel remains available');
  const fn=html.slice(start,end);
  assert.match(fn,/\.\.\.\(Array\.isArray\(ritelMacroPastReleases\)\?ritelMacroPastReleases:\[\]\)/);
  assert.match(fn,/const hasActual=actual!==null&&actual!==undefined/);
  assert.match(fn,/RILIS LEWAT · ACTUAL BELUM DITERIMA/);
  assert.doesNotMatch(fn,/\+86K–90K|\+165K|Bullish bersyarat/);
  assert.match(html,/renderEconomicCalendar\(\);ritelRenderNfpDecision\(\);ritelRenderMacroPrepDecisions\(\)/);
});

test('news actual refresh is visibility-gated and rate-limited to five minutes',()=>{
  assert.match(html,/__ritelNewsActualRefreshTimer=setInterval\([\s\S]*?if\(document\.hidden\)return/);
  assert.match(html,/newsVisible\|\|ownerNewsVisible\)loadEconomicCalendar\(true\)/);
  assert.match(html,/\},300000\)/);
});

test('official 2027 BLS schedule links resolve to the published calendar index',()=>{
  assert.match(quickService,/https:\/\/www\.bls\.gov\/schedule\/2027\//);
  assert.doesNotMatch(quickService,/https:\/\/www\.bls\.gov\/schedule\/2027\/home\.htm/);
});

test('calendar backend preserves alternate official actual fields through event and archive normalization',()=>{
  assert.match(quickService,/event\.actual_result/);
  assert.match(quickService,/event\.actualResult/);
  assert.match(quickService,/event\.result/);
  assert.match(quickService,/old\.actual_result/);
  assert.match(quickService,/preferred\.actual_result/);
});
test('Owner actual push accepts late feed updates for 48 hours and alternate actual aliases',()=>{
  assert.match(newsPush,/t>=now-48\*60\*60\*1000/);
  assert.match(newsPush,/e\.actual_result/);
  assert.match(newsPush,/e\.actualResult/);
  assert.match(newsPush,/e\.actual_value_formatted/);
  assert.match(newsPush,/ownerSubs/);
});
test('backend deployment workflow deploys quick-service on calendar backend changes',()=>{
  assert.match(backendDeploy,/supabase\/functions\/\*\*/);
  assert.match(backendDeploy,/supabase functions deploy quick-service/);
  assert.doesNotMatch(supabaseDeploy,/supabase functions deploy quick-service/);
});

test('calendar backend preserves alternate provider actual values in upcoming and historical event normalization',()=>{
  assert.match(quickService,/event\.actual_result/);
  assert.match(quickService,/event\.actualResult/);
  assert.match(quickService,/event\.result/);
  assert.match(quickService,/old\.actual_result/);
  assert.match(quickService,/preferred\.actual_result/);
});
test('Owner actual push accepts delayed official actual updates and provider field aliases',()=>{
  assert.match(newsPush,/t>=now-48\*60\*60\*1000/);
  assert.match(newsPush,/e\.actual_result/);
  assert.match(newsPush,/e\.actualResult/);
  assert.match(newsPush,/e\.actual_value_formatted/);
  assert.match(newsPush,/ownerSubs/);
});
test('news deployment workflow only deploys news services',()=>{
  assert.match(supabaseDeploy,/supabase functions deploy news-history/);
  assert.match(supabaseDeploy,/supabase functions deploy news-push/);
  assert.doesNotMatch(supabaseDeploy,/quick-service/);
});

test('Owner macro reminders include one-minute and on-time windows without requiring future-only events',()=>{
  assert.match(newsPush,/\{name:"tepat waktu",min:-0\.99,max:0\.01\}/);
  assert.match(newsPush,/\{name:"1 menit",min:0\.01,max:1\}/);
  assert.match(newsPush,/t>now-60000&&impact==="high"/);
  assert.match(newsPush,/All scheduled reminders are Owner-only/);
});

test('official 2027 BLS macro schedule keeps verified release dates and DST-aware UTC times',()=>{
  const expected=[
    ['official-nfp-2027-01-08','2027-01-08T13:30:00.000Z'],
    ['official-cpi-2027-01-13','2027-01-13T13:30:00.000Z'],
    ['official-ppi-2027-01-14','2027-01-14T13:30:00.000Z'],
    ['official-nfp-2027-02-05','2027-02-05T13:30:00.000Z'],
    ['official-cpi-2027-02-11','2027-02-11T13:30:00.000Z'],
    ['official-ppi-2027-02-12','2027-02-12T13:30:00.000Z'],
    ['official-nfp-2027-03-05','2027-03-05T13:30:00.000Z'],
    ['official-cpi-2027-03-10','2027-03-10T13:30:00.000Z'],
    ['official-ppi-2027-03-12','2027-03-12T13:30:00.000Z'],
    ['official-nfp-2027-04-02','2027-04-02T12:30:00.000Z'],
    ['official-cpi-2027-04-13','2027-04-13T12:30:00.000Z'],
    ['official-ppi-2027-04-14','2027-04-14T12:30:00.000Z']
  ];
  for(const [id,time] of expected){
    assert.ok(quickService.includes(id),`Missing official BLS event: ${id}`);
    assert.ok(quickService.includes(time),`Incorrect UTC release time for ${id}`);
  }
  const officialRows=quickService.split("\n").filter(line=>/id":"official-(?:nfp|cpi|ppi)-2027-/.test(line));
  assert.ok(officialRows.length>=30,"Official 2027 BLS release rows remain present across the published schedule");
  for(const row of officialRows){
    assert.doesNotMatch(row,/"(?:actual|forecast|previous|revisedPrevious)"\s*:/,
      "Official schedule rows must not fabricate release results or consensus values");
  }
});

test('calendar merge canonicalizes provider aliases while keeping distinct core releases separate',()=>{
  assert.match(quickService,/function calendarEventIdentity\(event: AnyRecord\): string/);
  assert.match(quickService,/family = "gdp"/);
  assert.match(quickService,/family = "cpi"/);
  assert.match(quickService,/family = "ppi"/);
  assert.match(quickService,/family = "pce"/);
  assert.match(quickService,/family = "fomc"/);
  assert.match(quickService,/family = "nfp"/);
  assert.match(quickService,/\["cpi", "ppi", "pce"\]\.includes\(family\)/);
  assert.match(quickService,/const releaseKey = Number\.isFinite\(timestamp\)/);
  assert.match(quickService,/stableId != null && String\(stableId\)\.trim\(\)/);
  assert.ok(quickService.includes('"unkeyed:" + merged.size'));
  assert.ok(quickService.includes('const key = identity + "|" + releaseKey'));
  assert.match(quickService,/actual: preferred\.actual \?\?/);
  assert.match(quickService,/forecast: preferred\.forecast \?\?/);
});

test('calendar merge recognizes common provider NFP employment-change aliases without broadening unemployment or wage events',()=>{
  assert.match(quickService,/employment situation\|non\.\?farm employment change\|change in non\.\?farm payrolls/);
  assert.match(quickService,/else family = name/);
  assert.match(quickService,/exact release instant/);
});


test('calendar events without release timestamps do not collapse into a shared invalid-time bucket',()=>{
  assert.match(quickService,/const stableId = event\.id \?\? event\.event_id \?\? event\.release_id \?\? null/);
  assert.doesNotMatch(quickService,/const stableId = [^;]*series_code/);
  assert.match(quickService,/unkeyed:" \+ merged\.size/);
  assert.doesNotMatch(quickService,/timestamp : "invalid"/);
});

test('appended workspace styles and scripts remain inside the single HTML document',()=>{
  assert.equal(html.split('</body>').length-1,1,'The document must have exactly one body closing tag');
  assert.equal(html.split('</html>').length-1,1,'The document must have exactly one html closing tag');
  const bodyEnd=html.lastIndexOf('</body>');
  const htmlEnd=html.lastIndexOf('</html>');
  assert.ok(bodyEnd>html.lastIndexOf('<script'),'All runtime scripts must be inside body');
  assert.ok(bodyEnd>html.lastIndexOf('<style'),'All workspace styles must be inside body');
  assert.ok(htmlEnd>bodyEnd,'html must close after body');
  assert.equal(html.slice(htmlEnd+'</html>'.length).trim(),'','No markup may appear after the document closes');
  assert.match(html.slice(0,bodyEnd),/ritelai-owner-exclusive-access-v23/,'Owner-only access guard remains inside the document');
});

test('Live Method Engine renders every timeframe as WAIT when its candle data is not validated',()=>{
  assert.match(html,/const missingTf=order\.filter\(tf=>!rows\.some\(row=>String\(row\.timeframe\)\.toUpperCase\(\)===tf&&row\.status==='ok'&&Array\.isArray\(row\.confluence\?\.methods\)\)/);
  assert.match(html,/WAIT · data timeframe belum tervalidasi/);
  assert.match(html,/seluruh timeframe ditampilkan WAIT sampai candle tervalidasi/);
  assert.match(html,/\}\)\.join\(''\)\+missingTf/);
});


test('SMC technical snapshot fails closed when provider source, receive timestamp or market state is missing',()=>{
  const start=html.indexOf("const analysis=window.RitelAIMarketEngine.analyzeMarket({candles:engineCandles");
  assert.ok(start>=0,'SMC chart must use the shared market engine');
  const call=html.slice(start,html.indexOf(');',start)+2);
  assert.match(call,/source:chartData\.source/);
  assert.match(call,/receivedAt:Date\.parse\(chartData\.generated_at\)/);
  assert.match(call,/marketState:chartData\.broker_quote\?\.status/);
  assert.doesNotMatch(call,/\|\|'BiQuote'/);
  assert.doesNotMatch(call,/\|\|'OPEN'/);
  assert.doesNotMatch(call,/\|\|Date\.now\(\)/);
});

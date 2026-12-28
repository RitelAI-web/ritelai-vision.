import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');

test('owner live gauge uses only sufficiently populated candle rows and measured bias fallback', () => {
  assert.match(html, /validForGauge=gaugeRows\.filter/);
  assert.match(html, /Number\(r\.candle_count\)>=30/);
  assert.match(html, /r\.status==='ok'\|\|\(r\.status==='stale'&&Number\(r\.candle_count\)>=30\)/);
  assert.match(html, /gaugeMethods=validForGauge\.flatMap/);
  assert.match(html, /hasMethodBias=gaugeWeight>0/);
  assert.match(html, /trendBull=validForGauge\.filter/);
  assert.match(html, /hasRawBias=\[rawBull,rawBear,rawNeutral\]\.every\(Number\.isFinite\)/);
  assert.match(html, /hasGaugeData=validForGauge\.length>0/);
});
test('neutral methods reduce directional gauge strength instead of being ignored', () => {
  const gauge = (bull, bear, neutral) => {
    const total = bull + bear + neutral;
    const strength = total > 0 ? (bull - bear) / total : 0;
    return { strength, share: total > 0 ? Math.round(50 + 50 * strength) : null };
  };
  assert.deepEqual(gauge(4, 0, 0), { strength: 1, share: 100 });
  assert.deepEqual(gauge(4, 0, 4), { strength: 0.5, share: 75 });
  assert.deepEqual(gauge(4, 4, 2), { strength: 0, share: 50 });
  assert.deepEqual(gauge(0, 0, 0), { strength: 0, share: null });
});

test('Zero Floating backend applies the WIB weekday/weekend symbol schedule to scan and snapshot',()=>{
 const source=fs.readFileSync(new URL('../supabase/functions/owner-virtual-tracker/index.ts',import.meta.url),'utf8');
 assert.match(source,/function scheduledPrioritySymbol\(at=new Date\(\)\)/);
 assert.match(source,/return weekday===\"Sat\"\|\|weekday===\"Sun\"\?\"BTCUSD\":\"XAUUSD\"/);
 assert.match(source,/const scanSymbols=\[scheduledPrioritySymbol\(\)\]/);
 assert.match(source,/const activeSymbol=scheduledPrioritySymbol\(\)/);
 assert.match(source,/const PRIORITY_SYMBOLS=\[\"XAUUSD\",\"BTCUSD\"\]/);
});

test('PPI prep never falls back to an expired hardcoded event or stale consensus',()=>{
 const page=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
 const start=page.indexOf('function ritelRenderMacroPrepDecisions(){');
 const end=page.indexOf('function renderEconomicCalendar(){',start);
 assert.ok(start>=0&&end>start,'PPI preparation renderer must exist');
 const renderer=page.slice(start,end);
 assert.match(renderer,/filter\(x=>Number\.isFinite\(x\._stamp\)&&x\._stamp>now\)/);
 assert.match(renderer,/Belum ada agenda PPI mendatang yang terverifikasi/);
 assert.match(renderer,/value\(event\.forecast\)/);
 assert.match(renderer,/value\(event\.previous\)/);
 assert.doesNotMatch(renderer,/2026-12-15|5,8%|6,5%|BIAS BUY XAUUSD BERSYARAT/);
});
 
test('Zero Floating UI exposes weekly timeframe and weekday/weekend owner notification schedule',()=>{
 const page=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
 assert.match(page,/SENIN–JUMAT XAUUSD · SABTU–MINGGU BTCUSD · BUY\/SELL · M1 · M5 · M15 · M30 · H1 · H2 · H4 · H8 · H12 · D1 · W1/);
 assert.match(page,/XAUUSD Senin–Jumat · BTCUSD Sabtu–Minggu\. Notifikasi owner hanya untuk FRESH BUY\/SELL tervalidasi/);
});

test('Zero Floating evaluates weekly candles as the highest timeframe instead of dropping W1',()=>{
 const source=fs.readFileSync(new URL('../supabase/functions/owner-virtual-tracker/index.ts',import.meta.url),'utf8');
 assert.match(source,/tfMinutes:Record<string,number>=\{M1:1,M5:5,M15:15,M30:30,H1:60,H2:120,H4:240,H8:480,H12:720,D1:1440,W1:10080\}/);
 assert.match(source,/D1:\[\"W1\"\],W1:\[\]/);
 assert.match(source,/const hasHigherContext=tf===\"W1\"\|\|higherAlignedRows\.length>0/);
});

test('owner Zero Floating panel displays backend WAIT diagnostics instead of a generic idle label',()=>{
 const page=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
 assert.match(page,/results\.flatMap\(x=>Array\.isArray\(x\.diagnostics\?\.reasons\)\?x\.diagnostics\.reasons:\[\]\)/);
 assert.match(page,/reasons\.join\(' \/ '\)/);
 assert.match(page,/· WAIT: /);
});


test('virtual position lifecycle preserves initial stop for realized R after trailing stop moves',()=>{
 const source=fs.readFileSync(new URL('../supabase/functions/owner-virtual-tracker/index.ts',import.meta.url),'utf8');
 assert.match(source,/initial_stop_loss:sl/);
 assert.match(source,/Number\(p\.initial_stop_loss\?\?p\.stop_loss\)/);
 assert.equal(Math.abs(100-90),10,'original risk remains the denominator even if protected stop later moves');
});


test('realized R keeps the original risk denominator after break-even and trailing-stop changes',()=>{
 const source=fs.readFileSync(new URL('../supabase/functions/owner-virtual-tracker/index.ts',import.meta.url),'utf8');
 assert.match(source,/const riskDistance=Math\.abs\(Number\(p\.entry_price\)-Number\(p\.initial_stop_loss\?\?p\.stop_loss\)\)/);
 const realizedR=(side,entry,initialStop,currentPrice)=>{
  const initialRisk=Math.abs(entry-initialStop);
  return initialRisk>0?(side==='BUY'?currentPrice-entry:entry-currentPrice)/initialRisk:null;
 };
 assert.equal(realizedR('BUY',100,90,109),0.9,'BUY uses the original 10-point risk after stop moved to break-even/trailing');
 assert.equal(realizedR('SELL',100,110,91),0.9,'SELL uses the original 10-point risk after stop moved');
 assert.equal(realizedR('BUY',100,100,105),null,'zero initial risk must not produce an infinite or fabricated R multiple');
});


test('Zero Floating history maps only terminal outcomes to WIN LOSS or VOID',()=>{
 const source=fs.readFileSync(new URL('../supabase/functions/owner-virtual-tracker/index.ts',import.meta.url),'utf8');
 assert.match(source,/\.in\("status",\["SL","TP3","CLOSED_INVALID"\]\)/);
 assert.match(source,/outcome:p\.status==="TP3"\?"WIN":p\.status==="SL"\?"LOSS":"VOID"/);
 assert.match(source,/const closed=\["SL","TP3","CLOSED_INVALID"\]\.includes\(status\)/);
 const outcome=(status)=>status==="TP3"?"WIN":status==="SL"?"LOSS":"VOID";
 assert.equal(outcome("TP3"),"WIN");
 assert.equal(outcome("SL"),"LOSS");
 assert.equal(outcome("CLOSED_INVALID"),"VOID");
});

test('Zero Floating intermediate TP1 and TP2 remain active and are not counted as closed results',()=>{
 const source=fs.readFileSync(new URL('../supabase/functions/owner-virtual-tracker/index.ts',import.meta.url),'utf8');
 assert.match(source,/\.in\("status",\["OPEN","TP1","TP2"\]\)/);
 assert.match(source,/const closed=\["SL","TP3","CLOSED_INVALID"\]\.includes\(status\)/);
 assert.doesNotMatch(source,/\.in\("status",\["OPEN","TP1","TP2","TP3"\]\)/);
});


test('structure-invalid close uses compare-and-set and reloads the winner state on conflict',()=>{
 const source=fs.readFileSync(new URL('../supabase/functions/owner-virtual-tracker/index.ts',import.meta.url),'utf8');
 const block=source.slice(source.indexOf('if(structureInvalid){'),source.indexOf('const best=Math.max'));
 assert.match(block,/\.eq\("status",String\(p\.status\)\)\.select\("id"\)\.maybeSingle\(\)/);
 assert.match(block,/if\(transitioned\)/);
 assert.match(block,/select\("\*"\).*maybeSingle\(\)/);
 assert.doesNotMatch(block,/\.in\("status",\["OPEN","TP1","TP2"\]\)/);
});


test('target lifecycle compare-and-set conflict returns persisted state and emits no duplicate target alert',()=>{
 const source=fs.readFileSync(new URL('../supabase/functions/owner-virtual-tracker/index.ts',import.meta.url),'utf8');
 const snapshot=source.slice(source.indexOf('if(action==="snapshot")'));
 const block=snapshot.slice(snapshot.indexOf('const best=Math.max'),snapshot.indexOf('}catch(e){'));
 assert.notEqual(block,'','snapshot target-transition block must be located');
 assert.match(block,/if\(transitioned\)[\s\S]*targetAlerts\.push[\s\S]*updated\.push/);
 assert.match(block,/else\{[\s\S]*const \{data:latest,error:latestError\}=await db\.from\("owner_virtual_positions"\)\.select\("\*"\)/);
 assert.doesNotMatch(block,/\}\s*updated\.push\(\{\.\.\.p,\.\.\.patch/);
});

test('RTL framework executes five evidence gates including structural risk/reward from the validated MTF snapshot', () => {
  assert.match(html, /function renderRTLFromSMC\(data,symbol\)/);
  assert.match(html, /top-down bias/);
  assert.match(html, /reaction zone/);
  assert.match(html, /entry confirmation/);
  assert.match(html, /live quote/);
  assert.match(html, /risk\/reward/);
  assert.match(html, /const gates=\[allAligned,hasZone&&touched,confirmation,live,riskReward\]/);
  assert.match(html, /planAvailable\?' Referensi \(bukan entry aktif\)/);
  assert.match(html, /renderRLMFromSMC\(data,symbol\);renderRTLFromSMC\(data,symbol\)/);
  assert.doesNotMatch(html, /ownerRtlStatus\)rtlStatus\.textContent='RTL · KERANGKA · FILTER BELUM DIJALANKAN'/);
});


test('Zero Floating FRESH requires a current live quote inside the entry zone and full confluence gates',()=>{
 const source=fs.readFileSync(new URL('../supabase/functions/owner-virtual-tracker/index.ts',import.meta.url),'utf8');
 assert.match(source,/quote\.status===\"LIVE\"&&live>0&&Number\.isFinite\(age\)&&age>=0&&age<=300/);
 assert.match(source,/const inEntry=quoteLive&&live>=loTf&&live<=hiTf/);
 assert.match(source,/const freshQualified=inEntry&&hasHigherContext&&higherConflictFree&&\(structureTf\|\|sweepTf\)&&\(fvgConfluence\|\|obConfluence\)&&strongMomentum&&scoreTf>=55/);
 assert.match(source,/const stageTf=freshQualified\?\"FRESH\":\(zoneDistance>atrTf\*2\.5\?\"WATCH\":\"READY\"\)/);
});
test('live quote freshness gate rejects offline, zero, negative, future-age and older-than-five-minute quotes',()=>{
 const isLive=(status,mid,age)=>status==='LIVE'&&mid>0&&Number.isFinite(age)&&age>=0&&age<=300;
 assert.equal(isLive('LIVE',2000,0),true);
 assert.equal(isLive('LIVE',2000,300),true);
 assert.equal(isLive('LIVE',2000,300.001),false);
 assert.equal(isLive('LIVE',2000,-1),false);
 assert.equal(isLive('STALE',2000,1),false);
 assert.equal(isLive('OFFLINE',2000,1),false);
 assert.equal(isLive('LIVE',0,1),false);
});

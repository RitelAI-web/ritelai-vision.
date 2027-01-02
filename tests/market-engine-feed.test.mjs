import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('../supabase/functions/market-engine/index.ts', import.meta.url), 'utf8');

test('market feed accepts BiQuote array and nested data envelope shapes', () => {
  assert.match(source, /Array\.isArray\(data\?\.bars\)\?data\.bars/);
  assert.match(source, /Array\.isArray\(result\?\.bars\)\?result\.bars/);
  assert.match(source, /x\.openTime\?\?x\.open_time\?\?x\.startTime/);
  assert.match(source, /x\.open\?\?x\.o/);
});

test('market feed normalizes positional OHLC candle rows and common provider envelopes', () => {
  assert.match(source, /Array\.isArray\(payload\?\.candles\)\?payload\.candles/);
  assert.match(source, /Array\.isArray\(data\?\.candles\)\?data\.candles/);
  assert.match(source, /const positional=Array\.isArray\(x\)/);
  assert.match(source, /const raw=positional\?x\[0\]/);
  assert.match(source, /Number\(positional\?x\[1\]/);
  assert.match(source, /const rawCloseTime=positional\?x\[6\]/);
  assert.match(source, /arrayStillOpen/);
});

test('market feed rejects open, malformed and unfinished candles', () => {
  assert.match(source, /!b\.isOpen/);
  assert.match(source, /Date\.parse\(b\.openTime\)\+span<=now/);
  assert.match(source, /b\.high>=Math\.max\(b\.open,b\.close\)/);
  assert.match(source, /b\.low<=Math\.min\(b\.open,b\.close\)/);
});

test('live quote accepts documented price aliases but requires a fresh timestamp', () => {
  assert.match(source, /\[q\.mid,q\.price,q\.lastPrice,q\.last/);
  assert.match(source, /const rawAge=q\.quoteAgeSeconds\?\?q\.quote_age_seconds\?\?q\.ageSeconds\?\?q\.age_seconds/);
  assert.match(source, /hasAge=rawAge!==null&&rawAge!==undefined&&rawAge!==\"\"&&Number\.isFinite\(Number\(rawAge\)\)/);
  assert.match(source, /age>300/);
  assert.match(source, /status:marketState==="CLOSED"\?"CLOSED":"LIVE"/);
});

test('multi-timeframe OHLC providers run concurrently and select the freshest valid closed-candle feed', () => {
  assert.match(source, /const jobs=\[primary\(\),yahoo\(\),\.\.\.\(symbol===\"BTCUSD\"\?\[binance\(\)\]:\[\]\),mt5\(\)\]/);
  assert.match(source, /const settled=await Promise\.allSettled\(jobs\)/);
  assert.match(source, /candidates\.sort\(\(a,b\)=>a\.age-b\.age\)/);
  assert.match(source, /value\.bars\.length>=30&&fresh/);
  assert.match(source, /const primaryStale=/);
});

test('SMC timeframe workers await the shared quote promise before building confluence', () => {
  const workerStart = source.indexOf('const tasks=Object.entries(tfMap)');
  const quoteAwait = source.indexOf('const quoteForConfluence=await brokerQuotePromise;', workerStart);
  const confluence = source.indexOf('buildConfluence(look,trend,structure,sweepHighRecent,sweepLowRecent,activeFvg,demandZone,supplyZone,atr,chochUp,chochDown,quoteForConfluence)', quoteAwait);
  const settle = source.indexOf('const [settled,brokerQuote]=await Promise.all', workerStart);
  assert.ok(workerStart >= 0 && quoteAwait > workerStart, 'worker awaits the already-started shared quote request');
  assert.ok(confluence > quoteAwait && settle > confluence, 'quote is initialized before confluence uses it');
  assert.doesNotMatch(source, /buildConfluence\(look,trend,structure,sweepHighRecent,sweepLowRecent,activeFvg,demandZone,supplyZone,atr,chochUp,chochDown,brokerQuote\)/);
});

test('live quote cannot be marked LIVE when provider timestamp is missing even if ageSeconds exists', () => {
  assert.match(source, /!Number\.isFinite\(parsedTime\)\|\|parsedTime<=0/);
  assert.match(source, /age<0\|\|age>300/);
  assert.match(source, /timestamp:Number\.isFinite\(parsedTime\)\?new Date\(parsedTime\)\.toISOString\(\):null/);
});

test('Yahoo fallback excludes the currently forming candle', () => {
  assert.match(source, /Date\.parse\(b\.openTime\)\+\(barMs\[timeframe\]\|\|60000\)<=Date\.now\(\)/);
});

test('fresh multi-timeframe candles are persisted with source and fetch time', () => {
  assert.match(source, /persistMarketBars\(admin,symbol,interval,bars,feedSource\)/);
  assert.match(source, /from\("market_ohlc_bars"\)\.upsert/);
  assert.match(source, /fetched_at:fetchedAt/);
});

test('multi-timeframe response carries each calculated trend into weighted consensus', () => {
  assert.match(source, /last_price:last\.close,trend,candle_age_seconds/);
  assert.match(source, /if\(row\.trend===\"BULLISH\"\)weighted\.bullish\+=w;else if\(row\.trend===\"BEARISH\"\)weighted\.bearish\+=w/);
});

test('watch context freshness has explicit durations for every supported higher timeframe', () => {
  assert.match(source, /\"2h\":7200000/);
  assert.match(source, /\"8h\":28800000/);
  assert.match(source, /\"12h\":43200000/);
});
test('synthetic H2/H4/H8/H12 candles require every contiguous closed H1 constituent', () => {
  assert.match(source, /function aggregateClosedHourlyBars\(input:Bar\[\],hours:number,now=Date\.now\(\)\)/);
  assert.match(source, /if\(list\.length!==hours\)continue/);
  assert.match(source, /Date\.parse\(list\[i\]\.openTime\)!==bucket\+i\*3600000/);
  assert.match(source, /result=aggregateClosedHourlyBars\(result,aggregateHours\)/);
  assert.match(source, /const rebuilt=aggregateClosedHourlyBars\(base,aggregateHours\)/);
  assert.match(source, /return aggregateClosedHourlyBars\(rows,hours\[timeframe\]\)/);
});


test('market engine normalizes owner role aliases with spaces and hyphens', () => {
  assert.ok(source.includes('replace(/[\\s-]+/g,"_")'));
});

test('ADX14 uses Wilder-smoothed directional movement rather than a single-window DX proxy', () => {
  const engine = fs.readFileSync(new URL('../supabase/functions/market-engine/index.ts', import.meta.url), 'utf8');
  assert.match(engine, /trSm=trSm-trSm\/n\+tr\[i\]/);
  assert.match(engine, /plusSm=plusSm-plusSm\/n\+plus\[i\]/);
  assert.match(engine, /minusSm=minusSm-minusSm\/n\+minus\[i\]/);
  assert.match(engine, /adxValue=\(\(adxValue\*\(n-1\)\)\+dx\[i\]\)\/n/);
  assert.doesNotMatch(engine, /ADX proxy/);
});

test('RSI14 uses Wilder-smoothed average gains and losses across the full series', () => {
  const engine = fs.readFileSync(new URL('../supabase/functions/market-engine/index.ts', import.meta.url), 'utf8');
  assert.match(engine, /avgGain=\(avgGain\*\(period-1\)\+Math\.max\(0,d\)\)\/period/);
  assert.match(engine, /avgLoss=\(avgLoss\*\(period-1\)\+Math\.max\(0,-d\)\)\/period/);
  assert.match(engine, /if\(!Number\.isInteger\(period\)\|\|period<1\|\|values\.length<period\+1\)return null/);
});

test('watch_context uses fresh owner MT5 candles when public OHLC is missing or stale', () => {
  assert.match(source, /if\(bars\.length<30\|\|watchStale\)\{[\s\S]*?getBrokerBars\(admin,userId,symbol,watchTf,watchTf\)/);
  assert.match(source, /brokerAge<=/);
  assert.match(source, /bars=broker\.bars;feedSource=broker\.source/);
  assert.match(source, /watch_context MT5 fallback unavailable/);
  assert.match(source, /\.eq\("user_id",userId\)\.eq\("enabled",true\)/);
});

test('watch_context candle analysis does not wait for the independent live quote provider', () => {
  assert.match(source, /const brokerQuotePromise=\(body\.action==="broker_quote"\|\|body\.action==="smc_multi_timeframe"\)\?getBrokerQuote\(admin,userId,symbol\):Promise\.resolve\(null\)/);
  assert.match(source, /if\(body\.action==="broker_quote"\)\{\s*const brokerQuote=await brokerQuotePromise;\s*return reply\(\{symbol,broker_quote:brokerQuote,generated_at:new Date\(\)\.toISOString\(\)\}\);\s*\}/);
  assert.match(source, /let liveQuote:any=null;[\s\S]*?getBrokerQuote\(admin,userId,symbol\)/);
  assert.match(source, /quoteIsLive\?Number\(liveQuote\.mid\):null,live_quote:liveQuote/);
  assert.match(source, /"LIVE_QUOTE_VERIFIED"/);
  assert.match(source, /price_status:isStale\?"STALE_REFERENCE_ONLY"/);
  assert.match(source, /broker_quote:liveQuote/);
});

test('hourly OHLC fallback uses the selected timeframe duration instead of an undefined span', () => {
  assert.match(source, /age<=\(timeframeMs\[label\]\|\|60000\)\*3/);
});

test('broker_quote action returns the fetched quote variable without an undefined identifier', () => {
  assert.match(source, /if\(body\.action==="broker_quote"\)\{\s*const brokerQuote=await brokerQuotePromise;\s*return reply\(\{symbol,broker_quote:brokerQuote,generated_at:new Date\(\)\.toISOString\(\)\}\);\s*\}/);
});


test('live quote normalizes nested provider envelopes and common bid/ask/time aliases', () => {
  assert.match(source, /const payload=await res\.json\(\)/);
  assert.match(source, /payload\?\.data&&typeof payload\.data==="object"/);
  assert.match(source, /payload\?\.result&&typeof payload\.result==="object"/);
  assert.match(source, /q\.bestBid\?\?q\.b/);
  assert.match(source, /q\.bestAsk\?\?q\.a/);
  assert.match(source, /q\.quote_age_seconds\?\?q\.ageSeconds/);
  assert.match(source, /q\.close,q\.value/);
});


test('provider quote age cannot override an older timestamp', () => {
  assert.match(source, /const timestampAge=Number\.isFinite\(parsedTime\)\?\(Date\.now\(\)-parsedTime\)\/1000:Infinity/);
  assert.match(source, /const providerAge=hasAge\?Number\(rawAge\):null/);
  assert.match(source, /Math\.max\(providerAge,Math\.max\(0,timestampAge\)\)/);
  assert.match(source, /age>300/);
});

test('quote timestamps too far in the future and negative provider ages are rejected', () => {
  assert.match(source, /timestampAge< -5/);
  assert.match(source, /hasAge&&providerAge<0/);
});

test('Signals speedometer falls back to backend weighted bias when timeframe rows are unavailable', () => {
  const page = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(page, /backendBias=data&&data\.bias\|\|\{\}/);
  assert.match(page, /backendValid=Number\(backendBias\.valid_timeframes\|\|data&&data\.valid_timeframes\|\|0\)>0/);
  assert.match(page, /if\(total===0&&backendValid&&Number\.isFinite\(backendTotal\)&&backendTotal>0\)/);
  assert.match(page, /if\(total===0&&backendValid\)/);
});

test('Zero Floating history grouping observes only the history host without fixed polling', () => {
  const page = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const start = page.indexOf('<script id="ritelai-signal-desk-v19-script">');
  const end = page.indexOf('</script>', start);
  assert.ok(start >= 0 && end > start, 'history grouping script exists');
  const block = page.slice(start, end);
  assert.match(block, /host\.dataset\.v19Observer='1'/);
  assert.match(block, /observer\.observe\(host,\{childList:true,subtree:true,characterData:true\}\)/);
  assert.doesNotMatch(block, /setInterval\(start,\s*1500\)/);
});

test('Zero Floating candidates are grouped by lifecycle status and secondary levels are collapsed', () => {
  const page = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const start = page.indexOf("const signalMarkup=['FRESH','READY','WATCH']");
  const end = page.indexOf('window.__ozfSignalTick?.();', start);
  assert.ok(start >= 0 && end > start, 'grouped Zero Floating renderer exists');
  const block = page.slice(start, end);
  assert.match(block, /groupItems=activeSignals\.filter/);
  assert.match(block, /FRESH · VALIDASI LIVE/);
  assert.match(block, /READY · MENUNGGU RETEST/);
  assert.match(block, /WATCH · PEMETAAN AWAL/);
  assert.match(block, /Detail zona, level, dan expiry/);
  assert.match(block, /Harga feed/);
  assert.match(block, /bukan probabilitas menang/);
  assert.match(block, /data-signal-expiry=/);
});

test('Zero Floating groups each lifecycle status by timeframe and analysis method', () => {
  const page = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const start = page.indexOf("const signalMarkup=['FRESH','READY','WATCH']");
  const end = page.indexOf('window.__ozfSignalTick?.();', start);
  assert.ok(start >= 0 && end > start, 'grouped Zero Floating renderer exists');
  const block = page.slice(start, end);
  assert.match(block, /const buckets=new Map\(\)/);
  assert.match(block, /s\.method\|\|s\.analysis_method\|\|s\.strategy\|\|s\.setup_method/);
  assert.match(block, /escapeHtml\(bucket\.tf\)\+' · '\+escapeHtml\(bucket\.method\)/);
  assert.match(block, /bucket\.items\.map\(s=>/);
});

test('AI speedometer accepts the market-engine UPTREND and DOWNTREND vocabulary', () => {
  const page = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(page, /'UPTREND','DOWNTREND','UNCLEAR'/);
  assert.match(page, /\['BULLISH','UPTREND'\]\.includes\(String\(r\.trend\)\.toUpperCase\(\)\)/);
  assert.match(page, /\['BEARISH','DOWNTREND'\]\.includes\(String\(r\.trend\)\.toUpperCase\(\)\)/);
});

test('SMC snapshot reaches the Signals speedometer before optional dashboard rendering', () => {
  const page = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const start = page.indexOf('async function runSMCWorkbench(options={})');
  const end = page.indexOf('window.runSMCWorkbench=runSMCWorkbench;', start);
  assert.ok(start >= 0 && end > start, 'SMC workbench function exists');
  const block = page.slice(start, end);
  const publish = block.indexOf('window.lastSMCChartData=data');
  const firstDashboardWrite = block.indexOf("document.getElementById('smcConsensus').textContent");
  assert.ok(publish >= 0 && firstDashboardWrite > publish, 'validated snapshot is published before dashboard DOM writes');
  assert.match(block, /renderAutomaticAIAnalysis\(data,window\.lastSMCFocus,symbol\)/);
  assert.match(block, /try\{renderAutomaticAIAnalysis/);
  assert.match(block, /window\.__ritelaiRenderSignals\?\.\(\)/);
  assert.match(block, /window\.__ritelaiRenderMethods\?\.\(\)/);
  assert.match(block, /if\(!rows\.length\)throw new Error/);
});


test('shared five-gate setup validation requires fresh SnD, nearby FVG, Fibonacci POI, sweep+CHoCH and RR >= 2', () => {
  const engine = fs.readFileSync(new URL('../supabase/functions/market-engine/index.ts', import.meta.url), 'utf8');
  assert.match(engine, /function fibonacciGoldenPocket\(bars:Bar\[\]\)/);
  assert.match(engine, /retracement:"0\.618–0\.786"/);
  assert.match(engine, /touches<=2/);
  assert.match(engine, /gap<=Math\.max\(\(atr\|\|0\)\*\.5/);
  assert.match(engine, /fib\.pocket_low<=zone\.high&&fib\.pocket_high>=zone\.low/);
  assert.match(engine, /liquiditySweep&&structureConfirmed/);
  assert.match(engine, /Number\.isFinite\(rr\)&&rr>=2/);
  assert.match(engine, /setupValidation\.all_passed/);
  assert.match(engine, /required_method_count:14/);
});

test('SMC renders a dedicated Fibonacci golden-pocket panel and the shared five-gate checklist', () => {
  const page = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(page, /id="smcFibStatus"/);
  assert.match(page, /id="smcFibSwing"/);
  assert.match(page, /id="smcFibPocket"/);
  assert.match(page, /id="smcGateSummary"/);
  assert.match(page, /id="smcGateList"/);
  assert.match(page, /fibonacci_golden_pocket/);
  assert.match(page, /CHECKLIST KONFLUENSI · 5 GERBANG/);
});

test('five-gate checklist accepts a recent pre-entry liquidity sweep window, not only the current candle', () => {
  const engine = fs.readFileSync(new URL('../supabase/functions/market-engine/index.ts', import.meta.url), 'utf8');
  assert.match(engine, /const recentSweep=\(direction:"HIGH"\|"LOW"\)=>look\.some/);
  assert.match(engine, /i<look\.length-8/);
  assert.match(engine, /sweepHighRecent,sweepLowRecent/);
});
test('Owner-only RLM computes five automatic 0-2 scoring components from validated SMC candles', () => {
  const page = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(page, /function renderRLMFromSMC\(data,symbol\)/);
  for (const id of ['ownerRlmScore','ownerRlmDecision','ownerRlmScoreBreakdown','ownerRlmEntry','ownerRlmSL','ownerRlmTP','ownerRlmRR']) assert.match(page, new RegExp('id="'+id+'"'));
  assert.match(page, /const liquidityScore=/);
  assert.match(page, /const sweepScore=/);
  assert.match(page, /const sessionScore=/);
  assert.match(page, /const triggerScore=/);
  assert.match(page, /const riskScore=/);
  assert.match(page, /ready=side!=='WAIT'&&live&&total>=8&&allGates&&microBreak/);
  assert.match(page, /renderRLMFromSMC\(data,symbol\)/);
});

test('RLM exposes sweep-derived reference levels as WATCH but activates only after live quote and all gates', () => {
  const page = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(page, /quote\.status==='LIVE'&&quote\.stale===false/);
  assert.match(page, /quoteAge<=300/);
  assert.match(page, /const sweepLow=last\.low<priorLow&&last\.close>priorLow,sweepHigh=last\.high>priorHigh&&last\.close<priorHigh/);
  assert.match(page, /const referencePlan=side!=='WAIT'/);
  assert.match(page, /ownerRlmEntry',referencePlan\?fmt\(entry\)/);
  assert.match(page, /ownerRlmSL',referencePlan\?fmt\(sl\)/);
  assert.match(page, /ownerRlmTP',referencePlan\?fmt\(targetLevel\)/);
  assert.match(page, /ready=side!=='WAIT'&&live&&total>=8&&allGates&&microBreak&&Number\.isFinite\(rr\)&&rr>=2/);
  assert.match(page, /RLM · WATCH · LEVEL REFERENSI · TIDAK AKTIF/);
});
test('Market bias falls back to weighted validated timeframe trends when active method weights are unavailable', () => {
  const page = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(page, /const trendWeights=validRows\.reduce/);
  assert.match(page, /const side=!fresh\|\|!validRows\.length\?'WAIT':methodSide\|\|trendSide/);
  assert.match(page, /if\(bias\)bias\.textContent=biasAvailable\?side:'WAIT'/);
  assert.match(page, /const side=!fresh\|\|!validRows\.length\?'WAIT':tw\?/);
  assert.match(page, /set\('ozfV18Tf',validRows\.length\)/);
});

test('Market bias remains WAIT only when feed is stale or no valid timeframe candles exist', () => {
  const page = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(page, /const biasAvailable=fresh&&validRows\.length>0/);
  assert.match(page, /!fresh\|\|!validRows\.length\?'WAIT'/);
  assert.match(page, /trendWeights\.bull>trendWeights\.bear&&trendWeights\.bull>trendWeights\.neutral\?'BUY'/);
  assert.match(page, /trendWeights\.bear>trendWeights\.bull&&trendWeights\.bear>trendWeights\.neutral\?'SELL'/);
});
test('Owner live bias falls back to validated multi-timeframe candle trends when no method has active weight', () => {
  const page = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(page, /const validRows=feedValid\?rows\.filter/);
  assert.match(page, /trendBull=validRows\.filter/);
  assert.match(page, /const useMethods=methodTotal>0,sourceTotal=useMethods\?methodTotal:trendTotal/);
  assert.match(page, /fallback memakai tren candle tervalidasi lintas timeframe/);
  assert.match(page, /const share=sourceTotal>0\?Math\.max\(0,Math\.min\(100/);
  assert.match(page, /side=!feedValid\|\|sourceTotal===0\?'WAIT'/);
});
test('Zero Floating uses bounded background cadence and pauses network work while page is hidden', () => {
  const page = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(page, /ownerVirtualSnapshotTimer=setInterval\(\(\)=>\{if\(!document\.hidden\)refreshOwnerVirtualSnapshot\(\);\},15000\)/);
  assert.match(page, /ownerVirtualScanTimer=setInterval\(\(\)=>\{if\(!document\.hidden\)runOwnerVirtualScan\(false\);\},30000\)/);
  assert.match(page, /if\(!currentUser\?\.id\|\|!isOwnerRole\(currentRole\)\)return/);
  assert.match(page, /if\(window\.__ozfSnapshotBusy\)return 0/);
  assert.match(page, /if\(window\.__ozfScanBusy\)return/);
  assert.match(page, /getOwnerZeroFloatingActiveSymbol\(\)/);
});

test('AI speedometer normalizes timeframe candle counts and derives a conservative trend from validated candles', () => {
  const page = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(page, /const gaugeRows=rows\.map\(r=>/);
  assert.match(page, /count=Number\(r\?\.candle_count\)\|\|candles\.length/);
  assert.match(page, /status=String\(r\?\.status\|\|''\)\.toLowerCase\(\)/);
  assert.match(page, /if\(!\['BULLISH','BEARISH','SIDEWAYS','UPTREND','DOWNTREND','UNCLEAR'\]\.includes\(trend\)&&candles\.length>=30\)/);
  assert.match(page, /const avg20=tail\.reduce/);
  assert.match(page, /validForGauge=gaugeRows\.filter/);
  assert.match(page, /gaugeHasStale=validForGauge\.some\(r=>r\.status!=='ok'\)/);
});

test('Fibonacci golden pocket selects an ordered swing pair from distinct candles', () => {
  const engine = fs.readFileSync(new URL('../supabase/functions/market-engine/index.ts', import.meta.url), 'utf8');
  assert.match(engine, /function fibonacciGoldenPocket\(bars:Bar\[\]\)/);
  assert.match(engine, /for\(let i=0;i<w\.length;i\+\+\)for\(let j=0;j<w\.length;j\+\+\)/);
  assert.match(engine, /if\(i===j\)continue/);
  assert.match(engine, /pasangan swing low\/high berbeda candle dan terurut/);
  assert.match(engine, /const p1=bullish\?high-range\*\.786:low\+range\*\.618/);
  assert.match(engine, /const p2=bullish\?high-range\*\.618:low\+range\*\.786/);
});


// Keep the BTC-specific feed path covered separately from the generic BiQuote/Yahoo adapter.
test('BTCUSD has a Binance public-market OHLC fallback for all supported timeframes and only closed candles', () => {
  assert.ok(source.includes('async function getBinanceOhlc(symbol:string,timeframe:string):Promise<Bar[]>'));
  assert.ok(source.includes('BTCUSDT'));
  assert.ok(source.includes('data-api.binance.vision/api/v3/klines'));
  assert.ok(source.includes('M1:"1m",M5:"5m",M15:"15m",M30:"30m",H1:"1h",H2:"2h",H4:"4h",H8:"8h",H12:"12h",D1:"1d",W1:"1w"'));
  assert.ok(source.includes('Number(x[6])>=now'));
  assert.ok(source.includes('getBinanceOhlc(symbol,label)'));
  assert.ok(source.includes('getBinanceOhlc(symbol,watchTf)'));
});

test('BTCUSD live quote can fall back to a timestamp-validated Binance aggregate trade', () => {
  assert.ok(source.includes('api/v3/aggTrades?symbol=BTCUSDT&limit=1'));
  assert.ok(source.includes('age<0||age>300'));
  assert.ok(source.includes('source:"Binance BTCUSDT fallback"'));
  assert.ok(source.includes('if(symbol==="BTCUSD")providers.push(parseBinance())'));
});

test('multi-timeframe OHLC providers run concurrently and keep the freshest valid result', () => {
  assert.ok(source.includes('const jobs=[primary(),yahoo(),...(symbol==="BTCUSD"?[binance()]:[]),mt5()]'));
  assert.ok(source.includes('const settled=await Promise.allSettled(jobs)'));
  assert.ok(source.includes('candidates.sort((a,b)=>a.age-b.age)'));
  assert.ok(source.includes('const primaryStale='));
});

test('MT5 broker candles reject malformed OHLC rows and require 30 valid unique timestamps', () => {
  const engine = fs.readFileSync(new URL('../supabase/functions/market-engine/index.ts', import.meta.url), 'utf8');
  assert.match(engine, /const byTime=new Map<string,Bar>\(\)/);
  assert.match(engine, /!\[bar\.open,bar\.high,bar\.low,bar\.close\]\.every\(v=>Number\.isFinite\(v\)&&v>0\)/);
  assert.match(engine, /bar\.high<Math\.max\(bar\.open,bar\.close\)\|\|bar\.low>Math\.min\(bar\.open,bar\.close\)/);
  assert.match(engine, /if\(bars\.length<30\)return null/);
  assert.match(engine, /const duration=mins\[timeframe\];if\(!duration\)return null/);
});


test('SMC response reports the selected timeframe candle source instead of hardcoding BiQuote', () => {
  assert.match(source, /source:selectedRow\?\.source\|\|\"NO_VALID_CANDLE_FEED\"/);
});

test('watch_context diagnostics distinguish candle source from the separate broker quote', () => {
  assert.match(source, /Candle referensi berasal dari \"\+feedSource\+\"; quote live diperiksa terpisah/);
  assert.match(source, /Harga quote broker disediakan terpisah; level tetap referensi analisis/);
});


test('WIB instrument schedule routes real instants across Jakarta midnight and weekends', () => {
  const page = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const start = page.indexOf('function ritelScheduledSymbol(at=new Date())');
  const end = page.indexOf('\n}', start);
  assert.ok(start >= 0 && end > start, 'single WIB schedule function exists');
  const scheduleSource = page.slice(start, end + 2);
  const schedule = vm.runInNewContext(`${scheduleSource}; ritelScheduledSymbol`, { Intl, Date });
  const cases = [
    ['2026-12-28T16:59:59Z', 'XAUUSD'], // Monday 23:59 WIB
    ['2026-12-28T17:00:00Z', 'XAUUSD'], // Tuesday 00:00 WIB
    ['2027-01-01T16:59:59Z', 'XAUUSD'], // Friday 23:59 WIB
    ['2027-01-01T17:00:00Z', 'BTCUSD'], // Saturday 00:00 WIB
    ['2027-01-03T16:59:59Z', 'BTCUSD'], // Sunday 23:59 WIB
    ['2027-01-03T17:00:00Z', 'XAUUSD']  // Monday 00:00 WIB
  ];
  for (const [instant, expected] of cases) {
    assert.equal(schedule(new Date(instant)), expected, instant);
  }
  assert.ok(page.includes('const scheduled=ritelScheduledSymbol()'));
  assert.ok(page.includes('if(symbol!==scheduled)symbol=scheduled'));
});


test('SMC timeframe provider fan-out is bounded and preserves timeframe result order', async () => {
  const match = source.match(/async function mapWithConcurrency\(jobs,limit=3\)\{[\s\S]*?\n\}/);
  assert.ok(match, 'bounded concurrency helper exists');
  assert.match(source, /const tasks=Object\.entries\(tfMap\)\.map\(\(\[label,interval\]\)=>async\(\)=>\{/);
  assert.match(source, /const \[settled,brokerQuote\]=await Promise\.all\(\[mapWithConcurrency\(tasks,3\),brokerQuotePromise\]\)/);
  const sandbox = {};
  vm.runInNewContext(match[0] + ';globalThis.__mapWithConcurrency=mapWithConcurrency;', sandbox);
  let active = 0, peak = 0;
  const jobs = Array.from({length: 11}, (_, index) => async () => {
    active += 1; peak = Math.max(peak, active);
    await new Promise(resolve => setTimeout(resolve, 2));
    active -= 1;
    return index;
  });
  const result = await sandbox.__mapWithConcurrency(jobs, 3);
  assert.equal(peak, 3);
  assert.deepEqual(Array.from(result), Array.from({length: 11}, (_, index) => index));
});


test('SMC shadow chart reuses the shared multi-timeframe snapshot instead of issuing a duplicate full-feed request', () => {
  const page = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const start = page.indexOf('async function loadUploadSMCShadow(instrument,timeframe){');
  const end = page.indexOf('\nfunction renderSMCShadowChart', start);
  assert.ok(start >= 0 && end > start, 'shadow chart loader exists');
  const block = page.slice(start, end);
  assert.match(block, /window\.lastSMCChartData/);
  assert.match(block, /data\.timeframes/);
  assert.match(block, /await window\.runSMCWorkbench\(\{auto:true\}\)/);
  assert.doesNotMatch(block, /supabaseClient\.functions\.invoke/);
});

test('SMC workbench uses the quote returned with the market snapshot and avoids a duplicate quote call', () => {
  const page = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const start = page.indexOf('async function runSMCWorkbench(options={}){');
  const end = page.indexOf('\nfunction ', start);
  assert.ok(start >= 0 && end > start, 'SMC workbench function exists');
  const block = page.slice(start, end);
  assert.match(block, /action:'smc_multi_timeframe'/);
  assert.doesNotMatch(block, /const quoteRefresh=refreshSMCBrokerQuote/);
});


test('SMC queries independent candle providers concurrently and keeps the freshest valid result', () => {
  const start = source.indexOf('const jobs=[primary(),yahoo()');
  const end = source.indexOf('await requestBars();', start);
  assert.ok(start >= 0 && end > start, 'parallel provider requests exist');
  const block = source.slice(start, end);
  assert.match(block, /Promise\.allSettled\(jobs\)/);
  assert.match(block, /candidates\.sort\(\(a,b\)=>a\.age-b\.age\)/);
  assert.match(block, /value\.bars\.length>=30&&fresh/);
  assert.doesNotMatch(block, /for\(let i=0;i<providers\.length;i\+\+\)/);
});

test('SMC snapshot reuses only a same-symbol, recently received LIVE quote when its own quote is unusable', () => {
  const page = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const start = page.indexOf('async function runSMCWorkbench(options={}){');
  const end = page.indexOf('window.runSMCWorkbench=runSMCWorkbench;', start);
  assert.ok(start >= 0 && end > start, 'SMC workbench exists');
  const block = page.slice(start, end);
  assert.ok(block.includes("returnedQuote?.status==='LIVE'&&returnedQuote?.stale===false"));
  assert.ok(block.includes("cachedQuote?.status==='LIVE'&&cachedQuote?.stale===false"));
  assert.ok(block.includes("String(cachedQuote.symbol||'').toUpperCase()===String(symbol).toUpperCase()"));
  assert.ok(block.includes("cachedQuoteReceivedAge>=0&&cachedQuoteReceivedAge<=10000"));
  assert.ok(block.includes("returnedQuote?.status!=='CLOSED'&&cachedQuoteLive"));
  assert.equal(block.split('window.__ritelaiRenderSignals?.()').length-1, 1, 'Signals renders once per snapshot');
  assert.equal(block.split('window.__ritelaiRenderMethods?.()').length-1, 1, 'Methods renders once per snapshot');
});


test('SMC timeframe feed failures preserve provider diagnostics for Owner UI', () => {
  assert.match(source, /let feedDiagnostics:any=\{\}/);
  assert.match(source, /feedDiagnostics=\{primary:"BiQuote",primary_error:biquoteError/);
  assert.match(source, /status:"feed_unavailable"[\s\S]*?feed_diagnostics:feedDiagnostics/);
  const page = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(page, /const diag=row\?\.feed_diagnostics\|\|\{\}/);
  assert.match(page, /feedReason=\[diag\.primary_error,diag\.fallback_error,diag\.binance_error,diag\.mt5_error,row\?\.error\]/);
});

test('W1 uses supported daily BiQuote candles and aggregates closed weeks; synthetic hourly requests stay within provider limit', () => {
  assert.match(source, /const requestInterval=aggregateHours\?"1h":label==="W1"\?"1d":interval/);
  assert.match(source, /u\.searchParams\.set\("limit",aggregateHours\?"1000":"300"\)/);
  assert.match(source, /if\(label==="W1"\)\{[\s\S]*?for\(const d of result\)/);
  assert.match(source, /Date\.parse\(w\.openTime\)\+604800000<=Date\.now\(\)/);
  assert.doesNotMatch(source, /searchParams\.set\("interval","1w"\)/);
});

test('hourly aggregation executes against fixtures and rejects gaps and the still-forming bucket', () => {
  const match = source.match(/function aggregateClosedHourlyBars\(input:Bar\[\],hours:number,now=Date\.now\(\)\):Bar\[\]\{[\s\S]*?\n\}\n\nasync function getYahooOhlc/);
  assert.ok(match, 'the production aggregation function can be isolated for deterministic testing');
  const fnSource = match[0].replace(/^function aggregateClosedHourlyBars\(input:Bar\[\],hours:number,now=Date\.now\(\)\):Bar\[\]/, 'function aggregateClosedHourlyBars(input,hours,now=Date.now())').replace(/new Map<number,Bar(?:\[\])?>\(\)/g, 'new Map()').replace(/:Bar\[\]/g, '').replace(/\n\nasync function getYahooOhlc$/, '');
  const aggregate = vm.runInNewContext(fnSource + '; aggregateClosedHourlyBars');
  const start = Date.parse('2026-12-30T00:00:00.000Z');
  const bar = (hour, open, high, low, close) => ({
    openTime: new Date(start + hour * 3600000).toISOString(),
    open, high, low, close
  });
  const complete = [bar(0, 10, 12, 9, 11), bar(1, 11, 14, 10, 13)];
  const result = aggregate(complete, 2, start + 3 * 3600000);
  assert.equal(result.length, 1);
  assert.equal(result[0].open, 10);
  assert.equal(result[0].high, 14);
  assert.equal(result[0].low, 9);
  assert.equal(result[0].close, 13);
  assert.equal(aggregate([complete[0], bar(2, 11, 14, 10, 13)], 2, start + 4 * 3600000).length, 0,
    'a missing hourly constituent must not create a synthetic candle');
  assert.equal(aggregate([...complete, bar(2, 13, 15, 12, 14)], 2, start + 3 * 3600000).length, 1,
    'the currently forming bucket must be excluded');
});

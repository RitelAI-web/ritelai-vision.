import test from 'node:test';
import assert from 'node:assert/strict';
import {validateCandles,marketFreshness,isSymbolEnabled,ema,atr,rsi,macd,parabolicSar,detectStructure,detectZones,analyzeMarket,bollingerBands,stochastic,adx,cci,ichimoku} from '../src/market/technical-engine.mjs';
const base=Date.UTC(2026,11,18,10);
function candles(n=80){return Array.from({length:n},(_,i)=>{const close=2000+i*0.5+Math.sin(i/2)*2;return {time:base+i*300000,open:close-.2,high:close+1,low:close-1,close};});}
test('rejects malformed, unordered and impossible OHLC candles',()=>{assert.throws(()=>validateCandles([]));assert.throws(()=>validateCandles([{time:1,open:2,high:1,low:0.5,close:1}]));const x=candles(3);x[2].time=x[1].time;assert.throws(()=>validateCandles(x));});
test('enforces Jakarta weekday/weekend symbol preference',()=>{assert.equal(isSymbolEnabled('XAUUSD',new Date('2026-12-18T12:00:00Z')),true);assert.equal(isSymbolEnabled('BTCUSD',new Date('2026-12-18T12:00:00Z')),false);assert.equal(isSymbolEnabled('BTCUSD',new Date('2026-12-19T12:00:00Z')),true);assert.equal(isSymbolEnabled('XAUUSD',new Date('2026-12-19T12:00:00Z')),false);});
test('freshness blocks stale data and exposes age metadata',()=>{const now=base+80*300000;const f=marketFreshness({symbol:'XAUUSD',timeframe:'M5',lastCandleAt:now-3600000,receivedAt:now-3600000,now});assert.equal(f.fresh,false);assert.match(f.reason,/stale/i);});
test('EMA, ATR, RSI and MACD produce bounded aligned series',()=>{const c=candles();const close=c.map(x=>x.close);assert.equal(ema(close,20).length,80);assert.equal(atr(c,14).length,80);assert.equal(rsi(close,14).length,80);const m=macd(close);assert.equal(m.line.length,80);assert.equal(m.signal.length,80);assert.equal(m.histogram.length,80);assert.ok(Number.isFinite(m.line.at(-1)),'MACD line must be calculated');assert.ok(Number.isFinite(m.signal.at(-1)),'MACD signal must recover after its warm-up period');assert.ok(Number.isFinite(m.histogram.at(-1)),'MACD histogram must recover after its warm-up period');assert.ok(Math.abs(m.histogram.at(-1)-(m.line.at(-1)-m.signal.at(-1)))<1e-10);assert.ok(rsi(close,14).at(-1)>=0&&rsi(close,14).at(-1)<=100);});
test('SAR and structure calculations are deterministic',()=>{const c=candles();assert.equal(parabolicSar(c).length,80);assert.deepEqual(detectStructure(c),detectStructure(c));});
test('zones retain source candle, timeframe, rationale and invalidation',()=>{const c=candles(10);c[5]={time:c[5].time,open:10,high:11,low:9,close:10};c[6]={time:c[6].time,open:12,high:14,low:12,close:13};c[7]={time:c[7].time,open:15,high:16,low:14,close:15};const z=detectZones(c,{symbol:'XAUUSD',timeframe:'M5',source:'test-feed',now:base+1});assert.ok(z.some(x=>x.kind==='FVG'));for(const x of z){assert.equal(x.timeframe,'M5');assert.equal(x.source,'test-feed');assert.ok(x.sourceCandleAt);assert.ok(x.reason);assert.ok(x.invalidation);}});
test('market analysis never allows signals from stale feed',()=>{const c=candles();const now=c.at(-1).time+7200000;const a=analyzeMarket({candles:c,symbol:'XAUUSD',timeframe:'M5',source:'fixture-only',receivedAt:now-7200000,now});assert.equal(a.liveSignalsAllowed,false);assert.equal(a.freshness.fresh,false);assert.ok(a.indicators.ema20);});

test('provider CLOSED or UNAVAILABLE state blocks actionable analysis',()=>{const c=candles();const now=c.at(-1).time+60000;const a=analyzeMarket({candles:c,symbol:'XAUUSD',timeframe:'M5',source:'fixture-only',receivedAt:now,marketState:'CLOSED',now});assert.equal(a.freshness.marketOpen,false);assert.equal(a.liveSignalsAllowed,false);});
test('unknown or missing provider market state fails closed; explicit active states pass',()=>{
 const now=Date.parse('2026-12-18T12:00:00Z');
 for(const marketState of [undefined,'UNKNOWN','PAUSED','']){
  const f=marketFreshness({symbol:'XAUUSD',timeframe:'M5',lastCandleAt:now-60000,receivedAt:now,marketState,now});
  assert.equal(f.fresh,true);
  assert.equal(f.marketOpen,false,String(marketState));
  assert.equal(f.actionable,false,String(marketState));
 }
 for(const marketState of ['OPEN','TRADING','ACTIVE','open']){
  const f=marketFreshness({symbol:'XAUUSD',timeframe:'M5',lastCandleAt:now-60000,receivedAt:now,marketState,now});
  assert.equal(f.marketOpen,true,String(marketState));
  assert.equal(f.actionable,true,String(marketState));
 }
});

test('source-less or unknown feed never enables live signals',()=>{const c=candles();const now=c.at(-1).time+60000;for(const source of [undefined,'unknown','']){const a=analyzeMarket({candles:c,symbol:'XAUUSD',timeframe:'M5',source,receivedAt:now,now});assert.equal(a.sourceAvailable,false);assert.equal(a.liveSignalsAllowed,false);assert.match(a.liveBlockReason,/Sumber feed/i);}});

test('Bollinger Bands, Stochastic and ADX return aligned measured series',()=>{
 const c=candles(100),close=c.map(x=>x.close);
 const bb=bollingerBands(close,20,2),st=stochastic(c,14,3),trend=adx(c,14);
 for(const series of [bb.middle,bb.upper,bb.lower,st.k,st.d,trend.adx,trend.plusDi,trend.minusDi])assert.equal(series.length,c.length);
 assert.ok(bb.upper.at(-1)>bb.middle.at(-1)&&bb.middle.at(-1)>bb.lower.at(-1));
 assert.ok(st.k.at(-1)>=0&&st.k.at(-1)<=100&&st.d.at(-1)>=0&&st.d.at(-1)<=100);
 assert.ok(trend.adx.at(-1)>=0&&trend.adx.at(-1)<=100);
 assert.ok(trend.plusDi.at(-1)>=0&&trend.minusDi.at(-1)>=0);
});
test('market analysis exposes the additional indicators without fabricated defaults',()=>{
 const c=candles(100),now=c.at(-1).time+60000;
 const a=analyzeMarket({candles:c,symbol:'XAUUSD',timeframe:'M5',source:'test-feed',receivedAt:now,now});
 assert.ok(a.indicators.bollinger.upper>a.indicators.bollinger.middle);
 assert.ok(a.indicators.stochastic.k!==null);
 assert.ok(a.indicators.adx.value!==null);
 const short=analyzeMarket({candles:c.slice(0,10),symbol:'XAUUSD',timeframe:'M5',source:'test-feed',receivedAt:now,now});
 assert.equal(short.indicators.bollinger.upper,null);
 assert.equal(short.indicators.adx.value,null);
});

test('technical engine freshness supports every timeframe exposed by market-engine',()=>{
 const now=Date.UTC(2026,11,21,12,0,0);
 for(const [timeframe,span] of Object.entries({M1:60000,M5:300000,M15:900000,M30:1800000,H1:3600000,H2:7200000,H4:14400000,H8:28800000,H12:43200000,D1:86400000,W1:604800000})){
  const f=marketFreshness({symbol:'XAUUSD',timeframe,lastCandleAt:now-span,receivedAt:now,now});
  assert.equal(f.fresh,true,timeframe+' should be accepted');
 }
});

test('CCI and Ichimoku expose measured values only when enough candles exist',()=>{
 const c=candles(100),series=cci(c,20),ichi=ichimoku(c);
 assert.equal(series.length,100);
 assert.ok(Number.isFinite(series.at(-1)));
 assert.ok(ichi&&Number.isFinite(ichi.cloudTop)&&Number.isFinite(ichi.cloudBottom));
 assert.ok(['BULLISH','BEARISH','NEUTRAL'].includes(ichi.bias));
 assert.equal(cci(c.slice(0,10),20).at(-1),undefined);
 assert.equal(ichimoku(c.slice(0,51)),null);
});
test('market analysis includes CCI and Ichimoku without fabricated defaults',()=>{
 const c=candles(100),now=c.at(-1).time+60000;
 const a=analyzeMarket({candles:c,symbol:'XAUUSD',timeframe:'M5',source:'test-feed',receivedAt:now,now});
 assert.ok(Number.isFinite(a.indicators.cci20));
 assert.ok(a.indicators.ichimoku&&Number.isFinite(a.indicators.ichimoku.cloudTop));
 const short=analyzeMarket({candles:c.slice(0,10),symbol:'XAUUSD',timeframe:'M5',source:'test-feed',receivedAt:now,now});
 assert.equal(short.indicators.cci20,null);
 assert.equal(short.indicators.ichimoku,null);
});

test('ATR uses Wilder smoothing and seeds from the first full true-range window',()=>{
 const c=[
  {time:1,open:10,high:12,low:9,close:11},
  {time:2,open:11,high:14,low:10,close:13},
  {time:3,open:13,high:15,low:12,close:14},
  {time:4,open:14,high:16,low:13,close:15},
  {time:5,open:15,high:20,low:14,close:19},
 ];
 const result=atr(c,3);
 const tr1=4,tr2=3,tr3=3,tr4=6;
 assert.equal(result[2],null);
 assert.equal(result[3],(tr1+tr2+tr3)/3);
 assert.equal(result[4],((tr1+tr2+tr3)/3*2+tr4)/3);
 assert.throws(()=>atr(c,0));
});

test('fresh market data is not actionable outside the symbol schedule or while market is unavailable',()=>{
 const friday=Date.parse('2026-12-18T12:00:00Z'),saturday=Date.parse('2026-12-19T12:00:00Z');
 const weekendGold=marketFreshness({symbol:'XAUUSD',timeframe:'M5',lastCandleAt:saturday-60000,receivedAt:saturday,now:saturday});
 const weekdayBitcoin=marketFreshness({symbol:'BTCUSD',timeframe:'M5',lastCandleAt:friday-60000,receivedAt:friday,now:friday});
 const closedGold=marketFreshness({symbol:'XAUUSD',timeframe:'M5',lastCandleAt:friday-60000,receivedAt:friday,marketState:'CLOSED',now:friday});
 assert.equal(weekendGold.fresh,true); assert.equal(weekendGold.enabledDay,false); assert.equal(weekendGold.actionable,false);
 assert.equal(weekdayBitcoin.fresh,true); assert.equal(weekdayBitcoin.enabledDay,false); assert.equal(weekdayBitcoin.actionable,false);
 assert.equal(closedGold.fresh,true); assert.equal(closedGold.marketOpen,false); assert.equal(closedGold.actionable,false);
});

test('Jakarta symbol schedule changes exactly at local midnight, not UTC midnight',()=>{
 const beforeSaturday=Date.parse('2026-12-18T16:59:59Z'); // Fri 23:59:59 WIB
 const saturdayStart=Date.parse('2026-12-18T17:00:00Z'); // Sat 00:00:00 WIB
 const beforeMonday=Date.parse('2026-12-20T16:59:59Z'); // Sun 23:59:59 WIB
 const mondayStart=Date.parse('2026-12-20T17:00:00Z'); // Mon 00:00:00 WIB
 assert.equal(isSymbolEnabled('XAUUSD',new Date(beforeSaturday)),true);
 assert.equal(isSymbolEnabled('BTCUSD',new Date(beforeSaturday)),false);
 assert.equal(isSymbolEnabled('XAUUSD',new Date(saturdayStart)),false);
 assert.equal(isSymbolEnabled('BTCUSD',new Date(saturdayStart)),true);
 assert.equal(isSymbolEnabled('XAUUSD',new Date(beforeMonday)),false);
 assert.equal(isSymbolEnabled('BTCUSD',new Date(beforeMonday)),true);
 assert.equal(isSymbolEnabled('XAUUSD',new Date(mondayStart)),true);
 assert.equal(isSymbolEnabled('BTCUSD',new Date(mondayStart)),false);
});

test('analyzeMarket fails closed when provider market state is omitted',()=>{
 const c=candles(),now=c.at(-1).time+60000;
 const a=analyzeMarket({candles:c,symbol:'XAUUSD',timeframe:'M5',source:'test-feed',receivedAt:now,now});
 assert.equal(a.freshness.fresh,true);
 assert.equal(a.freshness.marketOpen,false);
 assert.equal(a.liveSignalsAllowed,false);
 assert.match(a.liveBlockReason,/market provider/i);
});

test('classifies market regime from validated candle trend and ADX without forecasting', async()=>{
 const {classifyMarketRegime}=await import('../src/market/technical-engine.mjs');
 const short=classifyMarketRegime(candles(40));
 assert.equal(short.status,'insufficient_data');
 assert.match(short.reason,/EMA50/);
 const result=classifyMarketRegime(candles(80));
 assert.equal(result.status,'ok');
 assert.ok(['TRENDING','RANGING','TRANSITIONAL'].includes(result.regime));
 assert.ok(Number.isFinite(result.adx));
 assert.ok(['BULLISH','BEARISH','NEUTRAL'].includes(result.direction));
});
test('adaptive volatility compares current ATR with a completed historical sample', async()=>{
 const {adaptiveVolatility}=await import('../src/market/technical-engine.mjs');
 const result=adaptiveVolatility(candles(100));
 assert.equal(result.status,'ok');
 assert.ok(['HIGH','NORMAL','LOW'].includes(result.band));
 assert.ok(Number.isFinite(result.atr));
 assert.equal(result.sampleSize,50);
});
test('no-trade detector fails closed for stale feed and missing regime inputs', async()=>{
 const {detectNoTrade}=await import('../src/market/technical-engine.mjs');
 const result=detectNoTrade({freshness:{actionable:false,reason:'feed stale'},regime:null,volatility:null,indicators:null,candles:[]});
 assert.equal(result.status,'BLOCKED');
 assert.equal(result.noTrade,true);
 assert.ok(result.reasons.some(x=>/stale/i.test(x)));
 assert.ok(result.reasons.length>=4);
});
test('market analysis includes regime, volatility and no-trade gate in its source-grounded snapshot',()=>{
 const c=candles(80),now=c.at(-1).time+1000;
 const result=analyzeMarket({candles:c,symbol:'XAUUSD',timeframe:'M5',source:'test-feed',receivedAt:now-1000,marketState:'OPEN',now});
 assert.ok(result.regime);
 assert.ok(result.volatility);
 assert.ok(result.noTrade);
 assert.equal(result.liveSignalsAllowed,true);
});

/**
 * RitelAI Chart Vision — deterministic market structure primitives.
 * This module never fetches or invents prices. Callers must supply broker/provider candles
 * and must retain source + receivedAt metadata. It intentionally does not execute orders.
 */
const TF_MS = Object.freeze({ M1:60000, M5:300000, M15:900000, M30:1800000, H1:3600000, H4:14400000, D1:86400000 });
const finite = Number.isFinite;
const round = (n, p=8) => Number(n.toFixed(p));
export function isSymbolEnabled(symbol, at=new Date(), timezone='Asia/Jakarta') {
  const day = new Intl.DateTimeFormat('en-US',{timeZone:timezone,weekday:'short'}).format(at);
  const s = String(symbol).toUpperCase();
  return s === 'XAUUSD' ? !['Sat','Sun'].includes(day) : s === 'BTCUSD' ? ['Sat','Sun'].includes(day) : true;
}
export function validateCandles(candles) {
  if (!Array.isArray(candles) || candles.length < 3) throw new TypeError('Minimal 3 candle diperlukan');
  let prev = -Infinity;
  for (const c of candles) {
    if (!c || !finite(c.time) || !['open','high','low','close'].every(k=>finite(c[k]) && c[k] > 0)) throw new TypeError('OHLC/time candle tidak valid');
    if (c.high < Math.max(c.open,c.close,c.low) || c.low > Math.min(c.open,c.close,c.high)) throw new TypeError('Relasi OHLC tidak valid');
    if (c.time <= prev) throw new TypeError('Candle harus urut dan unik berdasarkan waktu');
    prev = c.time;
  }
  return true;
}
export function marketFreshness({symbol,timeframe,lastCandleAt,receivedAt,marketState='OPEN',now=Date.now(),maxLagMs}) {
  if (!TF_MS[timeframe]) throw new TypeError('Timeframe tidak didukung');
  const candleAge = now - lastCandleAt;
  const receiveAge = now - receivedAt;
  const limit = maxLagMs ?? Math.max(TF_MS[timeframe]*2.5, 120000);
  const fresh = finite(candleAge) && finite(receiveAge) && candleAge >= 0 && receiveAge >= 0 && candleAge <= limit && receiveAge <= limit;
  const marketOpen=!['CLOSED','UNAVAILABLE','HALTED'].includes(String(marketState).toUpperCase());
  return {fresh, marketOpen, enabledDay:isSymbolEnabled(symbol,new Date(now)), candleAgeMs:candleAge, receiveAgeMs:receiveAge, maxLagMs:limit, reason:!fresh?'Feed stale atau timestamp tidak valid':!marketOpen?'Market provider menandai market closed/unavailable':!isSymbolEnabled(symbol,new Date(now))?'Di luar jadwal simbol pilihan':'Feed fresh'};
}
export function ema(values, period) {
  if (!Array.isArray(values) || period < 1 || values.length < period) return [];
  const k=2/(period+1); let prev=values.slice(0,period).reduce((a,b)=>a+b,0)/period;
  const out=Array(period-1).fill(null); out.push(prev);
  for(let i=period;i<values.length;i++){prev=values[i]*k+prev*(1-k);out.push(prev);}
  return out;
}
export function atr(candles, period=14) {
  const tr=candles.map((c,i)=>i===0?c.high-c.low:Math.max(c.high-c.low,Math.abs(c.high-candles[i-1].close),Math.abs(c.low-candles[i-1].close)));
  return ema(tr,period);
}
export function rsi(values, period=14) {
  if(values.length<=period) return [];
  let gain=0,loss=0;
  for(let i=1;i<=period;i++){const d=values[i]-values[i-1];gain+=Math.max(0,d);loss+=Math.max(0,-d);}
  let ag=gain/period,al=loss/period; const out=Array(period).fill(null);
  out.push(al===0?100:100-100/(1+ag/al));
  for(let i=period+1;i<values.length;i++){const d=values[i]-values[i-1];ag=(ag*(period-1)+Math.max(0,d))/period;al=(al*(period-1)+Math.max(0,-d))/period;out.push(al===0?100:100-100/(1+ag/al));}
  return out;
}
export function macd(values, fast=12, slow=26, signal=9) {
  const f=ema(values,fast),s=ema(values,slow);
  const line=values.map((_,i)=>f[i]==null||s[i]==null?null:f[i]-s[i]);
  const valid=line.filter(v=>v!=null), sig=ema(valid,signal); let j=0;
  const signalLine=line.map(v=>v==null||sig[j]==null?null:sig[j++]);
  return {line,signal:signalLine,histogram:line.map((v,i)=>v==null||signalLine[i]==null?null:v-signalLine[i])};
}
export function parabolicSar(candles, step=0.02, max=0.2) {
  if(candles.length<3) return [];
  let bull=candles[1].close>=candles[0].close, af=step;
  let sar=bull?Math.min(candles[0].low,candles[1].low):Math.max(candles[0].high,candles[1].high);
  let ep=bull?Math.max(candles[0].high,candles[1].high):Math.min(candles[0].low,candles[1].low);
  const out=[null,sar];
  for(let i=2;i<candles.length;i++){
    sar=sar+af*(ep-sar);
    if(bull){sar=Math.min(sar,candles[i-1].low,candles[i-2].low);if(candles[i].low<sar){bull=false;sar=ep;ep=candles[i].low;af=step;}else if(candles[i].high>ep){ep=candles[i].high;af=Math.min(max,af+step);}}
    else{sar=Math.max(sar,candles[i-1].high,candles[i-2].high);if(candles[i].high>sar){bull=true;sar=ep;ep=candles[i].high;af=step;}else if(candles[i].low<ep){ep=candles[i].low;af=Math.min(max,af+step);}}
    out.push(round(sar));
  }
  return out;
}
export function detectStructure(candles, lookback=2) {
  validateCandles(candles);
  const pivots=[];
  for(let i=lookback;i<candles.length-lookback;i++){
    const c=candles[i], left=candles.slice(i-lookback,i),right=candles.slice(i+1,i+lookback+1);
    if(left.every(x=>c.high>x.high)&&right.every(x=>c.high>x.high))pivots.push({index:i,time:c.time,price:c.high,type:'HIGH'});
    if(left.every(x=>c.low<x.low)&&right.every(x=>c.low<x.low))pivots.push({index:i,time:c.time,price:c.low,type:'LOW'});
  }
  const events=[]; let lastHigh=null,lastLow=null,bias='NEUTRAL';
  for(let i=0;i<candles.length;i++){
    const p=pivots.filter(x=>x.index===i);
    for(const x of p){if(x.type==='HIGH')lastHigh=x;else lastLow=x;}
    const c=candles[i];
    if(lastHigh&&c.high>lastHigh.price&&c.close<lastHigh.price&&i>lastHigh.index)events.push({type:'LIQUIDITY_SWEEP',direction:'BEARISH',time:c.time,level:lastHigh.price,sourceIndex:i,referenceIndex:lastHigh.index});
    if(lastLow&&c.low<lastLow.price&&c.close>lastLow.price&&i>lastLow.index)events.push({type:'LIQUIDITY_SWEEP',direction:'BULLISH',time:c.time,level:lastLow.price,sourceIndex:i,referenceIndex:lastLow.index});
    if(lastHigh&&c.close>lastHigh.price&&i>lastHigh.index){const type=bias==='BEARISH'?'CHOCH':'BOS';events.push({type,direction:'BULLISH',time:c.time,level:lastHigh.price,sourceIndex:i,referenceIndex:lastHigh.index});bias='BULLISH';lastHigh=null;}
    if(lastLow&&c.close<lastLow.price&&i>lastLow.index){const type=bias==='BULLISH'?'CHOCH':'BOS';events.push({type,direction:'BEARISH',time:c.time,level:lastLow.price,sourceIndex:i,referenceIndex:lastLow.index});bias='BEARISH';lastLow=null;}
  }
  return {pivots,events,bias,supportResistance:{support:pivots.filter(x=>x.type==='LOW').map(x=>({price:x.price,time:x.time,sourceIndex:x.index})),resistance:pivots.filter(x=>x.type==='HIGH').map(x=>({price:x.price,time:x.time,sourceIndex:x.index}))}};
}
export function detectZones(candles,{symbol,timeframe,source='unknown',receivedAt=Date.now(),now=Date.now(),expiryBars=24}={}) {
  validateCandles(candles);
  if(!symbol||!timeframe||!TF_MS[timeframe])throw new TypeError('symbol dan timeframe wajib dan harus didukung');
  const zones=[];
  for(let i=2;i<candles.length;i++){
    const a=candles[i-2],b=candles[i-1],c=candles[i];
    if(c.low>a.high){zones.push({kind:'FVG',side:'BUY',low:a.high,high:c.low,sourceIndex:i,time:c.time,reason:'Bullish three-candle imbalance'});}
    if(c.high<a.low){zones.push({kind:'FVG',side:'SELL',low:c.high,high:a.low,sourceIndex:i,time:c.time,reason:'Bearish three-candle imbalance'});}
    const prev=candles[i-1];
    if(c.close>prev.high&&prev.close<prev.open)zones.push({kind:'ORDER_BLOCK',side:'BUY',low:prev.low,high:prev.high,sourceIndex:i-1,time:prev.time,reason:'Last bearish candle before bullish break'}); 
    if(c.close<prev.low&&prev.close>prev.open)zones.push({kind:'ORDER_BLOCK',side:'SELL',low:prev.low,high:prev.high,sourceIndex:i-1,time:prev.time,reason:'Last bullish candle before bearish break'});
  }
  // Confirmed swing pivots provide transparent demand/supply references, not guaranteed reactions.
  const lookback=2;
  for(let i=lookback;i<candles.length-lookback;i++){
    const c=candles[i],left=candles.slice(i-lookback,i),right=candles.slice(i+1,i+lookback+1);
    if(left.every(x=>c.low<x.low)&&right.every(x=>c.low<x.low))zones.push({kind:'DEMAND',side:'BUY',low:c.low,high:Math.max(c.open,c.close),sourceIndex:i,time:c.time,reason:'Confirmed local swing low; demand candidate'});
    if(left.every(x=>c.high>x.high)&&right.every(x=>c.high>x.high))zones.push({kind:'SUPPLY',side:'SELL',low:Math.min(c.open,c.close),high:c.high,sourceIndex:i,time:c.time,reason:'Confirmed local swing high; supply candidate'});
  }
  const last=candles.at(-1), cutoff=candles.length-expiryBars;
  const unique=new Map();
  for(const z of zones){if(z.sourceIndex<cutoff)continue;const key=[symbol,timeframe,z.kind,z.side,round(z.low,5),round(z.high,5)].join(':');if(!unique.has(key))unique.set(key,{...z,id:key,symbol,timeframe,source,sourceCandleAt:z.time,createdAt:new Date(now).toISOString(),status:last.close>=z.low&&last.close<=z.high?'IN_ZONE':'ACTIVE',invalidation:z.side==='BUY'?z.low:z.high,expiresAt:new Date(candles[Math.min(candles.length-1,z.sourceIndex+expiryBars)].time+(TF_MS[timeframe]||0)).toISOString()});}
  return [...unique.values()];
}
export function analyzeMarket({candles,symbol,timeframe,source,receivedAt,marketState='OPEN',now=Date.now()}) {
  validateCandles(candles);
  const freshness=marketFreshness({symbol,timeframe,lastCandleAt:candles.at(-1).time,receivedAt,marketState,now});
  const closes=candles.map(c=>c.close), structure=detectStructure(candles);
  const indicators={ema20:ema(closes,20).at(-1)??null,ema50:ema(closes,50).at(-1)??null,atr14:atr(candles,14).at(-1)??null,rsi14:rsi(closes,14).at(-1)??null,macd:macd(closes).histogram.at(-1)??null,sar:parabolicSar(candles).at(-1)??null};
  const zones=detectZones(candles,{symbol,timeframe,source,receivedAt,now});
  const sourceAvailable=typeof source==='string'&&source.trim().length>0&&source.trim().toLowerCase()!=='unknown';
  const liveSignalsAllowed=sourceAvailable&&freshness.fresh&&freshness.enabledDay&&freshness.marketOpen;
  const liveBlockReason=!sourceAvailable?'Sumber feed tidak tersedia':!freshness.fresh?freshness.reason:!freshness.marketOpen?freshness.reason:!freshness.enabledDay?freshness.reason:null;
  return {symbol,timeframe,source:sourceAvailable?source.trim():null,asOf:new Date(candles.at(-1).time).toISOString(),receivedAt:finite(receivedAt)?new Date(receivedAt).toISOString():null,freshness,structure,indicators,zones,sourceAvailable,liveSignalsAllowed,liveBlockReason};
}

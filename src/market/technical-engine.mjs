/**
 * RitelAI Chart Vision — deterministic market structure primitives.
 * This module never fetches or invents prices. Callers must supply broker/provider candles
 * and must retain source + receivedAt metadata. It intentionally does not execute orders.
 */
const TF_MS = Object.freeze({ M1:60000, M5:300000, M15:900000, M30:1800000, H1:3600000, H2:7200000, H4:14400000, H8:28800000, H12:43200000, D1:86400000, W1:604800000 });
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
export function marketFreshness({symbol,timeframe,lastCandleAt,receivedAt,marketState,now=Date.now(),maxLagMs}) {
  if (!TF_MS[timeframe]) throw new TypeError('Timeframe tidak didukung');
  const candleAge = now - lastCandleAt;
  const receiveAge = now - receivedAt;
  const limit = maxLagMs ?? Math.max(TF_MS[timeframe]*2.5, 120000);
  const fresh = finite(candleAge) && finite(receiveAge) && candleAge >= 0 && receiveAge >= 0 && candleAge <= limit && receiveAge <= limit;
  // Fail closed: only explicit provider states may authorize actionable signals.
  // Unknown/missing states must not be interpreted as an open market.
  const marketOpen=['OPEN','TRADING','ACTIVE'].includes(String(marketState??'').trim().toUpperCase());
  const enabledDay=isSymbolEnabled(symbol,new Date(now));
  const actionable=fresh&&marketOpen&&enabledDay;
  return {fresh, marketOpen, enabledDay, actionable, candleAgeMs:candleAge, receiveAgeMs:receiveAge, maxLagMs:limit, reason:!fresh?'Feed stale atau timestamp tidak valid':!marketOpen?'Market provider menandai market closed/unavailable':!enabledDay?'Di luar jadwal simbol pilihan':'Feed fresh dan jadwal aktif'};
}
export function ema(values, period) {
  if (!Array.isArray(values) || period < 1 || values.length < period) return [];
  const k=2/(period+1); let prev=values.slice(0,period).reduce((a,b)=>a+b,0)/period;
  const out=Array(period-1).fill(null); out.push(prev);
  for(let i=period;i<values.length;i++){prev=values[i]*k+prev*(1-k);out.push(prev);}
  return out;
}
export function atr(candles, period=14) {
  if(!Array.isArray(candles)||!Number.isInteger(period)||period<1)throw new TypeError('Candles dan periode ATR tidak valid');
  if(candles.length<period+1)return Array(candles.length).fill(null);
  const tr=candles.map((c,i)=>i===0?null:Math.max(c.high-c.low,Math.abs(c.high-candles[i-1].close),Math.abs(c.low-candles[i-1].close)));
  const out=Array(candles.length).fill(null);
  let seed=0;
  for(let i=1;i<=period;i++)seed+=tr[i];
  let value=seed/period;
  out[period]=value;
  // Wilder's RMA is the canonical ATR smoothing; EMA(2/(n+1)) is not equivalent.
  for(let i=period+1;i<candles.length;i++){
    value=((value*(period-1))+tr[i])/period;
    out[i]=value;
  }
  return out;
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
  // Keep the compact signal index aligned with every valid MACD point,
  // including the EMA warm-up period. Do not pin j to the first null.
  const signalLine=line.map(v=>{
    if(v==null)return null;
    const value=sig[j];
    j+=1;
    return value==null?null:value;
  });
  return {line,signal:signalLine,histogram:line.map((v,i)=>v==null||signalLine[i]==null?null:v-signalLine[i])};
}
export function bollingerBands(values, period=20, multiplier=2) {
  if(!Array.isArray(values)||period<2||values.length<period)return {middle:[],upper:[],lower:[]};
  const middle=Array(values.length).fill(null),upper=Array(values.length).fill(null),lower=Array(values.length).fill(null);
  for(let i=period-1;i<values.length;i++){
    const slice=values.slice(i-period+1,i+1),mean=slice.reduce((a,b)=>a+b,0)/period;
    const variance=slice.reduce((a,b)=>a+(b-mean)**2,0)/period,sd=Math.sqrt(variance);
    middle[i]=mean;upper[i]=mean+multiplier*sd;lower[i]=mean-multiplier*sd;
  }
  return {middle,upper,lower};
}
export function stochastic(candles, period=14, smooth=3) {
  if(!Array.isArray(candles)||period<1||smooth<1||candles.length<period)return {k:[],d:[]};
  const k=Array(candles.length).fill(null),d=Array(candles.length).fill(null);
  for(let i=period-1;i<candles.length;i++){
    const slice=candles.slice(i-period+1,i+1),high=Math.max(...slice.map(x=>x.high)),low=Math.min(...slice.map(x=>x.low));
    k[i]=high===low?50:100*(candles[i].close-low)/(high-low);
    if(i>=period-1+smooth-1){const values=k.slice(i-smooth+1,i+1);if(values.every(finite))d[i]=values.reduce((a,b)=>a+b,0)/smooth;}
  }
  return {k,d};
}
export function adx(candles, period=14) {
  if(!Array.isArray(candles)||period<2||candles.length<period*2+1)return {adx:[],plusDi:[],minusDi:[]};
  const n=candles.length,tr=Array(n).fill(null),plus=Array(n).fill(null),minus=Array(n).fill(null);
  for(let i=1;i<n;i++){
    const c=candles[i],p=candles[i-1],up=c.high-p.high,down=p.low-c.low;
    tr[i]=Math.max(c.high-c.low,Math.abs(c.high-p.close),Math.abs(c.low-p.close));
    plus[i]=up>down&&up>0?up:0;minus[i]=down>up&&down>0?down:0;
  }
  const dx=Array(n).fill(null),adxLine=Array(n).fill(null),plusDi=Array(n).fill(null),minusDi=Array(n).fill(null);
  let trSum=0,plusSum=0,minusSum=0;
  for(let i=1;i<=period;i++){trSum+=tr[i];plusSum+=plus[i];minusSum+=minus[i];}
  for(let i=period;i<n;i++){
    if(i>period){trSum=trSum-trSum/period+tr[i];plusSum=plusSum-plusSum/period+plus[i];minusSum=minusSum-minusSum/period+minus[i];}
    const pdi=trSum?100*plusSum/trSum:0,mdi=trSum?100*minusSum/trSum:0;
    plusDi[i]=pdi;minusDi[i]=mdi;dx[i]=(pdi+mdi)?100*Math.abs(pdi-mdi)/(pdi+mdi):0;
  }
  const first=period*2-1;
  if(first<n){
    let seed=0;for(let i=period;i<=first;i++)seed+=dx[i]??0;
    adxLine[first]=seed/period;
    for(let i=first+1;i<n;i++)adxLine[i]=((adxLine[i-1]*(period-1))+(dx[i]??0))/period;
  }
  return {adx:adxLine,plusDi,minusDi};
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
export function cci(candles, period=20) {
  if(!Array.isArray(candles)||period<2||candles.length<period)return [];
  const out=Array(candles.length).fill(null);
  for(let i=period-1;i<candles.length;i++){
    const slice=candles.slice(i-period+1,i+1),tp=slice.map(x=>(x.high+x.low+x.close)/3);
    const mean=tp.reduce((a,b)=>a+b,0)/period,dev=tp.reduce((a,b)=>a+Math.abs(b-mean),0)/period;
    out[i]=dev===0?0:(tp.at(-1)-mean)/(0.015*dev);
  }
  return out;
}
export function ichimoku(candles) {
  if(!Array.isArray(candles)||candles.length<52)return null;
  const midpoint=(period)=>{const w=candles.slice(-period);return (Math.max(...w.map(x=>x.high))+Math.min(...w.map(x=>x.low)))/2;};
  const tenkan=midpoint(9),kijun=midpoint(26),spanA=(tenkan+kijun)/2,spanB=midpoint(52),cloudTop=Math.max(spanA,spanB),cloudBottom=Math.min(spanA,spanB),close=candles.at(-1).close;
  return {tenkan,kijun,spanA,spanB,cloudTop,cloudBottom,bias:close>cloudTop&&tenkan>kijun?'BULLISH':close<cloudBottom&&tenkan<kijun?'BEARISH':'NEUTRAL'};
}

/** Candle-derived regime classification; descriptive only, never a forecast. */
export function classifyMarketRegime(candles) {
  validateCandles(candles);
  if (candles.length < 50) return {status:'insufficient_data',regime:'UNKNOWN',reason:'Minimal 50 candle agar EMA50 tersedia untuk klasifikasi regime'};
  const closes=candles.map(c=>c.close), atrNow=atr(candles,14).at(-1), adxNow=adx(candles,14).adx.at(-1);
  const ranges=candles.slice(-20).map(c=>c.high-c.low);
  const meanRange=ranges.reduce((a,b)=>a+b,0)/ranges.length;
  const meanClose=closes.slice(-20).reduce((a,b)=>a+b,0)/20;
  const normalizedRange=meanClose>0?meanRange/meanClose:null;
  const e20=ema(closes,20).at(-1), e50=ema(closes,50).at(-1);
  const direction=e20>e50?'BULLISH':e20<e50?'BEARISH':'NEUTRAL';
  const regime=finite(adxNow)&&adxNow>=25&&direction!=='NEUTRAL'?'TRENDING':finite(adxNow)&&adxNow<18?'RANGING':'TRANSITIONAL';
  return {status:'ok',regime,direction,adx:round(adxNow,4),atr14:round(atrNow,8),normalizedRange:round(normalizedRange,8),reason:regime==='TRENDING'?'ADX dan EMA menunjukkan kondisi trending':regime==='RANGING'?'ADX rendah menunjukkan kondisi ranging':'Sinyal tren belum cukup selaras'};
}
/** ATR percentile versus the preceding sample, with no extrapolation. */
export function adaptiveVolatility(candles,{period=14,lookback=50}={}) {
  validateCandles(candles);
  if(!Number.isInteger(period)||period<2||!Number.isInteger(lookback)||lookback<10)throw new TypeError('Parameter volatilitas tidak valid');
  const series=atr(candles,period).filter(finite);
  if(series.length<lookback+1)return {status:'insufficient_data',atr:null,baseline:null,ratio:null,band:'UNKNOWN',sampleSize:series.length};
  const current=series.at(-1),sample=series.slice(-(lookback+1),-1).sort((a,b)=>a-b);
  const baseline=sample.reduce((a,b)=>a+b,0)/sample.length,rank=sample.filter(v=>v<=current).length/sample.length;
  const ratio=baseline>0?current/baseline:null;
  const band=rank>=.8?'HIGH':rank<=.2?'LOW':'NORMAL';
  return {status:'ok',atr:round(current,8),baseline:round(baseline,8),ratio:ratio==null?null:round(ratio,4),percentile:round(rank*100,1),band,sampleSize:sample.length};
}
/** A conservative gate: it reports reasons to stand aside, never creates a trade. */
export function detectNoTrade({freshness,regime,volatility,indicators,candles}) {
  const reasons=[];
  if(!freshness?.actionable)reasons.push(freshness?.reason||'Feed atau status market belum actionable');
  if(!regime||regime.status!=='ok')reasons.push('Market regime belum cukup data');
  if(!volatility||volatility.status!=='ok')reasons.push('Volatilitas belum cukup data');
  if(volatility?.band==='HIGH')reasons.push('Volatilitas berada pada band tinggi; tunggu kondisi stabil');
  if(!indicators||!finite(indicators.adx?.value)||!finite(indicators.atr14))reasons.push('Indikator inti belum lengkap');
  if(Array.isArray(candles)&&candles.length){const last=candles.at(-1);const body=Math.abs(last.close-last.open),range=last.high-last.low;if(range>0&&body/range<.08)reasons.push('Candle terakhir memiliki body sangat kecil dibanding range');}
  return {status:reasons.length?'BLOCKED':'CLEAR',noTrade:reasons.length>0,reasons};
}

export function analyzeMarket({candles,symbol,timeframe,source,receivedAt,marketState,now=Date.now()}) {
  validateCandles(candles);
  const freshness=marketFreshness({symbol,timeframe,lastCandleAt:candles.at(-1).time,receivedAt,marketState,now});
  const closes=candles.map(c=>c.close), structure=detectStructure(candles);
  const bb=bollingerBands(closes,20,2),stoch=stochastic(candles,14,3),trendStrength=adx(candles,14),cciSeries=cci(candles,20),ichi=ichimoku(candles); const indicators={ema20:ema(closes,20).at(-1)??null,ema50:ema(closes,50).at(-1)??null,atr14:atr(candles,14).at(-1)??null,rsi14:rsi(closes,14).at(-1)??null,macd:macd(closes).histogram.at(-1)??null,sar:parabolicSar(candles).at(-1)??null,bollinger:{middle:bb.middle.at(-1)??null,upper:bb.upper.at(-1)??null,lower:bb.lower.at(-1)??null},stochastic:{k:stoch.k.at(-1)??null,d:stoch.d.at(-1)??null},adx:{value:trendStrength.adx.at(-1)??null,plusDi:trendStrength.plusDi.at(-1)??null,minusDi:trendStrength.minusDi.at(-1)??null},cci20:cciSeries.at(-1)??null,ichimoku:ichi};
  const zones=detectZones(candles,{symbol,timeframe,source,receivedAt,now});
  const sourceAvailable=typeof source==='string'&&source.trim().length>0&&source.trim().toLowerCase()!=='unknown';
  const liveSignalsAllowed=sourceAvailable&&freshness.fresh&&freshness.enabledDay&&freshness.marketOpen;
  const liveBlockReason=!sourceAvailable?'Sumber feed tidak tersedia':!freshness.fresh?freshness.reason:!freshness.marketOpen?freshness.reason:!freshness.enabledDay?freshness.reason:null;
  const regime=classifyMarketRegime(candles),volatility=adaptiveVolatility(candles),noTrade=detectNoTrade({freshness,regime,volatility,indicators,candles});
  return {symbol,timeframe,source:sourceAvailable?source.trim():null,asOf:new Date(candles.at(-1).time).toISOString(),receivedAt:finite(receivedAt)?new Date(receivedAt).toISOString():null,freshness,structure,indicators,zones,regime,volatility,noTrade,sourceAvailable,liveSignalsAllowed,liveBlockReason};
}

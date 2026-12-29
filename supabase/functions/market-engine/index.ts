import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
const CORS={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS","Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"};
const reply=(v:unknown,s=200)=>new Response(JSON.stringify(v),{status:s,headers:CORS});
type Bar={openTime:string;open:number;high:number;low:number;close:number;volume?:number;tickVolume?:number;isOpen?:boolean};

// Bound multi-timeframe fan-out so one refresh cannot burst every provider at once.
async function mapWithConcurrency(jobs,limit=3){
 const workerCount=Math.min(jobs.length,Math.max(1,Math.floor(Number(limit)||1)));
 const results=new Array(jobs.length);
 let cursor=0;
 await Promise.all(Array.from({length:workerCount},async()=>{
  while(true){
   const index=cursor++;
   if(index>=jobs.length)return;
   results[index]=await jobs[index]();
  }
 }));
 return results;
}

async function getBrokerBars(admin:any,userId:string,symbol:string,timeframe:string,interval:string){
 const cutoff=new Date(Date.now()-30000).toISOString();
 const norm=(v:string)=>String(v||"").toUpperCase().replace(/[^A-Z0-9]/g,"");
 const {data:devices,error:de}=await admin.from("mt5_devices").select("id,symbol_name,last_seen_at")
  .eq("user_id",userId).eq("enabled",true).gte("last_seen_at",cutoff).order("last_seen_at",{ascending:false}).limit(30);
 if(de||!devices?.length)return null;
 const dev=devices.find((d:any)=>{const a=norm(d.symbol_name),b=norm(symbol);return a===b||a.startsWith(b)||b.startsWith(a);});
 if(!dev)return null;
 const {data,error}=await admin.from("mt5_market_ohlc_bars").select("open_time,open,high,low,close,tick_volume")
  .eq("device_id",dev.id).eq("symbol",dev.symbol_name).eq("timeframe",timeframe)
  .order("open_time",{ascending:false}).limit(180);
 if(error||!data||data.length<30)return null;
 const byTime=new Map<string,Bar>();
 for(const b of data){
  const bar:Bar={openTime:String(b.open_time||""),open:Number(b.open),high:Number(b.high),low:Number(b.low),close:Number(b.close),tickVolume:Number(b.tick_volume||0)};
  const stamp=Date.parse(bar.openTime);
  if(!Number.isFinite(stamp)||![bar.open,bar.high,bar.low,bar.close].every(v=>Number.isFinite(v)&&v>0))continue;
  if(bar.high<Math.max(bar.open,bar.close)||bar.low>Math.min(bar.open,bar.close)||bar.high<bar.low)continue;
  byTime.set(new Date(stamp).toISOString(),bar);
 }
 const bars=Array.from(byTime.values()).sort((a,b)=>Date.parse(a.openTime)-Date.parse(b.openTime));
 if(bars.length<30)return null;
 const mins:Record<string,number>={M1:1,M5:5,M15:15,M30:30,H1:60,H2:120,H4:240,H8:480,H12:720,D1:1440,W1:10080};
 const duration=mins[timeframe];if(!duration)return null;
 const age=Date.now()-Date.parse(bars[bars.length-1].openTime);
 if(!Number.isFinite(age)||age<0||age>duration*60000*3)return null;
 return {bars,source:"MT5_BROKER",device_id:dev.id,last_seen_at:dev.last_seen_at};
}

async function getBrokerQuote(_admin:any,_userId:string,symbol:string){
 const yahoo:Record<string,string>={BTCUSD:"BTC-USD",ETHUSD:"ETH-USD",SOLUSD:"SOL-USD",XAUUSD:"XAUUSD=X",EURUSD:"EURUSD=X",GBPUSD:"GBPUSD=X",USDJPY:"JPY=X",US30:"^DJI"};
 const parseBiQuote=async()=>{
  const res=await fetch("https://biquote.io/api/"+encodeURIComponent(symbol),{headers:{Accept:"application/json"},signal:AbortSignal.timeout(4500)});
  if(!res.ok)throw new Error("BiQuote HTTP "+res.status);
  const payload=await res.json();
  const q=(payload?.data&&typeof payload.data==="object"&&!Array.isArray(payload.data)?payload.data:
   payload?.result&&typeof payload.result==="object"&&!Array.isArray(payload.result)?payload.result:
   payload?.quote&&typeof payload.quote==="object"&&!Array.isArray(payload.quote)?payload.quote:
   Array.isArray(payload?.data)?payload.data[0]||{}:payload)||{};
  const bid=Number(q.bid??q.bestBid??q.b),ask=Number(q.ask??q.bestAsk??q.a);
  const quoteTime=q.timestamp??q.lastQuoteAt??q.time??q.updatedAt??q.updated_at??q.ts??q.datetime??payload?.timestamp??payload?.updatedAt??null;
  const rawTime=typeof quoteTime==="number"?quoteTime:String(quoteTime??"").trim();
  const parsedTime=typeof rawTime==="number"?(rawTime<1e12?rawTime*1000:rawTime):(/^\d{10,13}$/.test(rawTime)?(rawTime.length<=10?Number(rawTime)*1000:Number(rawTime)):Date.parse(rawTime));
  const rawAge=q.quoteAgeSeconds??q.quote_age_seconds??q.ageSeconds??q.age_seconds;
  const hasAge=rawAge!==null&&rawAge!==undefined&&rawAge!==""&&Number.isFinite(Number(rawAge));
  const timestampAge=Number.isFinite(parsedTime)?(Date.now()-parsedTime)/1000:Infinity;
  const providerAge=hasAge?Number(rawAge):null;
  // Never let a provider-supplied age make an older timestamp appear fresh.
  const age=hasAge&&Number.isFinite(timestampAge)?Math.max(providerAge,Math.max(0,timestampAge)):Math.max(0,timestampAge);
  const candidates=[q.mid,q.price,q.lastPrice,q.last,q.close,q.value,(Number.isFinite(bid)&&bid>0&&Number.isFinite(ask)&&ask>0?(bid+ask)/2:null),bid,ask];
  const mid=candidates.map(Number).find(v=>Number.isFinite(v)&&v>0)??NaN;
  const marketState=String(q.marketState??q.market_state??payload?.marketState??payload?.market_state??"").toUpperCase();
  if(!(mid>0)||!Number.isFinite(parsedTime)||parsedTime<=0||!Number.isFinite(timestampAge)||timestampAge< -5||!Number.isFinite(age)||(hasAge&&providerAge<0)||age<0||age>300||q.stale)throw new Error(mid>0?"BiQuote tick stale atau timestamp tidak valid.":"BiQuote tidak mengirim mid/price/bid/ask valid.");
  return {status:marketState==="CLOSED"?"CLOSED":"LIVE",symbol:q.symbol||payload?.symbol||symbol,bid:Number.isFinite(bid)&&bid>0?bid:mid,ask:Number.isFinite(ask)&&ask>0?ask:mid,mid,spread:Number.isFinite(Number(q.spread))?Number(q.spread):(ask>0&&bid>0?ask-bid:0),source:q.source||payload?.source||"BiQuote",timestamp:Number.isFinite(parsedTime)?new Date(parsedTime).toISOString():null,quote_age_seconds:age,market_state:marketState||"unknown",stale:false};
 };
 const parseYahoo=async()=>{
  const ticker=yahoo[symbol];if(!ticker)throw new Error("Tidak ada ticker fallback untuk simbol ini.");
  const url="https://query1.finance.yahoo.com/v8/finance/chart/"+encodeURIComponent(ticker)+"?range=1d&interval=1m";
  const r=await fetch(url,{headers:{Accept:"application/json","User-Agent":"Mozilla/5.0"},signal:AbortSignal.timeout(4500)});
  if(!r.ok)throw new Error("Fallback Yahoo HTTP "+r.status);
  const j=await r.json(),meta=j?.chart?.result?.[0]?.meta;
  const price=Number(meta?.regularMarketPrice),ts=Number(meta?.regularMarketTime),age=ts>0?Math.max(0,Date.now()/1000-ts):Infinity;
  if(!(price>0)||!Number.isFinite(age)||age>300)throw new Error("Fallback Yahoo stale/tidak memiliki timestamp valid ("+(Number.isFinite(age)?Math.round(age):"n/a")+" detik).");
  return {status:meta?.marketState==="CLOSED"?"CLOSED":"LIVE",symbol,mid:price,bid:price,ask:price,spread:0,source:"Yahoo Finance fallback",timestamp:new Date(ts*1000).toISOString(),quote_age_seconds:age,market_state:meta?.marketState||"unknown",stale:false,fallback:true};
 };
 const parseBinance=async()=>{
  if(symbol!=="BTCUSD")throw new Error("Binance fallback hanya untuk BTCUSD.");
  const endpoints=["https://data-api.binance.vision/api/v3/aggTrades?symbol=BTCUSDT&limit=1","https://api.binance.com/api/v3/aggTrades?symbol=BTCUSDT&limit=1"];
  const load=async(endpoint:string)=>{
   const res=await fetch(endpoint,{headers:{Accept:"application/json"},signal:AbortSignal.timeout(4500)});
   if(!res.ok)throw new Error("Binance quote HTTP "+res.status);
   const payload=await res.json(),trade=Array.isArray(payload)?payload[0]:null;
   const mid=Number(trade?.p),stamp=Number(trade?.T),age=stamp>0?(Date.now()-stamp)/1000:Infinity;
   if(!(mid>0)||!Number.isFinite(age)||age<0||age>300)throw new Error("Binance BTCUSDT tick stale/tidak valid.");
   return {status:"LIVE",symbol:"BTCUSD",bid:mid,ask:mid,mid,spread:0,source:"Binance BTCUSDT fallback",timestamp:new Date(stamp).toISOString(),quote_age_seconds:age,market_state:"OPEN",stale:false,fallback:true};
  };
  return await Promise.any(endpoints.map(load));
 };
 try{
  // Race independent providers: first fresh, valid quote wins; a slow primary no longer blocks fallback.
  const providers=[parseBiQuote(),parseYahoo()];if(symbol==="BTCUSD")providers.push(parseBinance());
  return await Promise.any(providers);
 }catch(e){
  const errors=(e instanceof AggregateError?e.errors:[e]).map(x=>x instanceof Error?x.message:String(x));
  return {status:"UNAVAILABLE",reason:errors.join(" · "),source:"BiQuote + Yahoo fallback",quote_age_seconds:null};
 }
}

function aggregateClosedHourlyBars(input:Bar[],hours:number,now=Date.now()):Bar[]{
 const span=hours*3600000,byTime=new Map<number,Bar>();
 for(const b of input){const t=Date.parse(b.openTime);if(!Number.isFinite(t)||![b.open,b.high,b.low,b.close].every(v=>Number.isFinite(v)&&v>0))continue;byTime.set(t,b);}
 const buckets=new Map<number,Bar[]>();
 for(const [t,b] of byTime){const bucket=Math.floor(t/span)*span;if(bucket+span>now)continue;const list=buckets.get(bucket)||[];list.push(b);buckets.set(bucket,list);}
 const out:Bar[]=[];
 for(const [bucket,list] of buckets){list.sort((a,b)=>Date.parse(a.openTime)-Date.parse(b.openTime));if(list.length!==hours)continue;let contiguous=true;for(let i=0;i<hours;i++){if(Date.parse(list[i].openTime)!==bucket+i*3600000){contiguous=false;break;}}if(!contiguous)continue;out.push({openTime:new Date(bucket).toISOString(),open:list[0].open,high:Math.max(...list.map(x=>x.high)),low:Math.min(...list.map(x=>x.low)),close:list[list.length-1].close});}
 return out.sort((a,b)=>Date.parse(a.openTime)-Date.parse(b.openTime));
}

async function getYahooOhlc(symbol:string,timeframe:string):Promise<Bar[]>{
 const ticker:Record<string,string>={BTCUSD:"BTC-USD",XAUUSD:"XAUUSD=X"};
 const intervals:Record<string,string>={M1:"1m",M5:"5m",M15:"15m",M30:"30m",H1:"60m",H2:"60m",H4:"60m",H8:"60m",H12:"60m",D1:"1d",W1:"1wk"};
 const ranges:Record<string,string>={M1:"5d",M5:"1mo",M15:"1mo",M30:"1mo",H1:"3mo",H2:"6mo",H4:"6mo",H8:"6mo",H12:"6mo",D1:"2y",W1:"5y"};
 const t=ticker[symbol],interval=intervals[timeframe];if(!t||!interval)return [];
 const url="https://query1.finance.yahoo.com/v8/finance/chart/"+encodeURIComponent(t)+"?range="+ranges[timeframe]+"&interval="+interval;
 const res=await fetch(url,{headers:{Accept:"application/json","User-Agent":"Mozilla/5.0"},signal:AbortSignal.timeout(12000)});
 if(!res.ok)throw new Error("Yahoo OHLC HTTP "+res.status);
 const result=(await res.json())?.chart?.result?.[0],times=result?.timestamp||[],q=result?.indicators?.quote?.[0];
 if(!q)throw new Error("Yahoo OHLC tidak menyediakan candle.");
 const barMs:Record<string,number>={M1:60000,M5:300000,M15:900000,M30:1800000,H1:3600000,H2:7200000,H4:14400000,H8:28800000,H12:43200000,D1:86400000,W1:604800000};
 const rows:Bar[]=times.map((ts:number,i:number)=>({openTime:new Date(ts*1000).toISOString(),open:Number(q.open?.[i]),high:Number(q.high?.[i]),low:Number(q.low?.[i]),close:Number(q.close?.[i])}))
  .filter(b=>[b.open,b.high,b.low,b.close].every(v=>Number.isFinite(v)&&v>0)&&Date.parse(b.openTime)+(barMs[timeframe]||60000)<=Date.now()).sort((a,b)=>Date.parse(a.openTime)-Date.parse(b.openTime));
 const hours:Record<string,number>={H2:2,H4:4,H8:8,H12:12};
 if(hours[timeframe])return aggregateClosedHourlyBars(rows,hours[timeframe]);
 return rows;
}
async function getBinanceOhlc(symbol:string,timeframe:string):Promise<Bar[]>{
 if(symbol!=="BTCUSD")return [];
 const intervals:Record<string,string>={M1:"1m",M5:"5m",M15:"15m",M30:"30m",H1:"1h",H2:"2h",H4:"4h",H8:"8h",H12:"12h",D1:"1d",W1:"1w"};
 const interval=intervals[timeframe];if(!interval)return [];
 const endpoints=["https://data-api.binance.vision/api/v3/klines?symbol=BTCUSDT&interval="+interval+"&limit=1000","https://api.binance.com/api/v3/klines?symbol=BTCUSDT&interval="+interval+"&limit=1000"];
 const load=async(endpoint:string)=>{
  const res=await fetch(endpoint,{headers:{Accept:"application/json"},signal:AbortSignal.timeout(10000)});
  if(!res.ok)throw new Error("Binance OHLC HTTP "+res.status);
  const payload=await res.json();if(!Array.isArray(payload))throw new Error("Binance OHLC payload tidak valid.");
  const now=Date.now();
  return payload.map((x:any)=>({openTime:new Date(Number(x[0])).toISOString(),open:Number(x[1]),high:Number(x[2]),low:Number(x[3]),close:Number(x[4]),volume:Number(x[5]),isOpen:Number(x[6])>=now}))
   .filter((b:Bar)=>Number.isFinite(Date.parse(b.openTime))&&[b.open,b.high,b.low,b.close].every(v=>Number.isFinite(v)&&v>0)&&b.high>=Math.max(b.open,b.close)&&b.low<=Math.min(b.open,b.close)&&!b.isOpen&&Date.parse(b.openTime)+(Number(xDuration(interval))||60000)<=now)
   .sort((a:Bar,b:Bar)=>Date.parse(a.openTime)-Date.parse(b.openTime));
 };
 return await Promise.any(endpoints.map(load));
}
function xDuration(interval:string){const m:Record<string,number>={"1m":60000,"5m":300000,"15m":900000,"30m":1800000,"1h":3600000,"2h":7200000,"4h":14400000,"8h":28800000,"12h":43200000,"1d":86400000,"1w":604800000};return m[interval]||60000;}
function normalizeProviderBars(payload:any,interval:string):Bar[]{
 const data=payload?.data, result=payload?.result;
 const rows=Array.isArray(payload)?payload:
  Array.isArray(payload?.bars)?payload.bars:
  Array.isArray(payload?.candles)?payload.candles:
  Array.isArray(payload?.ohlc)?payload.ohlc:
  Array.isArray(data?.bars)?data.bars:
  Array.isArray(data?.candles)?data.candles:
  Array.isArray(data?.ohlc)?data.ohlc:
  Array.isArray(data)?data:
  Array.isArray(result?.bars)?result.bars:
  Array.isArray(result?.candles)?result.candles:
  Array.isArray(result)?result:[];
 const duration:Record<string,number>={"1m":60000,"5m":300000,"15m":900000,"30m":1800000,"1h":3600000,"2h":7200000,"4h":14400000,"8h":28800000,"12h":43200000,"1d":86400000,"1w":604800000};
 const span=duration[interval]||60000,now=Date.now();
 return rows.map((x:any)=>{
  // Providers commonly return either named OHLC objects or positional rows:
  // [openTime, open, high, low, close, volume, closeTime].
  const positional=Array.isArray(x);
  const raw=positional?x[0]:(x.openTime??x.open_time??x.startTime??x.start_time??x.time??x.timestamp??x.t??x.date??"");
  const numeric=typeof raw==="number"?raw:(/^\d{10,13}$/.test(String(raw))?Number(raw):NaN);
  const stamp=Number.isFinite(numeric)?(numeric<1e12?numeric*1000:numeric):Date.parse(String(raw));
  const open=Number(positional?x[1]:(x.open??x.o)),high=Number(positional?x[2]:(x.high??x.h)),low=Number(positional?x[3]:(x.low??x.l)),close=Number(positional?x[4]:(x.close??x.c));
  const rawCloseTime=positional?x[6]:undefined;
  const closeTime=Number(rawCloseTime);
  const arrayStillOpen=Number.isFinite(closeTime)&&closeTime>1e12&&closeTime>=now;
  const flag=positional?arrayStillOpen:(x.isOpen??x.is_open??x.closed===false);
  const isOpen=flag===true||String(flag).toLowerCase()==="true";
  return {openTime:Number.isFinite(stamp)?new Date(stamp).toISOString():"",open,high,low,close,volume:Number(positional?x[5]:(x.volume??x.v??0)),tickVolume:Number(positional?x[5]:(x.tickVolume??x.tick_volume??0)),isOpen};
 }).filter((b:Bar)=>Number.isFinite(Date.parse(b.openTime))&&[b.open,b.high,b.low,b.close].every(v=>Number.isFinite(v)&&v>0)&&b.high>=Math.max(b.open,b.close)&&b.low<=Math.min(b.open,b.close)&&!b.isOpen&&Date.parse(b.openTime)+span<=now)
 .sort((a:Bar,b:Bar)=>Date.parse(a.openTime)-Date.parse(b.openTime));
}
async function persistMarketBars(admin:any,symbol:string,interval:string,bars:Bar[],source:string){
 if(!bars.length)return {stored:0};
 const fetchedAt=new Date().toISOString();
 const rows=bars.slice(-300).map(b=>({symbol,timeframe:interval,open_time:b.openTime,open:b.open,high:b.high,low:b.low,close:b.close,volume:Number.isFinite(Number(b.volume))?Number(b.volume):null,tick_volume:Number.isFinite(Number(b.tickVolume))?Number(b.tickVolume):null,source,fetched_at:fetchedAt}));
 const {error}=await admin.from("market_ohlc_bars").upsert(rows,{onConflict:"symbol,timeframe,open_time",ignoreDuplicates:false});
 if(error)throw error;
 return {stored:rows.length,fetched_at:fetchedAt};
}
function ema(v:number[],p:number){if(v.length<p)return null;const k=2/(p+1);let x=v.slice(0,p).reduce((a,b)=>a+b,0)/p;for(let i=p;i<v.length;i++)x=v[i]*k+x*(1-k);return x}
function rsi(values:number[],period=14){
 if(!Number.isInteger(period)||period<1||values.length<period+1)return null;
 let gain=0,loss=0;
 for(let i=1;i<=period;i++){const d=values[i]-values[i-1];if(d>0)gain+=d;else loss-=d;}
 let avgGain=gain/period,avgLoss=loss/period;
 for(let i=period+1;i<values.length;i++){const d=values[i]-values[i-1];avgGain=(avgGain*(period-1)+Math.max(0,d))/period;avgLoss=(avgLoss*(period-1)+Math.max(0,-d))/period;}
 if(avgLoss===0)return 100;
 return 100-100/(1+avgGain/avgLoss);
}
function macd(values:number[]){if(values.length<35)return null;const fast=values.map((_,i)=>ema(values.slice(0,i+1),12)),slow=values.map((_,i)=>ema(values.slice(0,i+1),26));const line=values.map((_,i)=>fast[i]!==null&&slow[i]!==null?fast[i]!-slow[i]!:NaN).filter(Number.isFinite);if(line.length<9)return null;const signal=ema(line,9);return signal===null?null:{line:line[line.length-1],signal,histogram:line[line.length-1]-signal};}
function stochastic(bars:Bar[],period=14){if(bars.length<period)return null;const w=bars.slice(-period),lo=Math.min(...w.map(b=>b.low)),hi=Math.max(...w.map(b=>b.high));return hi===lo?50:(bars[bars.length-1].close-lo)/(hi-lo)*100;}
function parabolicSar(bars:Bar[]){if(bars.length<5)return null;let bull=bars[1].close>=bars[0].close,af=.02,ep=bull?Math.max(bars[0].high,bars[1].high):Math.min(bars[0].low,bars[1].low),sar=bull?Math.min(bars[0].low,bars[1].low):Math.max(bars[0].high,bars[1].high);for(let i=2;i<bars.length;i++){sar=sar+af*(ep-sar);if(bull){sar=Math.min(sar,bars[i-1].low,bars[i-2].low);if(bars[i].low<sar){bull=false;sar=ep;ep=bars[i].low;af=.02;}else if(bars[i].high>ep){ep=bars[i].high;af=Math.min(.2,af+.02);}}else{sar=Math.max(sar,bars[i-1].high,bars[i-2].high);if(bars[i].high>sar){bull=true;sar=ep;ep=bars[i].high;af=.02;}else if(bars[i].low<ep){ep=bars[i].low;af=Math.min(.2,af+.02);}}}return {value:sar,bias:bars[bars.length-1].close>sar?"BULLISH":"BEARISH"};}

function fibonacciGoldenPocket(bars:Bar[]){
 const w=bars.slice(-80);
 if(w.length<10)return {valid:false,direction:"NEUTRAL",swing_low:null,swing_high:null,pocket_low:null,pocket_high:null,reason:"Minimal 10 candle belum tersedia."};
 let lo=-1,hi=-1,bestRange=0,bestRecent=-1;
 for(let i=0;i<w.length;i++)for(let j=0;j<w.length;j++){
  if(i===j)continue;
  const range=w[j].high-w[i].low,recent=Math.max(i,j);
  if(Number.isFinite(range)&&range>bestRange&&(range>0)||Number.isFinite(range)&&range===bestRange&&recent>bestRecent){
   if(range>0){lo=i;hi=j;bestRange=range;bestRecent=recent;}
  }
 }
 if(lo<0||hi<0)return {valid:false,direction:"NEUTRAL",swing_low:null,swing_high:null,pocket_low:null,pocket_high:null,reason:"Belum ditemukan pasangan swing low/high yang terurut."};
 const low=w[lo].low,high=w[hi].high,range=bestRange,bullish=lo<hi,direction=bullish?"BULLISH":"BEARISH";
 const p1=bullish?high-range*.786:low+range*.618;
 const p2=bullish?high-range*.618:low+range*.786;
 return {valid:true,direction,swing_low:+low.toPrecision(10),swing_high:+high.toPrecision(10),pocket_low:+Math.min(p1,p2).toPrecision(10),pocket_high:+Math.max(p1,p2).toPrecision(10),retracement:"0.618–0.786",basis:"80 candle terakhir; pasangan swing low/high berbeda candle dan terurut",low_time:w[lo].openTime,high_time:w[hi].openTime};
}
function buildConfluence(bars:Bar[],trend:string,structure:string,sweepHigh:boolean,sweepLow:boolean,fvgs:any[],demand:any,supply:any,atr:number|null,chochUp:boolean,chochDown:boolean,quote:any=null){
 const closes=bars.map(b=>b.close),last=bars[bars.length-1],r=rsi(closes),m=macd(closes),k=stochastic(bars),ps=parabolicSar(bars);
 const basis=closes.slice(-20).reduce((a,b)=>a+b,0)/20,sd=Math.sqrt(closes.slice(-20).reduce((a,b)=>a+(b-basis)**2,0)/20),upper=basis+2*sd,lower=basis-2*sd;
 const adxCalc=()=>{
  const n=14;
  if(bars.length<2*n+1)return null;
  const tr:number[]=Array(bars.length).fill(0),plus:number[]=Array(bars.length).fill(0),minus:number[]=Array(bars.length).fill(0);
  for(let i=1;i<bars.length;i++){
   const up=bars[i].high-bars[i-1].high,down=bars[i-1].low-bars[i].low;
   tr[i]=Math.max(bars[i].high-bars[i].low,Math.abs(bars[i].high-bars[i-1].close),Math.abs(bars[i].low-bars[i-1].close));
   plus[i]=up>down&&up>0?up:0;minus[i]=down>up&&down>0?down:0;
  }
  let trSm=0,plusSm=0,minusSm=0;
  for(let i=1;i<=n;i++){trSm+=tr[i];plusSm+=plus[i];minusSm+=minus[i];}
  const dx:number[]=[];
  const readDi=()=>({pdi:trSm>0?100*plusSm/trSm:0,mdi:trSm>0?100*minusSm/trSm:0});
  let di=readDi();dx.push((di.pdi+di.mdi)>0?100*Math.abs(di.pdi-di.mdi)/(di.pdi+di.mdi):0);
  for(let i=n+1;i<bars.length;i++){
   trSm=trSm-trSm/n+tr[i];plusSm=plusSm-plusSm/n+plus[i];minusSm=minusSm-minusSm/n+minus[i];
   di=readDi();dx.push((di.pdi+di.mdi)>0?100*Math.abs(di.pdi-di.mdi)/(di.pdi+di.mdi):0);
  }
  if(dx.length<n)return null;
  let adxValue=dx.slice(0,n).reduce((a,b)=>a+b,0)/n;
  for(let i=n;i<dx.length;i++)adxValue=((adxValue*(n-1))+dx[i])/n;
  return {adx:adxValue,pdi:di.pdi,mdi:di.mdi};
 };
 const adx=adxCalc();
 const cciCalc=()=>{
  if(bars.length<20)return null;const w=bars.slice(-20),tp=w.map(b=>(b.high+b.low+b.close)/3),mean=tp.reduce((a,b)=>a+b,0)/tp.length,dev=tp.reduce((a,b)=>a+Math.abs(b-mean),0)/tp.length;
  return dev?((tp.at(-1)!-mean)/(.015*dev)):0;
 };
 const cci=cciCalc();
 const ichimoku=()=>{
  if(bars.length<52)return null;const mid=(n:number)=>{const w=bars.slice(-n);return (Math.max(...w.map(b=>b.high))+Math.min(...w.map(b=>b.low)))/2;};
  const tenkan=mid(9),kijun=mid(26),spanA=(tenkan+kijun)/2,spanB=mid(52),cloudTop=Math.max(spanA,spanB),cloudBottom=Math.min(spanA,spanB),close=last.close;
  return {tenkan,kijun,spanA,spanB,cloudTop,cloudBottom,bias:close>cloudTop&&tenkan>kijun?"BULLISH":close<cloudBottom&&tenkan<kijun?"BEARISH":"NEUTRAL"};
 };
 const ichi=ichimoku();
 const methods:any[]=[];const add=(method:string,bias:string,detail:string,weight:number,active=true)=>methods.push({method,bias,detail,weight,active});
 add("EMA 20/50",trend==="BULLISH"?"BULLISH":trend==="BEARISH"?"BEARISH":"NEUTRAL","Arah close dan susunan EMA20/EMA50.",2,true);
 add("RSI 14",r===null?"NEUTRAL":r<35?"BULLISH":r>65?"BEARISH":"NEUTRAL",r===null?"Data belum cukup.":"RSI "+r.toFixed(1)+"; ekstrem <35/>65.",1,r!==null);
 const macdHistogram=Number(m?.histogram),macdReady=!!m&&Number.isFinite(macdHistogram);
 add("MACD 12/26/9",!macdReady?"NEUTRAL":macdHistogram>0?"BULLISH":macdHistogram<0?"BEARISH":"NEUTRAL",!macdReady?"Data MACD belum lengkap.":"Histogram "+macdHistogram.toPrecision(5)+".",1,macdReady);
 add("Stochastic 14",k===null?"NEUTRAL":k<20?"BULLISH":k>80?"BEARISH":"NEUTRAL",k===null?"Data belum cukup.":"%K "+k.toFixed(1)+"; ekstrem <20/>80.",1,k!==null);
 const sarValue=Number(ps?.value),sarReady=!!ps&&Number.isFinite(sarValue);
 add("Parabolic SAR",sarReady?(ps?.bias||"NEUTRAL"):"NEUTRAL",sarReady?"SAR "+sarValue.toPrecision(8)+".":"Data Parabolic SAR belum lengkap.",1,sarReady);
 add("Bollinger 20,2",last.close<lower?"BULLISH":last.close>upper?"BEARISH":"NEUTRAL","Close dibanding band dua deviasi.",1,bars.length>=20);
 add("BOS / struktur",structure.includes("BULLISH")||structure==="HH + HL"?"BULLISH":structure.includes("BEARISH")||structure==="LH + LL"?"BEARISH":"NEUTRAL",structure==="STRUCTURE FORMING"?"Pemindai struktur aktif; menunggu swing terkonfirmasi.":structure,2,bars.length>=10);
 add("Liquidity sweep",sweepLow?"BULLISH":sweepHigh?"BEARISH":"NEUTRAL",sweepLow?"Sweep low lalu close kembali di atas level.":sweepHigh?"Sweep high lalu close kembali di bawah level.":"Pemindai liquidity aktif; belum ada sweep terkonfirmasi.",2,bars.length>=10);
 const fb=fvgs.some(x=>x.type==="BULLISH FVG")&&!fvgs.some(x=>x.type==="BEARISH FVG")?"BULLISH":fvgs.some(x=>x.type==="BEARISH FVG")&&!fvgs.some(x=>x.type==="BULLISH FVG")?"BEARISH":"NEUTRAL";
 add("FVG aktif",fb,fvgs.length?fvgs.map(x=>x.type).join(", "):"Pemindai FVG aktif; belum ada imbalance aktif.",1,bars.length>=10);
 add("Order block / supply-demand",demand&&!supply?"BULLISH":supply&&!demand?"BEARISH":"NEUTRAL",demand&&!supply?"Demand dari base sebelum displacement bullish.":supply&&!demand?"Supply dari base sebelum displacement bearish.":"Pemindai order block aktif; zona belum memberi arah tunggal.",1,bars.length>=10);
 add("ADX / directional movement",!adx?"NEUTRAL":adx.adx<18?"NEUTRAL":adx.pdi>adx.mdi?"BULLISH":"BEARISH",!adx?"Data belum cukup untuk ADX14.":"ADX14 "+adx.adx.toFixed(1)+" · +DI "+adx.pdi.toFixed(1)+" · -DI "+adx.mdi.toFixed(1)+".",1,!!adx);
 add("CCI 20",cci===null?"NEUTRAL":cci< -100?"BEARISH":cci>100?"BULLISH":"NEUTRAL",cci===null?"Data belum cukup untuk CCI20.":"CCI "+cci.toFixed(1)+"; ekstrem ±100.",1,cci!==null);
 const ichiValues=[ichi?.tenkan,ichi?.kijun,ichi?.cloudBottom,ichi?.cloudTop].map(Number),ichiReady=!!ichi&&ichiValues.every(Number.isFinite);
 add("Ichimoku 9/26/52",ichiReady?(ichi?.bias||"NEUTRAL"):"NEUTRAL",!ichiReady?"Data Ichimoku belum lengkap untuk cloud 52 candle.":"Tenkan "+ichiValues[0].toPrecision(6)+" · Kijun "+ichiValues[1].toPrecision(6)+" · Cloud "+ichiValues[2].toPrecision(6)+"–"+ichiValues[3].toPrecision(6)+".",1,ichiReady);
 const fib=fibonacciGoldenPocket(bars),fibBias=fib.valid?fib.direction:"NEUTRAL";
 add("Fibonacci Golden Pocket 0.618–0.786",fibBias,fib.valid?"Pocket "+fib.pocket_low+"–"+fib.pocket_high+"; swing "+fib.swing_low+"–"+fib.swing_high+".":"Swing Fibonacci belum valid.",2,fib.valid);

 const quoteMid=Number(quote?.mid),quoteAge=Number(quote?.quote_age_seconds);
 const quoteLive=quote?.status==="LIVE"&&quote?.stale===false&&Number.isFinite(quoteMid)&&quoteMid>0&&Number.isFinite(quoteAge)&&quoteAge>=0&&quoteAge<=300;
 const atrReady=atr!==null&&Number.isFinite(atr)&&atr>0;
 // Each directional method receives a transparent ATR reference plan. It is WATCH by default;
 // READY only means a fresh quote is inside the reference zone and the last closed candle agrees.
 // These plans are never activated trades and never bypass the five-gate confluence decision.
 for(const method of methods){
  const bias=String(method.bias||"").toUpperCase();
  if(!method.active||!atrReady||!["BULLISH","BEARISH"].includes(bias)){method.setup_plan=null;continue;}
  const side=bias==="BULLISH"?"BUY":"SELL",entry=last.close,stopDistance=atr*1.5;
  const zoneLow=+(entry-atr*.15).toPrecision(10),zoneHigh=+(entry+atr*.15).toPrecision(10);
  const sl=side==="BUY"?entry-stopDistance:entry+stopDistance;
  const target=(multiple:number)=>side==="BUY"?entry+stopDistance*multiple:entry-stopDistance*multiple;
  const candleConfirmed=side==="BUY"?last.close>last.open:last.close<last.open;
  const quoteInZone=quoteLive&&quoteMid>=zoneLow&&quoteMid<=zoneHigh;
  const status=quoteInZone&&candleConfirmed?"READY":"WATCH";
  const reason=!quoteLive?"Menunggu quote LIVE yang timestamp-nya valid (maksimal 5 menit).":
   !quoteInZone?"Quote LIVE berada di luar zona referensi; tunggu harga mendekat.":
   !candleConfirmed?"Candle tertutup terakhir belum mengonfirmasi arah metode.":
   "Quote LIVE berada di zona referensi dan candle searah; tetap menunggu validasi konfluensi utama.";
  method.setup_plan={status,side,reference_entry:+entry.toPrecision(10),entry_zone:{low:zoneLow,high:zoneHigh},
   sl:+sl.toPrecision(10),tp1:+target(1).toPrecision(10),tp2:+target(2).toPrecision(10),tp3:+target(3).toPrecision(10),
   risk_reward:{tp1:1,tp2:2,tp3:3},atr:+atr.toPrecision(10),quote_status:quoteLive?"LIVE":"NOT_LIVE",
   quote_age_seconds:quoteLive?quoteAge:null,candle_confirmed:candleConfirmed,activated:false,
   basis:"Referensi candle tertutup + ATR(14) × 1.5; bukan order atau entry aktif.",
   reason};
 }
 const active=methods.filter(x=>x.active),bull=active.filter(x=>x.bias==="BULLISH").reduce((a,x)=>a+x.weight,0),bear=active.filter(x=>x.bias==="BEARISH").reduce((a,x)=>a+x.weight,0),total=active.reduce((a,x)=>a+x.weight,0),score=total?Math.round(Math.max(bull,bear)/total*100):0;

 const enough=active.length>=7&&atr!==null&&total>0,proposed=enough&&score>=65&&Math.abs(bull-bear)>=3?(bull>bear?"BUY":"SELL"):"WAIT";
 const side=proposed==="BUY"?"BULLISH":proposed==="SELL"?"BEARISH":"NEUTRAL",zone=side==="BULLISH"?demand:side==="BEARISH"?supply:null,opposing=side==="BULLISH"?supply:side==="BEARISH"?demand:null;
 const touches=zone&&zone.formed_at?bars.filter((b,i)=>i>bars.findIndex(x=>x.openTime===zone.formed_at)&&b.low<=zone.high&&b.high>=zone.low).length:Infinity;
 const zoneFresh=!!zone&&touches<=2;
 const fvgNear=!!zone&&fvgs.some(g=>{const gap=Math.max(0,Math.max(zone.low-g.high,g.low-zone.high));return gap<=Math.max((atr||0)*.5,last.close*.00005);});
 const fibAligned=!!zone&&fib.valid&&fib.direction===side&&fib.pocket_low<=zone.high&&fib.pocket_high>=zone.low;
 const structureConfirmed=side==="BULLISH"?chochUp:side==="BEARISH"?chochDown:false;
 const liquiditySweep=side==="BULLISH"?sweepLow:side==="BEARISH"?sweepHigh:false;
 const entry=last.close,stopDistance=atr&&atr>0?atr*1.5:NaN,targetDistance=side==="BULLISH"&&opposing?Number(opposing.low)-entry:side==="BEARISH"&&opposing?entry-Number(opposing.high):NaN,rr=Number.isFinite(targetDistance)&&stopDistance>0?targetDistance/stopDistance:NaN;
 const gates=[
  {key:"fresh_zone",label:"Zona SnD fresh",passed:zoneFresh,detail:zone?("Retest terhitung "+touches+" kali; batas maksimal 2."):"Zona searah belum tersedia."},
  {key:"fvg_near_poi",label:"Imbalance / FVG dekat POI",passed:fvgNear,detail:fvgNear?"FVG aktif berada di dalam/dekat zona.":"FVG aktif belum ditemukan di sekitar zona."},
  {key:"fibonacci_golden_pocket",label:"Fibonacci Golden Pocket 0.618–0.786",passed:fibAligned,detail:fib.valid?"Pocket "+fib.pocket_low+"–"+fib.pocket_high+(fibAligned?" bertemu POI.":" belum bertemu POI searah."):"Swing Fibonacci belum valid."},
  {key:"liquidity_sweep_choch",label:"Liquidity sweep + Structure Flip / CHoCH",passed:liquiditySweep&&structureConfirmed,detail:(liquiditySweep?"Liquidity sweep terdeteksi.":"Liquidity sweep belum terkonfirmasi.")+" "+(structureConfirmed?"CHoCH searah terkonfirmasi.":"CHoCH searah belum terkonfirmasi.")},
  {key:"risk_reward",label:"Risk:Reward minimal 1:2 ke liquidity target",passed:Number.isFinite(rr)&&rr>=2,detail:Number.isFinite(rr)?"RR "+rr.toFixed(2)+":1.":"Target liquidity lawan atau jarak risiko belum valid."}
 ];
 const setupValidation={side,all_passed:gates.every(g=>g.passed),passed_count:gates.filter(g=>g.passed).length,required_count:gates.length,gates,fibonacci:fib};
 const decision=proposed!=="WAIT"&&setupValidation.all_passed?proposed:"WAIT";

 const setup=decision!=="WAIT"&&atr!==null&&atr>0?(()=>{const entry=last.close,stopDistance=atr*1.5,side=decision as "BUY"|"SELL",sl=side==="BUY"?entry-stopDistance:entry+stopDistance;const target=(r:number)=>side==="BUY"?entry+stopDistance*r:entry-stopDistance*r;return {symbol:null,side,timeframe:null,entry,entry_zone:{low:+(entry-atr*.15).toPrecision(10),high:+(entry+atr*.15).toPrecision(10)},sl:+sl.toPrecision(10),tp1:+target(1).toPrecision(10),tp2:+target(2).toPrecision(10),tp3:+target(3).toPrecision(10),risk_reward:{tp1:1,tp2:2,tp3:3},basis:"ATR(14) risk model; entry at last closed candle; requires quote/spread and structure validation before activation.",status:"CANDIDATE_NOT_ACTIVATED",freshness_minutes:10};})():null;
 return {decision,setup,alignment_score_pct:score,confidence_pct:null,confidence_status:"NOT_CALIBRATED",bullish_weight:bull,bearish_weight:bear,active_method_count:active.length,required_method_count:14,atr,methods,setup_validation:setupValidation,fibonacci:fib,reason:!enough?"Data/metode aktif belum cukup.":decision==="WAIT"?"Confluence belum melewati ambang dan selisih bobot minimum.":"Metode aktif searah; kandidat setup ATR dihitung tetapi belum diaktifkan sebelum validasi quote, spread, dan struktur.",disclaimer:"Alignment score adalah keselarasan aturan, bukan probabilitas profit. Confidence dinonaktifkan sampai model diuji out-of-sample setelah biaya."};
}
function metrics(bars:Bar[]){
 const closes=bars.map(x=>x.close),fast=closes.map((_,i)=>ema(closes.slice(0,i+1),20)),slow=closes.map((_,i)=>ema(closes.slice(0,i+1),50));
 const trades:{side:string;entryTime:string;exitTime:string;entry:number;exit:number;returnPct:number}[]=[];
 let position:{side:"LONG"|"SHORT";entry:number;entryTime:string}|null=null;
 for(let i=51;i<bars.length-1;i++){
  const prev=(fast[i-1]??0)-(slow[i-1]??0),now=(fast[i]??0)-(slow[i]??0);
  const cross=prev<=0&&now>0?"LONG":prev>=0&&now<0?"SHORT":null;
  const fill=bars[i+1].open;
  if(position&&cross&&cross!==position.side){
   const ret=(position.side==="LONG"?(fill-position.entry)/position.entry:(position.entry-fill)/position.entry)*100;
   trades.push({side:position.side,entryTime:position.entryTime,exitTime:bars[i+1].openTime,entry:position.entry,exit:fill,returnPct:+ret.toFixed(4)});
   position=null;
  }
  if(!position&&cross)position={side:cross,entry:fill,entryTime:bars[i+1].openTime};
 }
 if(position){const last=bars[bars.length-1],ret=(position.side==="LONG"?(last.close-position.entry)/position.entry:(position.entry-last.close)/position.entry)*100;trades.push({side:position.side,entryTime:position.entryTime,exitTime:last.openTime,entry:position.entry,exit:last.close,returnPct:+ret.toFixed(4)});}
 const wins=trades.filter(t=>t.returnPct>0),losses=trades.filter(t=>t.returnPct<=0),grossWin=wins.reduce((a,t)=>a+t.returnPct,0),grossLoss=Math.abs(losses.reduce((a,t)=>a+t.returnPct,0));
 let equity=100,peak=100,maxDd=0;for(const t of trades){equity*=1+t.returnPct/100;peak=Math.max(peak,equity);maxDd=Math.max(maxDd,(peak-equity)/peak*100);}
 return {strategy:"EMA20/EMA50 crossover; entry at next candle open; exit on reverse crossover",trade_count:trades.length,wins:wins.length,losses:losses.length,win_rate_pct:trades.length?+(wins.length/trades.length*100).toFixed(2):null,profit_factor:grossLoss?+(grossWin/grossLoss).toFixed(3):grossWin?null:0,net_return_pct:+(equity-100).toFixed(2),max_drawdown_pct:+maxDd.toFixed(2),sample_start:bars[0].openTime,sample_end:bars[bars.length-1].openTime,candle_count:bars.length,cost_model:"NOT_INCLUDED",warning:"Hasil gross sebelum spread, komisi, swap, slippage, dan latency. Bukan jaminan performa live.",recent_trades:trades.slice(-20)};
}
Deno.serve(async(req)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:CORS});
 if(req.method!=="POST")return reply({error:"POST required"},405);
 try{
  const url=Deno.env.get("SUPABASE_URL")!,anon=Deno.env.get("SUPABASE_ANON_KEY")!,service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const auth=req.headers.get("Authorization")||"";
  const body=await req.json();
  const admin=createClient(url,service,{auth:{persistSession:false}});
  const internalCall=auth===`Bearer ${service}`&&typeof body.internal_user_id==="string";
  let userId="";
  if(internalCall){userId=String(body.internal_user_id);}
  else{
   if(!auth.startsWith("Bearer "))return reply({error:"Login required"},401);
   const userClient=createClient(url,anon,{global:{headers:{Authorization:auth}},auth:{persistSession:false}});
   const {data:ud,error:ue}=await userClient.auth.getUser();if(ue||!ud.user)return reply({error:"Invalid session"},401);
   userId=ud.user.id;
  }
  const symbol=String(body.symbol||"XAUUSD").split(/[—–-]/)[0].trim().toUpperCase();
  if(!["XAUUSD","BTCUSD","EURUSD","GBPUSD","USDJPY","US30","ETHUSD","SOLUSD"].includes(symbol))return reply({error:"Unsupported symbol"},400);

  // Quote lookup must not block the multi-timeframe candle fan-out.
  // Start it concurrently; candle analysis can progress while quote providers respond.
  const brokerQuotePromise=(body.action==="broker_quote"||body.action==="smc_multi_timeframe")?getBrokerQuote(admin,userId,symbol):Promise.resolve(null);
  if(body.action==="broker_quote"){
   const brokerQuote=await brokerQuotePromise;
   return reply({symbol,broker_quote:brokerQuote,generated_at:new Date().toISOString()});
  }
  if(body.action==="smc_multi_timeframe"){
   const tfMap:Record<string,string>={M1:"1m",M5:"5m",M15:"15m",M30:"30m",H1:"1h",H2:"2h",H4:"4h",H8:"8h",H12:"12h",D1:"1d",W1:"1w"};
   const selected=String(body.timeframe||"M15").toUpperCase();
   if(!tfMap[selected])return reply({error:"Unsupported timeframe"},400);
   const [{data:profile,error:profileError},{data:subscription,error:subscriptionError}]=await Promise.all([
    admin.from("profiles").select("role").eq("id",userId).maybeSingle(),
    admin.from("subscriptions").select("status,ends_at,plans(code)").eq("user_id",userId).eq("status","active").gt("ends_at",new Date().toISOString()).order("ends_at",{ascending:false}).limit(1).maybeSingle()
   ]);
   if(profileError||subscriptionError)return reply({error:"Akses paket SMC tidak dapat diverifikasi. Coba lagi."},503);
   const role=String(profile?.role||"").toLowerCase().trim().replace(/[\s-]+/g,"_");
   const planCode=String((subscription?.plans as any)?.code||"").toLowerCase();
   const privileged=["owner","admin","super_admin"].includes(role);
   if(!privileged&&!["pro","elite"].includes(planCode))return reply({error:"SMC multi-timeframe hanya tersedia untuk paket Pro dan Elite aktif. Silakan upgrade paket."},403);
   const tasks=Object.entries(tfMap).map(([label,interval])=>async()=>{
    let feedDiagnostics:any={};
    try{
    let feedSource="BIQUOTE_WEB";
    const syntheticHours:Record<string,number>={H2:2,H4:4,H8:8,H12:12};
    const aggregateHours=syntheticHours[label]||0;
    const requestInterval=aggregateHours?"1h":label==="W1"?"1d":interval;
    const u=new URL("https://biquote.io/api/"+encodeURIComponent(symbol)+"/ohlc");
    u.searchParams.set("interval",requestInterval);u.searchParams.set("limit",aggregateHours?"1000":"300");
    let bars:Bar[]=[];
    let biquoteError:string|null=null;
    let yahooFallbackError:string|null=null;
    let binanceFallbackError:string|null=null;
    let mt5FallbackError:string|null=null;
    const timeframeMs:Record<string,number>={M1:60000,M5:300000,M15:900000,M30:1800000,H1:3600000,H2:7200000,H4:14400000,H8:28800000,H12:43200000,D1:86400000,W1:604800000};
    const requestBars=async()=>{
     const primary=async()=>{
      const u=new URL("https://biquote.io/api/"+encodeURIComponent(symbol)+"/ohlc");
      u.searchParams.set("interval",requestInterval);u.searchParams.set("limit",aggregateHours?"1000":"300");
      const res=await fetch(u,{headers:{Accept:"application/json"},signal:AbortSignal.timeout(9000)});
      if(!res.ok)throw Error("BiQuote OHLC HTTP "+res.status);
      let result=normalizeProviderBars(await res.json(),requestInterval);
      if(aggregateHours&&result.length)result=aggregateClosedHourlyBars(result,aggregateHours);
      if(label==="W1"){
       // BiQuote documents OHLC intervals only through 1d. Build W1 from
       // completed daily candles rather than requesting the unsupported 1w interval.
       const weeks=new Map<string,Bar>();
       for(const d of result){const dt=new Date(d.openTime),day=(dt.getUTCDay()+6)%7,key=new Date(Date.UTC(dt.getUTCFullYear(),dt.getUTCMonth(),dt.getUTCDate()-day)).toISOString(),prev=weeks.get(key);if(!prev)weeks.set(key,{openTime:key,open:d.open,high:d.high,low:d.low,close:d.close});else{prev.high=Math.max(prev.high,d.high);prev.low=Math.min(prev.low,d.low);prev.close=d.close;}}
       result=Array.from(weeks.values()).filter(w=>Date.parse(w.openTime)+604800000<=Date.now()).sort((a,b)=>Date.parse(a.openTime)-Date.parse(b.openTime));
      }
      return {bars:result,source:"BIQUOTE_WEB"};
     };
     const yahoo=async()=>{const result=await getYahooOhlc(symbol,label);if(!result.length)throw Error("Yahoo tidak mengembalikan candle tertutup.");return {bars:result,source:"YAHOO_FINANCE_FALLBACK"};};
     const binance=async()=>{const result=await getBinanceOhlc(symbol,label);if(!result.length)throw Error("Binance tidak mengembalikan candle tertutup.");return {bars:result,source:"BINANCE_BTCUSDT_FALLBACK"};};
     // A recently-seen, authenticated MT5 device is a first-class OHLC fallback.
     // The helper enforces device ownership, symbol match, >=30 bars and timeframe freshness.
     const mt5=async()=>{const result=await getBrokerBars(admin,userId,symbol,label,interval);if(!result?.bars?.length)throw Error("Tidak ada candle MT5 fresh untuk simbol/timeframe ini.");return {bars:result.bars,source:result.source};};
     // Query independent providers together so a slow primary cannot hold up
     // a fresh fallback. The timeframe fan-out is already bounded to three workers.
     const jobs=[primary(),yahoo(),...(symbol==="BTCUSD"?[binance()]:[]),mt5()];
     const settled=await Promise.allSettled(jobs);
     const providerNames=["BiQuote","Yahoo Finance","Binance BTCUSDT","MT5 broker"];
     const candidates:{bars:Bar[];source:string;age:number}[]=[];
     settled.forEach((item,i)=>{
      if(item.status==="rejected"){
       const message=item.reason instanceof Error?item.reason.message:String(item.reason);
       if(i===0)biquoteError=message;else if(i===1)yahooFallbackError=message;else if(symbol==="BTCUSD"&&i===2)binanceFallbackError=message;else mt5FallbackError=message;
       return;
      }
      const value=item.value,latest=value.bars[value.bars.length-1],age=latest?Date.now()-Date.parse(latest.openTime):Infinity;
      const fresh=Number.isFinite(age)&&age>=0&&age<=(timeframeMs[label]||60000)*3;
      if(value.bars.length>=30&&fresh)candidates.push({bars:value.bars,source:value.source,age});
      else{
       const reason=providerNames[i]+" candle tidak cukup/terlambat: "+value.bars.length+" candle.";
       if(i===0)biquoteError=reason;else if(i===1)yahooFallbackError=reason;else if(symbol==="BTCUSD"&&i===2)binanceFallbackError=reason;else mt5FallbackError=reason;
      }
     });
     candidates.sort((a,b)=>a.age-b.age);
     if(candidates.length){bars=candidates[0].bars;feedSource=candidates[0].source;}
    };
    await requestBars();
    const primaryAge=bars.length?Date.now()-Date.parse(bars[bars.length-1].openTime):Infinity;
    const primaryStale=!Number.isFinite(primaryAge)||primaryAge<0||primaryAge>(timeframeMs[label]||60000)*3;
    // Last-resort verified database cache: use previously persisted OHLC when both live providers fail.
    if(bars.length<30||primaryStale){
     try{
      const cached=await admin.from("market_ohlc_bars").select("open_time,open,high,low,close").eq("symbol",symbol).eq("timeframe",interval).order("open_time",{ascending:false}).limit(1500);
      if(!cached.error&&Array.isArray(cached.data)&&cached.data.length){
       const cachedBars=cached.data.map((b:any)=>({openTime:new Date(b.open_time).toISOString(),open:Number(b.open),high:Number(b.high),low:Number(b.low),close:Number(b.close)})).filter((b:Bar)=>Number.isFinite(Date.parse(b.openTime))&&[b.open,b.high,b.low,b.close].every(Number.isFinite)).reverse();
       const cachedAge=cachedBars.length?Date.now()-Date.parse(cachedBars[cachedBars.length-1].openTime):Infinity;
       const cachedFresh=Number.isFinite(cachedAge)&&cachedAge>=0&&cachedAge<=(timeframeMs[label]||60000)*3;
       const currentBarsAge=bars.length?Date.now()-Date.parse(bars[bars.length-1].openTime):Infinity;
       if(cachedFresh&&(bars.length<30||!Number.isFinite(currentBarsAge)||currentBarsAge<0||cachedAge<currentBarsAge)){bars=cachedBars;feedSource="SUPABASE_OHLC_CACHE";}
      }
     }catch(cacheError){console.error("market-engine OHLC cache fallback failed",{symbol,timeframe:label,error:cacheError instanceof Error?cacheError.message:"cache read failed"});}
    }
    // H2/H4/H8/H12 are rebuilt from verified, closed H1 candles when the provider's
    // synthetic interval is short. Never invent prices: preserve OHLC aggregation.
    if((bars.length<30||primaryStale)&&aggregateHours){
     try{
      const hourly=await admin.from("market_ohlc_bars").select("open_time,open,high,low,close").eq("symbol",symbol).eq("timeframe","1h").order("open_time",{ascending:false}).limit(1500);
      if(!hourly.error&&Array.isArray(hourly.data)&&hourly.data.length){
       const base=hourly.data.map((b:any)=>({openTime:new Date(b.open_time).toISOString(),open:Number(b.open),high:Number(b.high),low:Number(b.low),close:Number(b.close)})).filter((b:Bar)=>Number.isFinite(Date.parse(b.openTime))&&[b.open,b.high,b.low,b.close].every(Number.isFinite)).reverse();
       const rebuilt=aggregateClosedHourlyBars(base,aggregateHours);
       const age=rebuilt.length?Date.now()-Date.parse(rebuilt[rebuilt.length-1].openTime):Infinity;
       if(rebuilt.length>bars.length&&Number.isFinite(age)&&age>=0&&age<=(timeframeMs[label]||60000)*3){bars=rebuilt;feedSource="SUPABASE_H1_AGGREGATE";}
      }
     }catch(cacheError){console.error("market-engine hourly aggregate fallback failed",{symbol,timeframe:label,error:cacheError instanceof Error?cacheError.message:"hourly cache read failed"});}
    }
    feedDiagnostics={primary:"BiQuote",primary_error:biquoteError,fallback:"Yahoo Finance + Binance BTCUSDT + authenticated MT5 + verified OHLC cache",fallback_error:yahooFallbackError,binance_error:binanceFallbackError,mt5_error:mt5FallbackError};
    if(bars.length<30)return {timeframe:label,status:"insufficient_data",candle_count:bars.length,feed_diagnostics:{...feedDiagnostics,reason:"Belum tersedia minimal 30 candle tertutup yang valid dari feed publik, cache, atau perangkat MT5 terhubung."}};
    let persistence:any=null;
    try{persistence=await persistMarketBars(admin,symbol,interval,bars,feedSource);}catch(e){persistence={stored:0,error:e instanceof Error?e.message:"Database candle write failed"};console.error("market-engine candle persistence failed",{symbol,timeframe:label,error:persistence.error});}
    const last=bars[bars.length-1],closes=bars.map(b=>b.close),e20=ema(closes,20),e50=ema(closes,50);
    const adaptivePeriod=Math.min(50,Math.max(20,Math.floor(closes.length*.75)));
    const trendBase=ema(closes,adaptivePeriod);
    const trend=e20===null||trendBase===null?"UNCLEAR":last.close>e20&&e20>trendBase?"BULLISH":last.close<e20&&e20<trendBase?"BEARISH":"SIDEWAYS";
    const priorCloses=closes.slice(0,-1),priorE20=ema(priorCloses,20),priorBase=ema(priorCloses,Math.min(adaptivePeriod,Math.max(20,Math.floor(priorCloses.length*.75))));
    const priorTrend=priorE20===null||priorBase===null?"UNCLEAR":priorCloses[priorCloses.length-1]>priorE20&&priorE20>priorBase?"BULLISH":priorCloses[priorCloses.length-1]<priorE20&&priorE20<priorBase?"BEARISH":"SIDEWAYS";
    const look=bars.slice(-80),pivotHighs:{index:number;price:number;time:string}[]=[],pivotLows:{index:number;price:number;time:string}[]=[];
    for(let i=2;i<look.length-2;i++){const b=look[i],l=look.slice(i-2,i),r=look.slice(i+1,i+3);if(l.every(x=>b.high>=x.high)&&r.every(x=>b.high>=x.high))pivotHighs.push({index:i,price:b.high,time:b.openTime});if(l.every(x=>b.low<=x.low)&&r.every(x=>b.low<=x.low))pivotLows.push({index:i,price:b.low,time:b.openTime});}
    const prev=look[look.length-2],recentHigh=Math.max(...look.slice(-21,-1).map(b=>b.high)),recentLow=Math.min(...look.slice(-21,-1).map(b=>b.low));
    const sweepHigh=last.high>recentHigh&&last.close<recentHigh,sweepLow=last.low<recentLow&&last.close>recentLow;
     const recentSweep=(direction:"HIGH"|"LOW")=>look.some((bar,i)=>{if(i<20||i<look.length-8)return false;const prior=look.slice(i-20,i),level=direction==="HIGH"?Math.max(...prior.map(x=>x.high)):Math.min(...prior.map(x=>x.low));return direction==="HIGH"?bar.high>level&&bar.close<level:bar.low<level&&bar.close>level;});
     const sweepHighRecent=recentSweep("HIGH"),sweepLowRecent=recentSweep("LOW");
    const lastHigh=pivotHighs[pivotHighs.length-1],lastLow=pivotLows[pivotLows.length-1];
    const priorHigh=pivotHighs[pivotHighs.length-2],priorLow=pivotLows[pivotLows.length-2];
    const bosUp=!!lastHigh&&last.close>lastHigh.price,bosDown=!!lastLow&&last.close<lastLow.price;
    const structure=bosUp?"BULLISH BOS":bosDown?"BEARISH BOS":lastHigh&&lastLow&&priorHigh&&priorLow?(lastHigh.price>priorHigh.price&&lastLow.price>priorLow.price?"HH + HL":lastHigh.price<priorHigh.price&&lastLow.price<priorLow.price?"LH + LL":"RANGE / TRANSITION"):"STRUCTURE FORMING";
    const fvg=[];
    for(let i=Math.max(2,look.length-35);i<look.length;i++){const a=look[i-2],c=look[i];if(c.low>a.high)fvg.push({type:"BULLISH FVG",low:a.high,high:c.low,formed_at:c.openTime});if(c.high<a.low)fvg.push({type:"BEARISH FVG",low:c.high,high:a.low,formed_at:c.openTime});}
    // A gap stays active only until later candle wicks fully trade through it.
    const activeFvg=fvg.filter(z=>{
     const formedIndex=look.findIndex(b=>b.openTime===z.formed_at);
     if(formedIndex<0)return false;
     const later=look.slice(formedIndex+1);
     const fullyMitigated=z.type==="BULLISH FVG"
      ?later.some(b=>Number(b.low)<=z.low)
      :later.some(b=>Number(b.high)>=z.high);
     return !fullyMitigated;
    }).slice(-3);
    const recentRanges=look.slice(-14).map(b=>b.high-b.low).filter(v=>Number.isFinite(v)&&v>0);
    const zoneHalfWidth=Math.max((recentRanges.reduce((a,b)=>a+b,0)/Math.max(1,recentRanges.length))*.28,last.close*.00008);
    const buyZone=lastLow?{low:+(lastLow.price-zoneHalfWidth).toFixed(8),high:+(lastLow.price+zoneHalfWidth).toFixed(8),mid:+lastLow.price.toFixed(8),basis:"Confirmed swing low + ATR buffer",formed_at:lastLow.time}:null;
    const sellZone=lastHigh?{low:+(lastHigh.price-zoneHalfWidth).toFixed(8),high:+(lastHigh.price+zoneHalfWidth).toFixed(8),mid:+lastHigh.price.toFixed(8),basis:"Confirmed swing high + ATR buffer",formed_at:lastHigh.time}:null;
    // Detect distinct order-block style demand/supply from the last opposing candle before displacement.
    const avgBody=look.slice(-25).reduce((s,b)=>s+Math.abs(b.close-b.open),0)/Math.max(1,look.slice(-25).length);
    let demandZone:null|{low:number;high:number;mid:number;type:string;basis:string;formed_at:string}=null;
    let supplyZone:null|{low:number;high:number;mid:number;type:string;basis:string;formed_at:string}=null;
    for(let i=look.length-2;i>=Math.max(1,look.length-32);i--){
      const base=look[i],next=look[i+1],after=look[Math.min(i+2,look.length-1)];
      const bullImpulse=next.close>next.open&&next.close>base.high&&Math.abs(next.close-next.open)>=avgBody*.8;
      const bearImpulse=next.close<next.open&&next.close<base.low&&Math.abs(next.close-next.open)>=avgBody*.8;
      if(!demandZone&&base.close<base.open&&bullImpulse&&last.close>=base.low){
        demandZone={low:+base.low.toFixed(8),high:+Math.max(base.open,base.close).toFixed(8),mid:+((base.low+Math.max(base.open,base.close))/2).toFixed(8),type:"DEMAND",basis:"Last bearish base before confirmed bullish displacement",formed_at:base.openTime};
      }
      if(!supplyZone&&base.close>base.open&&bearImpulse&&last.close<=base.high){
        supplyZone={low:+Math.min(base.open,base.close).toFixed(8),high:+base.high.toFixed(8),mid:+((Math.min(base.open,base.close)+base.high)/2).toFixed(8),type:"SUPPLY",basis:"Last bullish base before confirmed bearish displacement",formed_at:base.openTime};
      }
      if(demandZone&&supplyZone)break;
    }
    const chochUp=bosUp&&priorTrend==="BEARISH",chochDown=bosDown&&priorTrend==="BULLISH";
    const events=[];
    if(sweepHigh)events.push({type:"LIQUIDITY SWEEP HIGH",bias:"BEARISH",detail:"High candle menembus swing high lalu close kembali di bawah level."});
    if(sweepLow)events.push({type:"LIQUIDITY SWEEP LOW",bias:"BULLISH",detail:"Low candle menembus swing low lalu close kembali di atas level."});
    if(bosUp)events.push({type:"BULLISH BOS",bias:"BULLISH",detail:"Close candle menembus swing high terkonfirmasi."});
    if(bosDown)events.push({type:"BEARISH BOS",bias:"BEARISH",detail:"Close candle menembus swing low terkonfirmasi."});
    if(chochUp)events.push({type:"BULLISH CHoCH",bias:"BULLISH",detail:"Break swing high berlawanan dengan tren sebelumnya; perubahan karakter bullish terkonfirmasi."});
    if(chochDown)events.push({type:"BEARISH CHoCH",bias:"BEARISH",detail:"Break swing low berlawanan dengan tren sebelumnya; perubahan karakter bearish terkonfirmasi."});
    if(activeFvg.length)events.push({type:"FAIR VALUE GAP",bias:"NEUTRAL",detail:activeFvg.length+" gap belum sepenuhnya invalid."});
    const mins:Record<string,number>={"1m":1,"5m":5,"15m":15,"30m":30,"1h":60,"2h":120,"4h":240,"8h":480,"12h":720,"1d":1440,"1w":10080};
    const age=Date.now()-Date.parse(last.openTime),stale=!Number.isFinite(age)||age<0||age>mins[interval]*60000*3;
    const equilibrium=(recentHigh+recentLow)/2;
    const ranges=look.slice(1).map((b,i)=>Math.max(b.high-b.low,Math.abs(b.high-look[i].close),Math.abs(b.low-look[i].close)));
    const atr=ranges.length>=14?ranges.slice(-14).reduce((a,b)=>a+b,0)/14:null;
    // The shared quote promise runs in parallel with candle loading. Await it inside each
    // worker before building quote-dependent plans; do not close over the later TDZ binding.
    const quoteForConfluence=await brokerQuotePromise;
    const confluence=buildConfluence(look,trend,structure,sweepHighRecent,sweepLowRecent,activeFvg,demandZone,supplyZone,atr,chochUp,chochDown,quoteForConfluence);
    const orderBlock=demandZone||supplyZone;
    const premiumDiscount={range_high:recentHigh,range_low:recentLow,equilibrium,position:last.close>=equilibrium?"PREMIUM":"DISCOUNT"};
    return {timeframe:label,status:stale?"stale":"ok",source:feedSource,candle_count:bars.length,last_closed_bar_at:last.openTime,last_price:last.close,trend,candle_age_seconds:Math.max(0,Math.round(age/1000)),persistence,confluence:stale?null:confluence,chart_candles:bars.slice(-70).map(b=>({time:b.openTime,open:b.open,high:b.high,low:b.low,close:b.close})),structure,sweep_high:sweepHigh,sweep_low:sweepLow,events,fvg:activeFvg,demand:demandZone,supply:supplyZone,order_block:orderBlock,premium_discount:premiumDiscount,nearest_swing_high:lastHigh?.price??null,nearest_swing_low:lastLow?.price??null,buy_zone:buyZone,sell_zone:sellZone,ema20:e20,ema50:e50};
    }catch(err){return {timeframe:label,status:"feed_unavailable",candle_count:0,error:err instanceof Error?err.message:"Feed timeframe tidak tersedia",feed_diagnostics:feedDiagnostics};}
   });
   const [settled,brokerQuote]=await Promise.all([mapWithConcurrency(tasks,3),brokerQuotePromise]);
   const valid=settled.filter(x=>x.status==="ok");
   // Higher timeframes carry more weight. Alignment shares are not win probabilities.
   const biasWeight:Record<string,number>={M1:1,M5:2,M15:3,M30:4,H1:5,H2:5,H4:6,H8:6,H12:6,D1:8,W1:10};
   const weighted={bullish:0,bearish:0,sideways:0};
   for(const row of valid){const w=biasWeight[String(row.timeframe)]||1;if(row.trend==="BULLISH")weighted.bullish+=w;else if(row.trend==="BEARISH")weighted.bearish+=w;else weighted.sideways+=w;}
   const totalWeight=weighted.bullish+weighted.bearish+weighted.sideways;
   const directionalWeight=weighted.bullish+weighted.bearish;
   const consensus=weighted.bullish>weighted.bearish&&weighted.bullish>weighted.sideways?"BULLISH":weighted.bearish>weighted.bullish&&weighted.bearish>weighted.sideways?"BEARISH":"MIXED";
   const bias={direction:consensus,bullish_alignment_pct:totalWeight?Math.round(weighted.bullish/totalWeight*100):0,bearish_alignment_pct:totalWeight?Math.round(weighted.bearish/totalWeight*100):0,sideways_alignment_pct:totalWeight?Math.round(weighted.sideways/totalWeight*100):0,directional_alignment_pct:directionalWeight?Math.round(Math.max(weighted.bullish,weighted.bearish)/directionalWeight*100):0,valid_timeframes:valid.length,total_timeframes:settled.length,weighting:"M1–W1 weighted by timeframe hierarchy",interpretation:"Persentase keselarasan timeframe, bukan probabilitas profit atau win rate."};
   const selectedRow=settled.find(x=>x.timeframe===selected);const selectedValid=selectedRow?.status==="ok";return reply({status:selectedValid?"ok":"stale",symbol,selected_timeframe:selected,generated_at:new Date().toISOString(),source:selectedRow?.source||"NO_VALID_CANDLE_FEED",consensus,bias,decision:selectedValid?(selectedRow?.confluence?.decision||"WAIT"):"WAIT",confluence:selectedValid?selectedRow?.confluence:null,confidence_pct:null,confidence_status:"NOT_CALIBRATED",valid_timeframes:valid.length,timeframes:settled,chart_candles:selectedValid?(selectedRow?.chart_candles||[]):[],last_price:selectedValid?selectedRow?.last_price:null,last_closed_bar_at:selectedValid?selectedRow?.last_closed_bar_at:null,price_status:selectedValid?"REFERENCE_CANDLE_VALID":"NO_VALID_LIVE_CANDLE",warning:selectedValid?null:"Timeframe terpilih tidak memiliki candle terbaru yang valid. Chart harga dan proyeksi disembunyikan agar tidak menampilkan harga lama sebagai harga live.",broker_quote:brokerQuote,disclaimer:"Candle diambil otomatis dari feed website BiQuote. MT5 tidak diperlukan. Harga dapat berbeda dari broker karena sumber likuiditas dan spread."});
  }
  if(body.action==="watch_context"){
   const tfMap:Record<string,string>={M1:"1m",M5:"5m",M15:"15m",M30:"30m",H1:"1h",H2:"2h",H4:"4h",H8:"8h",H12:"12h",D1:"1d",W1:"1w"};
   const interval=tfMap[String(body.timeframe||"M15").toUpperCase()]||"15m";
   let feedSource="BIQUOTE_WEB";
   let bars:Bar[]=[];
   let primaryError:string|null=null;
   try{
    const u=new URL("https://biquote.io/api/"+encodeURIComponent(symbol)+"/ohlc");
    u.searchParams.set("interval",interval);u.searchParams.set("limit","300");
    const res=await fetch(u,{headers:{Accept:"application/json"},signal:AbortSignal.timeout(15000)});
    if(!res.ok)throw Error("OHLC provider HTTP "+res.status);
    bars=normalizeProviderBars(await res.json(),interval);
    if(!bars.length)throw Error("BiQuote tidak mengirim candle tertutup dengan format/waktu valid");
   }catch(e){primaryError=e instanceof Error?e.message:"BiQuote OHLC gagal";}
   if(bars.length<50){
    try{
     const fallback=await getYahooOhlc(symbol,String(body.timeframe||"M15").toUpperCase());
     if(fallback.length>bars.length){bars=fallback;feedSource="YAHOO_FINANCE_FALLBACK";}
    }catch(e){console.warn("market-engine watch_context Yahoo fallback failed",{symbol,timeframe:interval,error:e instanceof Error?e.message:String(e)});}
   }
   const watchTf=String(body.timeframe||"M15").toUpperCase(),watchSpan:Record<string,number>={M1:60000,M5:300000,M15:900000,M30:1800000,H1:3600000,H2:7200000,H4:14400000,H8:28800000,H12:43200000,D1:86400000,W1:604800000};
   const watchAge=bars.length?Date.now()-Date.parse(bars[bars.length-1].openTime):Infinity;
   const watchStale=!Number.isFinite(watchAge)||watchAge<0||watchAge>(watchSpan[watchTf]||900000)*3;
   let binanceFallbackError:string|null=null;
   if(symbol==="BTCUSD"&&(bars.length<30||watchStale)){
    try{
     const fallback=await getBinanceOhlc(symbol,watchTf);
     const fallbackAge=fallback.length?Date.now()-Date.parse(fallback[fallback.length-1].openTime):Infinity;
     if(fallback.length>=30&&Number.isFinite(fallbackAge)&&fallbackAge>=0&&fallbackAge<=(watchSpan[watchTf]||900000)*3&&(bars.length<30||watchStale||fallbackAge<watchAge)){bars=fallback;feedSource="BINANCE_BTCUSDT_FALLBACK";}
    }catch(e){binanceFallbackError=e instanceof Error?e.message:"Binance BTC OHLC fallback gagal";}
   }
   // Owner MT5 candle fallback: use only a recently-heartbeating, enabled device
   // and accept its closed candles only when they improve the current feed.
   if(bars.length<30||watchStale){
    try{
     const broker=await getBrokerBars(admin,userId,symbol,watchTf,watchTf);
     if(broker?.bars?.length){
      const brokerAge=Date.now()-Date.parse(broker.bars[broker.bars.length-1].openTime);
      if(Number.isFinite(brokerAge)&&brokerAge>=0&&brokerAge<=(watchSpan[watchTf]||900000)*3&&(bars.length<30||watchStale||brokerAge<watchAge)){
       bars=broker.bars;feedSource=broker.source;
      }
     }
    }catch(e){console.warn("market-engine watch_context MT5 fallback unavailable",{symbol,timeframe:watchTf,error:e instanceof Error?e.message:String(e)});}
   }
   if(bars.length<30){
    try{
     const cached=await admin.from("market_ohlc_bars").select("open_time,open,high,low,close").eq("symbol",symbol).eq("timeframe",interval).order("open_time",{ascending:false}).limit(1500);
     if(!cached.error&&Array.isArray(cached.data)&&cached.data.length>=30){const cb=cached.data.map((b:any)=>({openTime:new Date(b.open_time).toISOString(),open:Number(b.open),high:Number(b.high),low:Number(b.low),close:Number(b.close)})).reverse();const age=Date.now()-Date.parse(cb[cb.length-1].openTime);if(Number.isFinite(age)&&age>=0&&age<=({"1m":60000,"5m":300000,"15m":900000,"30m":1800000,"1h":3600000,"2h":7200000,"4h":14400000,"8h":28800000,"12h":43200000,"1d":86400000,"1w":604800000}[interval]||60000)*3){bars=cb;feedSource="SUPABASE_OHLC_CACHE";}}
    }catch(cacheError){console.error("watch_context cached OHLC fallback failed",cacheError);}
   }
   const syntheticHours:Record<string,number>={"2h":2,"4h":4,"8h":8,"12h":12};
   const aggregateHours=syntheticHours[interval]||0;
   if(bars.length<30&&aggregateHours){
    try{
     const hourly=await admin.from("market_ohlc_bars").select("open_time,open,high,low,close").eq("symbol",symbol).eq("timeframe","1h").order("open_time",{ascending:false}).limit(1500);
     if(!hourly.error&&Array.isArray(hourly.data)&&hourly.data.length){
      const base=hourly.data.map((b:any)=>({openTime:new Date(b.open_time).toISOString(),open:Number(b.open),high:Number(b.high),low:Number(b.low),close:Number(b.close)})).filter((b:Bar)=>Number.isFinite(Date.parse(b.openTime))&&[b.open,b.high,b.low,b.close].every(Number.isFinite)).reverse();
      const span=aggregateHours*3600000,groups=new Map<number,Bar>();
      for(const b of base){const ts=Date.parse(b.openTime),bucket=Math.floor(ts/span)*span,prev=groups.get(bucket);if(!prev)groups.set(bucket,{openTime:new Date(bucket).toISOString(),open:b.open,high:b.high,low:b.low,close:b.close});else{prev.high=Math.max(prev.high,b.high);prev.low=Math.min(prev.low,b.low);prev.close=b.close;}}
      const rebuilt=[...groups.entries()].filter(([bucket])=>bucket+span<=Date.now()).map(([,b])=>b).sort((a,b)=>Date.parse(a.openTime)-Date.parse(b.openTime));
      const age=rebuilt.length?Date.now()-Date.parse(rebuilt[rebuilt.length-1].openTime):Infinity;
      if(rebuilt.length>bars.length&&Number.isFinite(age)&&age>=0&&age<=span*3){bars=rebuilt;feedSource="SUPABASE_H1_AGGREGATE";}
     }
    }catch(cacheError){console.error("watch_context hourly aggregate fallback failed",cacheError);}
   }
   if(bars.length<30){console.warn("market-engine: insufficient closed candles",{symbol,timeframe:interval,candle_count:bars.length,primaryError});return reply({status:"insufficient_data",symbol,timeframe:interval,source:feedSource,candle_count:bars.length,last_price:bars.length?bars[bars.length-1].close:null,readiness:"WAIT_DATA",is_stale:false,feed_diagnostics:{primary:"BiQuote",primary_error:primaryError,fallback:"Yahoo Finance + Binance BTCUSDT + verified OHLC cache",fallback_candle_count:bars.length,binance_error:binanceFallbackError},warning:"Belum tersedia minimal 30 candle tertutup yang valid untuk timeframe ini. Entry tetap ditahan sampai data cukup."});}
   try{await persistMarketBars(admin,symbol,interval,bars,feedSource);}catch(e){console.error("market-engine watch_context persistence failed",{symbol,timeframe:interval,error:e instanceof Error?e.message:String(e)});}
   let liveQuote:any=null;
   try{liveQuote=await getBrokerQuote(admin,userId,symbol);}catch(e){console.warn("market-engine watch_context live quote unavailable",{symbol,error:e instanceof Error?e.message:String(e)});}
   const quoteIsLive=liveQuote?.status==="LIVE"&&liveQuote?.stale===false&&Number.isFinite(Number(liveQuote?.mid))&&Number(liveQuote.mid)>0;
   const last=bars[bars.length-1],age=Date.now()-Date.parse(last.openTime),duration:Record<string,number>={"1m":60000,"5m":300000,"15m":900000,"30m":1800000,"1h":3600000,"2h":7200000,"4h":14400000,"8h":28800000,"12h":43200000,"1d":86400000,"1w":604800000};
   const isStale=!Number.isFinite(age)||age<0||age>duration[interval]*3;
   const recent=bars.slice(-160),ranges=recent.slice(1).map((b,i)=>Math.max(b.high-b.low,Math.abs(b.high-recent[i].close),Math.abs(b.low-recent[i].close)));
   const atr=ranges.length>=14?ranges.slice(-14).reduce((a,b)=>a+b,0)/14:null;
   const avgRange=ranges.slice(-50).reduce((a,b)=>a+b,0)/Math.max(1,ranges.slice(-50).length);
   const volatilityRatio=atr&&avgRange?atr/avgRange:1;
   const volatility=volatilityRatio>1.45?"TINGGI":volatilityRatio<0.72?"RENDAH":"NORMAL";
   const cls=recent.map(b=>b.close),e20=ema(cls,20),e50=ema(cls,50),trendPeriod=Math.min(50,Math.max(20,Math.floor(cls.length*.75))),trendBase=ema(cls,trendPeriod);
   const trend=e20===null||trendBase===null?"UNCLEAR":last.close>e20&&e20>trendBase?"UPTREND":last.close<e20&&e20<trendBase?"DOWNTREND":"SIDEWAYS";
   const pivotsLow:{price:number;time:string}[]=[],pivotsHigh:{price:number;time:string}[]=[];
   for(let i=Math.max(2,recent.length-120);i<recent.length-2;i++){
    const b=recent[i],prev=recent.slice(i-2,i),next=recent.slice(i+1,i+3);
    if(prev.every(x=>b.low<=x.low)&&next.every(x=>b.low<=x.low))pivotsLow.push({price:b.low,time:b.openTime});
    if(prev.every(x=>b.high>=x.high)&&next.every(x=>b.high>=x.high))pivotsHigh.push({price:b.high,time:b.openTime});
   }
   const width=Math.max((atr||last.close*0.001)*0.22,last.close*0.00005);
   const supports=pivotsLow.filter(x=>x.price<=last.close).sort((a,b)=>b.price-a.price);
   const resistances=pivotsHigh.filter(x=>x.price>=last.close).sort((a,b)=>a.price-b.price);
   const zone=(p:{price:number;time:string}|undefined,kind:string)=>p?{low:+(p.price-width).toFixed(8),high:+(p.price+width).toFixed(8),pivot:+p.price.toFixed(8),detected_at:p.time,type:kind,evidence:"Swing 2 candle kiri/kanan; zona estimasi ATR"}:null;
   const demand=zone(supports[0],"DEMAND"),supply=zone(resistances[0],"SUPPLY");
   const support=zone(supports[0],"SUPPORT"),resistance=zone(resistances[0],"RESISTANCE");
   const price=last.close,near=(z:any)=>!!z&&price>=z.low-width*1.5&&price<=z.high+width*1.5;
   const status=isStale||trend==="UNCLEAR"||!atr?"WAIT_DATA":"READY";
   return reply({status:isStale?"stale":"ok",is_stale:isStale,data_age_ms:Number.isFinite(age)?age:null,warning:isStale?"Candle feed sudah tertunda atau pasar tutup. Harga dan level live disembunyikan.":"Candle referensi berasal dari "+feedSource+"; quote live diperiksa terpisah dan tidak menggantikan validasi candle.",symbol,timeframe:interval,source:feedSource,generated_at:new Date().toISOString(),last_closed_bar_at:last.openTime,candle_count:bars.length,last_price:isStale?null:price,live_price:quoteIsLive?Number(liveQuote.mid):null,live_quote:liveQuote,reference_last_close:price,trend:isStale?"UNCLEAR":trend,volatility:isStale?"UNKNOWN":volatility,volatility_ratio:isStale?null:+volatilityRatio.toFixed(2),atr:isStale?null:+(atr||0).toFixed(8),ema20:isStale?null:e20,ema50:isStale?null:e50,demand:isStale?null:demand,supply:isStale?null:supply,support:isStale?null:support,resistance:isStale?null:resistance,near_demand:!isStale&&near(demand),near_supply:!isStale&&near(supply),near_support:!isStale&&near(support),near_resistance:!isStale&&near(resistance),readiness:status,price_status:isStale?"STALE_REFERENCE_ONLY":quoteIsLive?"LIVE_QUOTE_VERIFIED":liveQuote?.status==="CLOSED"?"MARKET_CLOSED_QUOTE":"REFERENCE_CANDLE_ONLY",broker_quote:liveQuote,disclaimer:"Zona dihitung dari swing candle tertutup dan lebar ATR. Harga quote broker disediakan terpisah; level tetap referensi analisis, bukan order eksekusi."});
  }
  if(body.action==="backfill_daily"){
   const to=new Date(),from=new Date(to.getTime()-365*86400000),u=new URL("https://biquote.io/api/"+encodeURIComponent(symbol)+"/ohlc");
   u.searchParams.set("interval","1d");u.searchParams.set("from",from.toISOString());u.searchParams.set("to",to.toISOString());u.searchParams.set("limit","1000");
   const res=await fetch(u,{headers:{Accept:"application/json"},signal:AbortSignal.timeout(20000)});if(!res.ok)throw Error("OHLC provider HTTP "+res.status);
   const data=await res.json();if(!Array.isArray(data?.bars))throw Error("Invalid OHLC payload");
   const bars=(data.bars as Bar[]).filter(b=>!b.isOpen&&Number.isFinite(Date.parse(b.openTime))&&[b.open,b.high,b.low,b.close].every(x=>Number.isFinite(Number(x))&&Number(x)>0)).sort((a,b)=>Date.parse(a.openTime)-Date.parse(b.openTime));
   if(bars.length<100)return reply({error:"Historical data below minimum 100 daily candles",received:bars.length},422);
   const rows=bars.map(b=>({symbol,timeframe:"1d",open_time:b.openTime,open:b.open,high:b.high,low:b.low,close:b.close,volume:b.volume??null,tick_volume:b.tickVolume??null,source:"BiQuote",fetched_at:new Date().toISOString()}));
   for(let i=0;i<rows.length;i+=200){const {error}=await admin.from("market_ohlc_bars").upsert(rows.slice(i,i+200),{onConflict:"symbol,timeframe,open_time"});if(error)throw error;}
   return reply({status:"ok",symbol,timeframe:"1d",stored:bars.length,from:bars[0].openTime,to:bars[bars.length-1].openTime,source:"BiQuote",note:"Backfill harian; intraday tidak diasumsikan memiliki arsip 12 bulan."});
  }
  if(body.action==="run_backtest"){
   const {data:bars,error}=await admin.from("market_ohlc_bars").select("open_time,open,high,low,close").eq("symbol",symbol).eq("timeframe","1d").order("open_time",{ascending:true}).limit(1000);
   if(error)throw error;if(!bars||bars.length<100)return reply({error:"Historical data belum cukup. Jalankan backfill harian terlebih dahulu.",candle_count:bars?.length||0},422);
   const normalized=bars.map((b:any)=>({...b,openTime:b.open_time}));
   const result=metrics(normalized);
   const {data:saved,error:saveError}=await admin.from("backtest_runs").insert({user_id:userId,symbol,timeframe:"1d",strategy:result.strategy,parameters:{fast_ema:20,slow_ema:50,fill:"next_open"},metrics:result,sample_start:result.sample_start,sample_end:result.sample_end,candle_count:result.candle_count}).select("id").single();
   if(saveError)throw saveError;
   return reply({status:"ok",id:saved.id,...result});
  }
  if(body.action==="history"){
   const {data,error}=await admin.from("backtest_runs").select("id,symbol,timeframe,strategy,metrics,sample_start,sample_end,candle_count,created_at").eq("user_id",userId).order("created_at",{ascending:false}).limit(20);
   if(error)throw error;return reply({status:"ok",items:data||[]});
  }
  return reply({error:"Unknown action"},400);
 }catch(e){return reply({error:e instanceof Error?e.message:String(e)},500)}
});

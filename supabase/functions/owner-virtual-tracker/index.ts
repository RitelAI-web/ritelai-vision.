import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";
const URL=Deno.env.get("SUPABASE_URL")!, ANON=Deno.env.get("SUPABASE_ANON_KEY")!, SERVICE=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const db=createClient(URL,SERVICE,{auth:{persistSession:false}});
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type, x-supabase-api-version","Access-Control-Allow-Methods":"POST, OPTIONS","Access-Control-Max-Age":"86400","Content-Type":"application/json","Cache-Control":"no-store"};
const reply=(x:unknown,s=200)=>new Response(JSON.stringify(x),{status:s,headers:cors});
const ALL_SYMBOLS=["XAUUSD","BTCUSD"];
const PRIORITY_SYMBOLS=["XAUUSD","BTCUSD"];
async function purgeExpiredSignals(userId:string){
 const nowIso=new Date().toISOString();
 const {error:expiredError}=await db.from("owner_virtual_signals").update({status:"EXPIRED",validated_at:nowIso})
  .eq("user_id",userId).in("symbol",PRIORITY_SYMBOLS)
  .in("status",["WATCH","READY","FRESH"]).lte("expires_at",nowIso);
 if(expiredError)throw expiredError;
 // Keep terminal signal rows for audit/history. Only active WATCH/READY/FRESH rows
 // participate in future scans; deleting EXPIRED/INVALID rows erased the lifecycle trail.
}
function scheduledPrioritySymbol(at=new Date()){
 const weekday=new Intl.DateTimeFormat("en-US",{timeZone:"Asia/Jakarta",weekday:"short"}).format(at);
 return weekday==="Sat"||weekday==="Sun"?"BTCUSD":"XAUUSD";
}
const pip=(s:string)=>s==="BTCUSD"?1:s==="USDJPY"?0.01:s==="XAUUSD"?0.01:s==="US30"?1:s.endsWith("USD")&&["ETHUSD","SOLUSD"].includes(s)?0.01:0.0001;
async function market(userId:string,body:any){
 const r=await fetch(URL+"/functions/v1/market-engine",{method:"POST",headers:{"Content-Type":"application/json","apikey":SERVICE,"Authorization":"Bearer "+SERVICE},body:JSON.stringify({...body,internal_user_id:userId}),signal:AbortSignal.timeout(55000)});
 const d=await r.json();if(!r.ok)throw new Error(d?.error||"Market engine error "+r.status);return d;
}
Deno.serve(async(req)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
 if(req.method!=="POST")return reply({error:"POST required"},405);
 try{
  const cronSecret=req.headers.get("x-cron-secret")||"";
  let userId="";
  let cronMode=false;
  if(cronSecret){
   const {data:cronOwner,error:cronAuthError}=await db.rpc("ritelai_owner_for_cron",{p_secret:cronSecret});
   if(cronAuthError||!cronOwner)return reply({error:"Invalid internal scheduler credential"},401);
   userId=String(cronOwner);cronMode=true;
  }else{
   const auth=req.headers.get("Authorization")||"";
   if(!auth.startsWith("Bearer "))return reply({error:"Login required"},401);
   const userClient=createClient(URL,ANON,{global:{headers:{Authorization:auth}},auth:{persistSession:false}});
   const {data:{user},error:ue}=await userClient.auth.getUser();if(ue||!user)return reply({error:"Invalid session"},401);
   const {data:profile,error:pe}=await db.from("profiles").select("role").eq("id",user.id).maybeSingle();
   if(pe||!["owner","super_admin"].includes(String(profile?.role||"").toLowerCase().trim()))return reply({error:"Owner/Super Admin only"},403);
   userId=user.id;
  }
  const body=await req.json(),action=String(body.action||"snapshot");
  if(cronMode&&action!=="scan")return reply({error:"Internal scheduler may only scan"},403);
  if(action==="test_push"){
   const {data:subs,error:subsError}=await db.from("push_subscriptions").select("id,subscription").eq("user_id",userId);
   if(subsError)throw subsError;
   if(!(subs||[]).length)return reply({status:"not_enabled",sent:0,failed:0,message:"Belum ada perangkat terdaftar untuk push."});
   const {data:privateKey,error:keyError}=await db.rpc("get_news_push_vapid_private_key");
   if(keyError||!privateKey)throw new Error("VAPID private key unavailable");
   const publicKey="BFFqStWjPiRarL3JUvF8BnmM3GWBA5Go8_REDbNi11PTe5n6-0ciBtnJY10KQubNJ69Ve3TdI28ADv398LvSvo8";
   webpush.setVapidDetails(Deno.env.get("VAPID_SUBJECT")||"mailto:support@ritelai-vision.pages.dev",publicKey,String(privateKey));
   let sent=0,failed=0;
   for(const sub of subs||[]){
    try{await webpush.sendNotification(sub.subscription,JSON.stringify({title:"RitelAI · Tes Notifikasi Berhasil",body:"Perangkat ini terhubung. Notifikasi sinyal Zero Floating siap diterima.",url:"./",tag:"ritelai-push-test-"+Date.now(),renotify:true}));sent++;}
    catch(err:any){failed++;if(err?.statusCode===404||err?.statusCode===410)await db.from("push_subscriptions").delete().eq("id",sub.id);}
   }
   return reply({status:failed?"partial":"ok",sent,failed,subscriptions:(subs||[]).length});
  }
  if(action==="scan"){
   const weekday=new Intl.DateTimeFormat("en-US",{timeZone:"Asia/Jakarta",weekday:"short"}).format(new Date());
   const isWeekday=["Mon","Tue","Wed","Thu","Fri"].includes(weekday);
   // Owner's trading calendar: XAUUSD Monday–Friday, BTCUSD Saturday–Sunday.
   // Enforce this even if a caller requests a broad scan.
   const scanSymbols=[scheduledPrioritySymbol()];
   const tfMinutes:Record<string,number>={M1:1,M5:5,M15:15,M30:30,H1:60,H2:120,H4:240,H8:480,H12:720,D1:1440,W1:10080};
   const setupLifetimeMs=(_status:string)=>10*60*1000;
   const nowIso=new Date().toISOString();
   await purgeExpiredSignals(userId);
   const freshCreated:any[]=[];
   const freshAlertEvents:any[]=[];
   const results=await Promise.all(scanSymbols.map(async(symbol:string)=>{
    try{
     // Jangan hentikan pemindaian sinyal hanya karena ada posisi virtual aktif.
     // Setiap timeframe tetap dievaluasi agar peluang lain dapat ditampilkan untuk diperiksa owner.
     const d=await market(userId,{action:"smc_multi_timeframe",symbol,timeframe:"M15"});
     const rows=(d.timeframes||[]).filter((x:any)=>x.status==="ok");
     const qr=await market(userId,{action:"broker_quote",symbol});
     const quote=qr.broker_quote||{},live=Number(quote.mid),age=Number(quote.quote_age_seconds);
     const quoteLive=quote.status==="LIVE"&&live>0&&Number.isFinite(age)&&age>=0&&age<=300;
     const candidates:any[]=[];
     {
      // Candle analysis can create READY candidates while tick quote is offline; never promote them to FRESH.
      for(const row of rows){
       const tf=String(row.timeframe||"");if(!(tf in tfMinutes))continue;
       const pxTf=Number(row.last_price);if(!(pxTf>0))continue;
       const referencePrice=quoteLive?live:pxTf;
       const cs=Array.isArray(row.chart_candles)?row.chart_candles:[];
       if(cs.length<5)continue;
       const bars=cs.slice(-16);
       const ranges=bars.map((b:any)=>Math.max(Number(b.high)-Number(b.low),Math.abs(Number(b.high)-Number(b.close)),Math.abs(Number(b.low)-Number(b.close)))).filter((v:number)=>Number.isFinite(v)&&v>0);
       const atrTf=ranges.length?ranges.reduce((a:number,b:number)=>a+b,0)/ranges.length:0;if(!(atrTf>0))continue;
       const lastRange=ranges[ranges.length-1]||0;
       if(lastRange>atrTf*4.0)continue; // Keep genuine early momentum candles eligible; zone-distance and live-entry checks still prevent chasing.
       const last=bars[bars.length-1],prior=bars[bars.length-4];
       const move=Number(last.close)-Number(prior.close),momentum=move/atrTf;
       const ema20=Number(row.ema20),ema50=Number(row.ema50);
       const trend=String(row.trend||"").toUpperCase();
       const ev=(row.events||[]).map((x:any)=>String(x.type||"").toUpperCase());
       const bullStruct=ev.some((x:string)=>/BULLISH BOS|BULLISH CHOCH/.test(x))||/BULLISH|HH \\+ HL/i.test(String(row.structure||""))||row.sweep_low===true;
       const bearStruct=ev.some((x:string)=>/BEARISH BOS|BEARISH CHOCH/.test(x))||/BEARISH|LH \\+ LL/i.test(String(row.structure||""))||row.sweep_high===true;
       const emaBull=Number.isFinite(ema20)&&Number.isFinite(ema50)&&ema20>ema50;
       const emaBear=Number.isFinite(ema20)&&Number.isFinite(ema50)&&ema20<ema50;
       const candleBull=momentum>0.05,candleBear=momentum< -0.05;
       const buyPts=(trend==="BULLISH"?25:0)+(emaBull?20:0)+(candleBull?20:0)+(bullStruct?15:0);
       const sellPts=(trend==="BEARISH"?25:0)+(emaBear?20:0)+(candleBear?20:0)+(bearStruct?15:0);
       // Evaluate BUY and SELL independently. A stronger opposite score must never suppress a valid setup on the other side.
       for(const sideTf of ["BUY","SELL"] as const){
       const structureTf=sideTf==="BUY"?bullStruct:bearStruct;
       const sweepTf=sideTf==="BUY"?(row.sweep_low===true||ev.some((x:string)=>/LIQUIDITY SWEEP LOW/.test(x))):(row.sweep_high===true||ev.some((x:string)=>/LIQUIDITY SWEEP HIGH/.test(x)));
       const fvgRows=Array.isArray(row.fvg)?row.fvg:[];
       const wantedFvg=sideTf==="BUY"?"BULLISH FVG":"BEARISH FVG";
       const matchingFvgs=fvgRows.filter((z:any)=>String(z.type||"").toUpperCase()===wantedFvg&&Number(z.high)>Number(z.low));
       const fvgConfluence=matchingFvgs.length>0;
       const fvgZone=fvgConfluence?matchingFvgs.sort((a:any,b:any)=>Math.abs((Number(a.low)+Number(a.high))/2-referencePrice)-Math.abs((Number(b.low)+Number(b.high))/2-referencePrice))[0]:null;
       // Directional OB validation: demand supports BUY, supply supports SELL only.
       const obConfluence=Boolean(sideTf==="BUY"?row.demand:row.supply);
       const pdPosition=String(row.premium_discount?.position||"").toUpperCase();
       const pdConfluence=sideTf==="BUY"?pdPosition==="DISCOUNT":pdPosition==="PREMIUM";
       const srLevel=Number(sideTf==="BUY"?row.nearest_swing_low:row.nearest_swing_high);
       const srConfluence=Number.isFinite(srLevel)&&srLevel>0&&Math.abs(referencePrice-srLevel)<=atrTf;
       const directionalMomentum=sideTf==="BUY"?momentum>0.05:momentum< -0.05;
       const strongMomentum=sideTf==="BUY"?momentum>0.42:momentum< -0.42;
       // SMC 13-method confluence corroborates Zero Floating; it cannot create a setup alone or bypass live quote, zone and HTF checks.
       const smc=row.confluence&&typeof row.confluence==="object"?row.confluence:null;
       const smcSide=String(smc?.decision||"").toUpperCase();
       const smcAlignment=Number(smc?.alignment_score_pct);
       const smcCandidate=smc?.setup&&String(smc.setup.status||"")==="CANDIDATE_NOT_ACTIVATED"?smc.setup:null;
       const smcAgrees=smcSide===(sideTf==="BUY"?"BUY":"SELL")&&Number.isFinite(smcAlignment)&&smcAlignment>=65&&smcCandidate!==null;
       const evidencePts=(trend===(sideTf==="BUY"?"BULLISH":"BEARISH")?25:0)+(sideTf==="BUY"?(emaBull?20:0):(emaBear?20:0))+(directionalMomentum?20:0)+(structureTf?15:0)+(fvgConfluence?10:0)+(obConfluence?10:0)+(pdConfluence?10:0)+(sweepTf?5:0)+(srConfluence?5:0)+(smcAgrees?5:0);
       const tfBias=(r:any)=>{const tr=String(r.trend||"").toUpperCase();if(tr==="BULLISH"||tr==="BEARISH")return tr;const a=Number(r.ema20),b=Number(r.ema50);return Number.isFinite(a)&&Number.isFinite(b)&&a>b?"BULLISH":Number.isFinite(a)&&Number.isFinite(b)&&a<b?"BEARISH":"MIXED";};
       const alignedRows=rows.filter((r:any)=>String(r.timeframe||"")!==tf&&r.status==="ok"&&tfBias(r)===(sideTf==="BUY"?"BULLISH":"BEARISH"));
       const opposingRows=rows.filter((r:any)=>String(r.timeframe||"")!==tf&&r.status==="ok"&&tfBias(r)===(sideTf==="BUY"?"BEARISH":"BULLISH"));
       // Zero Floating needs a trigger TF plus at least one supporting higher-TF context.
       // It does NOT require every timeframe to agree; lower-TF disagreement is reported, not an automatic veto.
       const higherTf:Record<string,string[]>={M1:["M5","M15","M30","H1","H4","D1","W1"],M5:["M15","M30","H1","H4","D1","W1"],M15:["M30","H1","H4","D1","W1"],M30:["H1","H4","D1","W1"],H1:["H4","D1","W1"],H2:["H4","D1","W1"],H4:["D1","W1"],H8:["D1","W1"],H12:["D1","W1"],D1:["W1"],W1:[]};
       const higherAlignedRows=alignedRows.filter((r:any)=>(higherTf[tf]||[]).includes(String(r.timeframe||"")));
       const higherOpposingRows=opposingRows.filter((r:any)=>(higherTf[tf]||[]).includes(String(r.timeframe||"")));
       const hasHigherContext=tf==="W1"||higherAlignedRows.length>0;
       // A strong counter-trend higher timeframe invalidates an immediate FRESH entry.
       // Keep the disagreement visible in WATCH/READY diagnostics, but never promote it.
       const higherConflictFree=higherOpposingRows.length===0;
       const scoreTf=Math.min(98,evidencePts+Math.min(10,alignedRows.length*2)+(higherAlignedRows.length?5:0));
       const mtfReason="TF pemicu "+tf+" · HTF searah: "+(higherAlignedRows.map((r:any)=>String(r.timeframe)).join(", ")|| (tf==="D1"?"tidak diperlukan":"belum ada"))+" · HTF berlawanan: "+(higherOpposingRows.map((r:any)=>String(r.timeframe)).join(", ")||"tidak ada")+" · TF lain searah: "+(alignedRows.map((r:any)=>String(r.timeframe)).join(", ")||"—")+" · TF berlawanan: "+(opposingRows.map((r:any)=>String(r.timeframe)).join(", ")||"tidak ada");
       const totalDirectionalPts=buyPts+sellPts;
       const buyPct=totalDirectionalPts?Math.round(buyPts/totalDirectionalPts*100):50;
       const sellPct=100-buyPct;
       const directionalBias=trend===(sideTf==="BUY"?"BULLISH":"BEARISH")||(sideTf==="BUY"?emaBull:emaBear);
       const mappedZoneContext=Boolean(row.demand||row.buy_zone||row.supply||row.sell_zone||matchingFvgs.length||row.order_block);
       const earlyTrigger=hasHigherContext&&(structureTf||sweepTf||(directionalMomentum&&directionalBias)||(directionalBias&&mappedZoneContext));
       // Early anticipation: a mapped same-side zone plus directional EMA/trend context is enough to publish WATCH before displacement/BOS. This is a heads-up, never a claim of guaranteed entry.
       if(!earlyTrigger||scoreTf<35)continue;
       // A mapped swing demand/supply zone is a valid early WATCH/READY base even before an FVG or displacement OB forms.
       // Build the directional zone list first; do not require FVG/OB when a real same-side swing zone exists.
       const zoneOptions:any[]=[
        ...(matchingFvgs||[]),
        ...(sideTf==="BUY"?[row.demand,row.buy_zone]:[row.supply,row.sell_zone])
       ].filter((z:any)=>z&&Number.isFinite(Number(z.low))&&Number.isFinite(Number(z.high))&&Number(z.high)>Number(z.low));
       if(!zoneOptions.length)continue;
       zoneOptions.sort((a:any,b:any)=>Math.abs((Number(a.low)+Number(a.high))/2-referencePrice)-Math.abs((Number(b.low)+Number(b.high))/2-referencePrice));
       const selectedZone=zoneOptions[0];
       const loTf=Number(selectedZone.low),hiTf=Number(selectedZone.high);
       const zoneWidthTf=Math.abs(hiTf-loTf);
       // Broad higher-timeframe zones are context, not precise immediate-entry zones.
       // Reject zones wider than 0.5% of live/reference price to prevent false FRESH labels.
       if(!(zoneWidthTf>0)||zoneWidthTf/Math.max(referencePrice,1)>0.005)continue;
       const entryTf=(loTf+hiTf)/2;
       const zoneDistance=Math.abs(referencePrice-entryTf);
       if(zoneDistance>atrTf*6.0)continue; // Map the approach early; WATCH can appear several ATR before price reaches the zone so momentum is not missed.
       const inEntry=quoteLive&&live>=loTf&&live<=hiTf;
       // FRESH means actionable validation, not merely price touching a mapped zone.
       // Require live quote + HTF context + directional structure/sweep + FVG/OB + momentum + minimum confluence.
       const freshQualified=inEntry&&hasHigherContext&&higherConflictFree&&(structureTf||sweepTf)&&(fvgConfluence||obConfluence)&&strongMomentum&&scoreTf>=55;
       const stageTf=freshQualified?"FRESH":(zoneDistance>atrTf*2.5?"WATCH":"READY");
       const riskTf=Math.min(Math.max(atrTf*.35,Math.abs(entryTf-(sideTf==="BUY"?loTf:hiTf))*.25,referencePrice*.0003),referencePrice*.012);
       const projectionBars=(Array.isArray(row.chart_candles)?row.chart_candles:[]).slice(-70);
        const projectionLevels:number[]=[];
        for(let pi=2;pi<projectionBars.length-2;pi++){const pb=projectionBars[pi],left=projectionBars.slice(pi-2,pi),right=projectionBars.slice(pi+1,pi+3);if(sideTf==="BUY"&&left.every((x:any)=>Number(pb.high)>=Number(x.high))&&right.every((x:any)=>Number(pb.high)>=Number(x.high))&&Number(pb.high)>entryTf)projectionLevels.push(Number(pb.high));if(sideTf==="SELL"&&left.every((x:any)=>Number(pb.low)<=Number(x.low))&&right.every((x:any)=>Number(pb.low)<=Number(x.low))&&Number(pb.low)<entryTf)projectionLevels.push(Number(pb.low));}
        const directionalPrices=projectionBars.flatMap((b:any)=>sideTf==="BUY"?[Number(b.high)]:[Number(b.low)]).filter((v:number)=>Number.isFinite(v)&&(sideTf==="BUY"?v>entryTf:v<entryTf));
        const directionalExtreme=directionalPrices.length?(sideTf==="BUY"?Math.max(...directionalPrices):Math.min(...directionalPrices)):null;
        // Build a target ladder from actual mapped swing liquidity across timeframes.
        // TP1 is nearest liquidity, TP2 the next; extended projection is the farthest mapped HTF swing.
        const mtfSwingTargets=rows.map((r:any)=>Number(sideTf==="BUY"?r.nearest_swing_high:r.nearest_swing_low)).filter((v:number)=>Number.isFinite(v)&&(sideTf==="BUY"?v>entryTf:v<entryTf));
        const targetPool=[...projectionLevels,...mtfSwingTargets].filter((v:number)=>Number.isFinite(v)&&(sideTf==="BUY"?v>entryTf:v<entryTf));
        const targetLevels=[...new Set(targetPool.map((v:number)=>Number(v.toFixed(5))))].sort((a:number,b:number)=>sideTf==="BUY"?a-b:b-a);
        const fallbackTp1=sideTf==="BUY"?entryTf+2*riskTf:entryTf-2*riskTf;
        const fallbackTp2=sideTf==="BUY"?entryTf+3*riskTf:entryTf-3*riskTf;
        const direction=sideTf==="BUY"?1:-1;
        const rawTp1=targetLevels[0]??fallbackTp1;
        const tp1Target=rawTp1;
        const rawTp2=targetLevels.find((v:number)=>direction*(v-tp1Target)>Math.max(pip(symbol)*0.5,riskTf*0.05))??(tp1Target+direction*Math.max(riskTf,Math.abs(tp1Target-entryTf)*0.5));
        const tp2Target=rawTp2;
        const rawTp3=targetLevels.find((v:number)=>direction*(v-tp2Target)>Math.max(pip(symbol)*0.5,riskTf*0.05))??(tp2Target+direction*Math.max(riskTf,Math.abs(tp2Target-entryTf)*0.35));
        const tp3Target=rawTp3;
        const targetOrigin=(v:number)=>{const swing=mtfSwingTargets.some((x:number)=>Math.abs(x-v)<=Math.max(pip(symbol)*0.1,Math.abs(v)*1e-7));const candle=projectionLevels.some((x:number)=>Math.abs(x-v)<=Math.max(pip(symbol)*0.1,Math.abs(v)*1e-7));return swing&&candle?"swing MTF + swing candle":swing?"swing liquidity MTF":candle?"swing candle":"proyeksi risiko (fallback)";};
        const tpBasisText=" · Basis target: TP1 "+targetOrigin(tp1Target)+"; TP2 "+targetOrigin(tp2Target)+"; TP3 "+targetOrigin(tp3Target)+". Target fallback adalah proyeksi, bukan liquidity terpetakan.";
        const slTarget=sideTf==="BUY"?loTf-atrTf*.25:hiTf+atrTf*.25;
        const geometryValid=entryTf>0&&slTarget>0&&tp1Target>0&&tp2Target>0&&tp3Target>0&&
         (sideTf==="BUY"?slTarget<entryTf&&tp1Target>entryTf&&tp2Target>tp1Target&&tp3Target>tp2Target:
          slTarget>entryTf&&tp1Target<entryTf&&tp2Target<tp1Target&&tp3Target<tp2Target);
        if(!geometryValid)continue;
        const extendedMtfTargets=mtfSwingTargets.filter((v:number)=>Number.isFinite(v));
        const projectionTarget=extendedMtfTargets.length?(sideTf==="BUY"?Math.max(...extendedMtfTargets):Math.min(...extendedMtfTargets)):(directionalExtreme??(targetLevels.length?targetLevels[targetLevels.length-1]:null));
        const projectionPips=projectionTarget===null?null:Math.abs(projectionTarget-entryTf)/pip(symbol);
        const estimatedTargetMinutes=projectionTarget===null?null:Math.max(1,Math.min(1440,Math.ceil((Math.abs(projectionTarget-entryTf)/Math.max(atrTf*0.55,pip(symbol)))*tfMinutes[tf])));
        if(quoteLive&&projectionTarget!==null&&((sideTf==="BUY"&&live>=projectionTarget)||(sideTf==="SELL"&&live<=projectionTarget)))continue; // Target sudah tersentuh/terlewati: jangan terbitkan setup lama.
        const projectionReason="TP1_TARGET="+tp1Target.toFixed(3)+" · TP2_TARGET="+tp2Target.toFixed(3)+" · TP3_TARGET="+tp3Target.toFixed(3)+" · "+(projectionTarget===null?"PROYEKSI_TARGET=NA":"PROYEKSI_TARGET="+projectionTarget.toFixed(3)+" · PROYEKSI_PIPS="+projectionPips!.toFixed(1)+" · ESTIMASI_TARGET_MENIT="+estimatedTargetMinutes)+" · TARGET_BASIS="+(mtfSwingTargets.includes(projectionTarget)?"swing liquidity multi-timeframe":projectionLevels.length?"swing liquidity timeframe pemicu":"ekstrem candle historis");
        const reasonsTf=[stageTf==="WATCH"?"ANTISIPASI AWAL · zona terpetakan sebelum harga masuk":null,inEntry&&!freshQualified?"Harga menyentuh zona; menunggu konfirmasi struktur, momentum, FVG/OB, dan HTF sebelum status FRESH":null,!higherConflictFree?"HTF berlawanan terdeteksi; FRESH diblokir sampai konflik timeframe selesai":null,trend==="BULLISH"||trend==="BEARISH"?"Bias "+trend:null,strongMomentum?"Momentum impulsif terkonfirmasi":directionalMomentum?"Momentum awal; menunggu impulsif untuk FRESH":null,emaBull&&sideTf==="BUY"||emaBear&&sideTf==="SELL"?"EMA20/50 searah":null,structureTf?"BOS/CHoCH struktur searah":null,fvgConfluence?"FVG searah":null,obConfluence?"Order Block/Demand/Supply mendukung":null,pdConfluence?"Premium/Discount searah":null,sweepTf?"Liquidity sweep":null,srConfluence?"Dekat swing level":null,smcAgrees?"SMC 13 metode searah · alignment "+smcAlignment+"% (bukan win rate)":smcSide&&smcSide!=="WAIT"?"SMC multi-metode tidak searah; tidak menambah skor":null,mtfReason,projectionReason].filter(Boolean);
        candidates.push({tf,sideTf,loTf,hiTf,entryTf,atrTf,riskTf,slTarget,tp1Target,tp2Target,tp3Target,scoreTf,buyPct,sellPct,fvgConfluence,fvgZone:selectedZone,srConfluence,structureTf,sweepTf,obConfluence,stageTf,reasonsTf,estimatedTargetMinutes});
       }
      }
     }
     // Pertahankan SEMUA setup valid per timeframe; jangan menyembunyikan peluang lain di balik satu sinyal utama.
     const tfRank:Record<string,number>={M1:1,M5:2,M15:3,M30:4,H1:5,H2:6,H4:7,H8:8,H12:9,D1:10,W1:11};
     candidates.sort((a:any,b:any)=>b.scoreTf-a.scoreTf||(tfRank[b.tf]||0)-(tfRank[a.tf]||0));
     const {data:activeSignals,error:activeError}=await db.from("owner_virtual_signals").select("*").eq("user_id",userId).eq("symbol",symbol).in("status",["WATCH","READY","FRESH"]).order("created_at",{ascending:false});
     if(activeError)throw activeError;
     // Remove active setups whose timeframe/side no longer has a qualified nearby live-market candidate.
     for(const old of activeSignals||[]){
      const replacement=candidates.find((c:any)=>c.tf===old.timeframe&&c.sideTf===old.side);
      const oldMid=(Number(old.entry_low)+Number(old.entry_high))/2;
      const driftLimit=replacement?Math.max(replacement.atrTf*.35,Math.abs((replacement.loTf+replacement.hiTf)/2)*.0002):0;
      const oldTargetMatch=String(old.reason||"").match(/PROYEKSI_TARGET=([0-9]+(?:\.[0-9]+)?)/);
      const oldTarget=oldTargetMatch?Number(oldTargetMatch[1]):null;
      const targetReached=quoteLive&&oldTarget!==null&&Number.isFinite(oldTarget)&&((old.side==="BUY"&&live>=oldTarget)||(old.side==="SELL"&&live<=oldTarget));
      const expired=!old.expires_at||Date.parse(old.expires_at)<=Date.now();
      if(targetReached||expired||!replacement||!Number.isFinite(oldMid)||Math.abs(oldMid-((replacement.loTf+replacement.hiTf)/2))>driftLimit){
       const terminalStatus=targetReached?"COMPLETED":expired?"EXPIRED":"INVALID";
       await db.from("owner_virtual_signals").update({status:terminalStatus,validated_at:new Date().toISOString()}).eq("id",old.id).eq("user_id",userId).in("status",["WATCH","READY","FRESH"]);
      }
     }
     // Replace stale setups promptly; only nearby, currently qualified candidates survive.
     for(const candidate of candidates){
      const {tf,sideTf,loTf,hiTf,entryTf,atrTf,riskTf,slTarget,tp1Target,tp2Target,tp3Target,scoreTf,buyPct,sellPct,reasonsTf,stageTf,fvgZone}=candidate;
      const sameTf=(activeSignals||[]).filter((x:any)=>x.timeframe===tf&&["WATCH","READY","FRESH"].includes(x.status));
      const reasonText="ZERO FLOATING · "+(stageTf==="FRESH"?"FRESH LIVE":"READY / MENUNGGU VALIDASI HARGA")+" · "+tf+" · "+sideTf+" "+symbol+" · Arah naik BUY "+buyPct+"% / SELL "+sellPct+"% · Kekuatan konfluensi "+scoreTf+"% (bukan win rate) · "+(fvgZone?"Zona "+String(fvgZone.type||fvgZone.kind||(sideTf==="BUY"?"DEMAND":"SUPPLY"))+" "+loTf+"–"+hiTf+" · terbentuk "+String(fvgZone.formed_at||""):"Zona teknikal berdasarkan candle tertutup")+" · "+(quoteLive?(stageTf==="FRESH"?"Harga live berada di zona entry.":"Harga live belum masuk zona entry; tunggu retest."):"Feed quote OFFLINE; kandidat dari candle tertutup, bukan entry live.")+" · "+reasonsTf.join(" + ")+tpBasisText;
      const retained=sameTf.find((x:any)=>{
       if(x.side!==sideTf||!["WATCH","READY","FRESH"].includes(x.status)||!x.expires_at||Date.parse(x.expires_at)<=Date.now())return false;
       if(x.status==="FRESH"&&stageTf!=="FRESH")return false;
       const oldMid=(Number(x.entry_low)+Number(x.entry_high))/2,newMid=(loTf+hiTf)/2;
       const driftLimit=Math.max(atrTf*.35,Math.abs((loTf+hiTf)/2)*.0002);
       return Number.isFinite(oldMid)&&Math.abs(oldMid-newMid)<=driftLimit;
      });
      if(retained){
       // Fixed 10-minute setup lifetime. Preserve the deadline while state is unchanged; READY -> FRESH starts a new clock.
       const becameFresh=stageTf==="FRESH"&&retained.status!=="FRESH";
       const hardExpiry=Date.parse(retained.created_at)+setupLifetimeMs(stageTf);
       const nextExpiry=becameFresh?new Date(Date.now()+setupLifetimeMs("FRESH")).toISOString():new Date(Math.min(Date.parse(retained.expires_at),hardExpiry)).toISOString();
       const patch={status:stageTf,entry_low:loTf,entry_high:hiTf,entry_price:entryTf,stop_loss:slTarget,take_profit_1:tp1Target,take_profit_2:tp2Target,take_profit_3:tp3Target,confluence_score:scoreTf,reason:reasonText,expires_at:nextExpiry,fresh_at:becameFresh?nowIso:(retained.fresh_at||null),validated_at:nowIso};
       const {data:updatedSignal,error:updateSignalError}=await db.from("owner_virtual_signals").update(patch).eq("id",retained.id).eq("user_id",userId).select("*").maybeSingle();
       if(updateSignalError)throw updateSignalError;
       // A concurrent scan may have expired/deleted this candidate after the initial read.
       // Zero rows is a benign lost race, not a failed JSON single-row conversion.
       if(!updatedSignal)continue;
       freshCreated.push(updatedSignal);
       if(updatedSignal&&becameFresh)freshAlertEvents.push(updatedSignal);
       continue;
      }
      // Replace stale same-timeframe candidates when direction or technical zone has materially moved.
      for(const old of sameTf){await db.from("owner_virtual_signals").update({status:"INVALID",validated_at:nowIso}).eq("id",old.id).eq("user_id",userId).in("status",["WATCH","READY","FRESH"]);}
      const slTf=slTarget;
      // All candidates are short-lived: READY/WATCH must be revalidated within 10 minutes; FRESH has the same hard expiry.
      const exp=new Date(Date.now()+setupLifetimeMs(stageTf)).toISOString();
      const finalReason=reasonText+(stageTf==="FRESH"?" · Validitas entry FRESH maksimal 10 menit; estimasi target dihitung terpisah.":" · Kandidat READY wajib tervalidasi ulang dalam 10 menit; belum boleh entry.");
      const {data:sig,error:se}=await db.from("owner_virtual_signals").insert({user_id:userId,symbol,timeframe:tf,side:sideTf,entry_low:loTf,entry_high:hiTf,entry_price:entryTf,stop_loss:slTf,take_profit_1:tp1Target,take_profit_2:tp2Target,take_profit_3:tp3Target,confluence_score:scoreTf,reason:finalReason,status:stageTf,expires_at:exp,fresh_at:stageTf==="FRESH"?nowIso:null,validated_at:nowIso}).select("*").single();
      if(se)throw new Error("owner_virtual_signals insert failed for "+symbol+" "+tf+" "+sideTf+": "+(se.message||se.code||"unknown database error"));if(sig)freshCreated.push(sig);if(sig&&String(sig.status||"").toUpperCase()==="FRESH")freshAlertEvents.push(sig);
     }
     // Every published FRESH Zero Floating setup becomes a tracked virtual position immediately.
     // Entry is the setup's published entry_price (not a later scan price), so pips include
     // the move that happens after the setup is issued—even if the owner entered externally.
     const createdPositions:any[]=[];
     for(const sig of freshCreated.filter((x:any)=>PRIORITY_SYMBOLS.includes(String(x.symbol||"").toUpperCase())&&String(x.status||"").toUpperCase()==="FRESH"&&Date.parse(x.expires_at||"")>Date.now())){
      const tf=String(sig.timeframe||"");
      const entry=Number(sig.entry_price),sl=Number(sig.stop_loss),tp1=Number(sig.take_profit_1),tp2=Number(sig.take_profit_2),tp3=Number(sig.take_profit_3);
      if(!(tf in tfMinutes)||!(entry>0)||!(sl>0)||!(tp1>0)||!(tp2>0)||!(tp3>0)||!["BUY","SELL"].includes(String(sig.side||"").toUpperCase()))continue;
      const {data:existing,error:existingError}=await db.from("owner_virtual_positions").select("id").eq("user_id",userId).eq("symbol",sig.symbol).eq("timeframe",tf).in("status",["OPEN","TP1","TP2"]).like("reason","ZERO FLOATING · SETUP TRACKED%");
      if(existingError)throw existingError;
      if(existing?.length)continue;
      const trackedReason="ZERO FLOATING · SETUP TRACKED · "+tf+" "+sig.side+" "+sig.symbol+" · pips dihitung sejak setup diterbitkan; harga entry acuan mengikuti entry setup · "+String(sig.reason||"");
      const {data:tracked,error:trackError}=await db.from("owner_virtual_positions").insert({
       user_id:userId,symbol:sig.symbol,side:sig.side,timeframe:tf,entry_price:entry,current_price:entry,
       stop_loss:sl,initial_stop_loss:sl,take_profit_1:tp1,take_profit_2:tp2,take_profit_3:tp3,current_pips:0,best_pips:0,protected_pips:0,
       status:"OPEN",reason:trackedReason,confluence_score:Number(sig.confluence_score||0),
       source:"Zero Floating published setup · "+sig.symbol+" · "+tf,opened_at:sig.created_at||nowIso
      }).select("*").single();
      if(trackError){if(trackError.code==="23505")continue;throw trackError;}
      createdPositions.push(tracked);
     }
     for(const row of rows){
      const tf=String(row.timeframe||"");
      if(!(tf in tfMinutes))continue;
      const px=Number(row.last_price);
      if(!(px>0))continue;
      const side=row.trend==="BULLISH"?"BUY":row.trend==="BEARISH"?"SELL":"";
      if(!side)continue;
      // A running position may only be opened from a fully qualified LIVE candidate.
      // All TFs are scanned, but weak / waiting-retest candidates remain candidates, not positions.
      const ev=(row.events||[]).map((x:any)=>String(x.type||""));
      const confirmation=side==="BUY"
       ?ev.some((x:string)=>/BULLISH BOS|LIQUIDITY SWEEP LOW|BULLISH CHoCH/.test(x))
       :ev.some((x:string)=>/BEARISH BOS|LIQUIDITY SWEEP HIGH|BEARISH CHoCH/.test(x));
      const qualified=candidates.find((c:any)=>c.tf===tf&&c.sideTf===side);
      if(!qualified||qualified.stageTf!=="FRESH"||!qualified.structureTf||(!qualified.fvgConfluence&&!qualified.obConfluence)||!confirmation)continue;
      const zone={low:qualified.loTf,high:qualified.hiTf};
      if(!zone||!Number.isFinite(Number(zone.low))||!Number.isFinite(Number(zone.high)))continue;
      const lo=Math.min(Number(zone.low),Number(zone.high)),hi=Math.max(Number(zone.low),Number(zone.high));
      const candles=Array.isArray(row.chart_candles)?row.chart_candles:[];
      const ranges=candles.slice(-15).map((b:any)=>Math.max(Number(b.high)-Number(b.low),Math.abs(Number(b.high)-Number(b.close)),Math.abs(Number(b.low)-Number(b.close)))).filter((v:number)=>Number.isFinite(v)&&v>0);
      const atr=ranges.length?ranges.reduce((a:number,b:number)=>a+b,0)/ranges.length:0;
      if(!(atr>0))continue;
      const near=quoteLive&&live>=lo-atr*.35&&live<=hi+atr*.35;
      const livePad=Math.max((hi-lo)*.5,Math.abs(live)*.0002);
      const liveInEntry=quoteLive&&live>=lo&&live<=hi;
      if(!quoteLive||!near||!liveInEntry)continue;
      const entry=live,sl=side==="BUY"?lo-atr*.25:hi+atr*.25,risk=Math.abs(entry-sl);
      if(!(risk>0)||!Number.isFinite(risk)||risk/px>.02)continue;
      const {data:existing,error:existingError}=await db.from("owner_virtual_positions")
       .select("id,side,status").eq("user_id",userId).eq("symbol",symbol).eq("timeframe",tf)
       .in("status",["OPEN","TP1","TP2"]).order("opened_at",{ascending:false}).limit(1).maybeSingle();
      if(existingError)throw existingError;
      if(existing)continue;
      const score=qualified.scoreTf;
      const reason="ZERO FLOATING · ENTRY VALID LIVE · "+tf+" "+side+" "+symbol+" · harga live berada di zona entry · struktur searah terkonfirmasi · "+(qualified.fvgConfluence?"FVG searah · ":"")+(qualified.obConfluence?"Order Block searah · ":"")+"konfluensi "+score+"% (bukan win rate).";
      const {data:inserted,error:ie}=await db.from("owner_virtual_positions").insert({
       user_id:userId,symbol,side,timeframe:tf,entry_price:entry,current_price:live,
       stop_loss:sl,initial_stop_loss:sl,take_profit_1:side==="BUY"?entry+2*risk:entry-2*risk,
       take_profit_2:side==="BUY"?entry+3*risk:entry-3*risk,take_profit_3:side==="BUY"?entry+4*risk:entry-4*risk,current_pips:0,best_pips:0,
       protected_pips:0,status:"OPEN",reason,confluence_score:score,source:"BiQuote live · Zero Floating "+tf
      }).select("*").single();
      if(ie){if(ie.code==="23505")continue;throw ie;}
      createdPositions.push(inserted);
     }
     const diagnosticReasons:string[]=[];
     if(!rows.length)diagnosticReasons.push("Tidak ada timeframe dengan candle valid/terbaru dari market-engine.");
     if(rows.length&&candidates.length===0)diagnosticReasons.push("Candle tersedia, tetapi belum ada setup yang lolos struktur, momentum, zona, dan konfirmasi HTF; threshold tidak diturunkan.");
     if(!quoteLive)diagnosticReasons.push("Quote live tidak tersedia atau berumur lebih dari 300 detik; kandidat tidak boleh dipromosikan menjadi FRESH.");
     const freshCandidateCount=candidates.filter((x:any)=>x.stageTf==="FRESH").length;
     if(freshCandidateCount)diagnosticReasons.push("Sinyal FRESH tervalidasi tersedia: "+freshCandidateCount+" timeframe. Entry/SL/TP sudah tersimpan; posisi virtual terpisah dapat tertahan bila timeframe masih memiliki posisi aktif.");
     if(candidates.length){const stageCounts=candidates.reduce((a:any,x:any)=>{const k=String(x.stageTf||"UNKNOWN");a[k]=(a[k]||0)+1;return a;},{});diagnosticReasons.push("Kandidat teknikal tersimpan/terbarui: "+candidates.length+" timeframe ("+Object.entries(stageCounts).map(([k,v])=>k+" "+v).join(", ")+"). READY/WATCH menunggu retest; posisi virtual hanya dibuat saat FRESH dan harga live berada di zona.");}
     return {symbol,created:createdPositions.length>0,created_count:createdPositions.length,positions:createdPositions,valid_timeframes:rows.length,candidate_timeframes:candidates.length,fresh_candidate_timeframes:freshCandidateCount,quote_status:quote.status||"UNKNOWN",quote_age_seconds:Number.isFinite(age)?age:null,diagnostics:{state:createdPositions.length?"POSITION_CREATED":freshCandidateCount?"FRESH_SIGNAL_AVAILABLE":candidates.length?"CANDIDATE_WAITING":rows.length?"NO_QUALIFIED_SETUP":"NO_VALID_CANDLES",reasons:diagnosticReasons,scan_timeframes:rows.map((x:any)=>x.timeframe),timeframe_statuses:(d.timeframes||[]).map((x:any)=>({timeframe:x.timeframe,status:x.status,candle_count:x.candle_count,candle_age_seconds:x.candle_age_seconds,source:x.source,error:x.error,feed_diagnostics:x.feed_diagnostics})),candidate_sides:[...new Set(candidates.map((x:any)=>x.sideTf))],live_quote_required_for_fresh:true,stale_after_seconds:300,setup_expiry_minutes:10}};
    }catch(e){return {symbol,created:false,error:String(e?.message||e).slice(0,300),stage:"scan_symbol"};}
   }));
   const created=results.filter((x:any)=>x.created);
   // Notify only the owner's registered devices, and only when a setup first becomes FRESH.
   // Repeated scans of an unchanged FRESH setup do not send duplicate notifications.
   const uniqueFresh=[...new Map(freshAlertEvents.map((x:any)=>[String(x.id),x])).values()]
    .sort((a:any,b:any)=>Number(b.confluence_score||0)-Number(a.confluence_score||0));
   const pushResult:any={status:uniqueFresh.length?"pending":"no_new_fresh_setup",sent:0,failed:0};
   if(uniqueFresh.length){
    try{
     const {data:subs,error:subError}=await db.from("push_subscriptions").select("id,subscription").eq("user_id",userId);
     if(subError)throw subError;
     if(!(subs||[]).length){pushResult.status="no_owner_device_registered";}
     else{
      const {data:privateKey,error:keyError}=await db.rpc("get_news_push_vapid_private_key");
      if(keyError||!privateKey)throw new Error("VAPID private key unavailable");
      const publicKey="BFFqStWjPiRarL3JUvF8BnmM3GWBA5Go8_REDbNi11PTe5n6-0ciBtnJY10KQubNJ69Ve3TdI28ADv398LvSvo8";
      webpush.setVapidDetails(Deno.env.get("VAPID_SUBJECT")||"mailto:support@ritelai-vision.pages.dev",publicKey,String(privateKey));
      const best=uniqueFresh[0],side=String(best.side||"").toUpperCase();
      const title="RitelAI · ZERO FLOATING · "+uniqueFresh.length+" SETUP FRESH";
      const body=[side,best.symbol,best.timeframe,"Entry "+Number(best.entry_price).toPrecision(7),"SL "+Number(best.stop_loss).toPrecision(7),"TP1 "+Number(best.take_profit_1).toPrecision(7),uniqueFresh.length>1?("+"+(uniqueFresh.length-1)+" setup FRESH lain"):""].filter(Boolean).join(" · ");
      for(const sub of subs||[]){
       try{
        await webpush.sendNotification(sub.subscription,JSON.stringify({title,body,url:"./",tag:"ritelai-ozf-fresh-"+best.symbol+"-"+best.timeframe+"-"+best.id,renotify:false}));
        pushResult.sent++;
       }catch(err:any){
        pushResult.failed++;
        if(err?.statusCode===404||err?.statusCode===410)await db.from("push_subscriptions").delete().eq("id",sub.id);
       }
      }
      pushResult.status=pushResult.failed?"partial":"sent";
     }
    }catch(e){pushResult.status="error";pushResult.error=String(e).slice(0,180);}
   }
   console.log("ZERO_FLOATING_SCAN_DIAGNOSTICS",JSON.stringify({active_symbol:scanSymbols[0],results:results.map((x:any)=>({symbol:x.symbol,valid_timeframes:x.valid_timeframes,candidate_timeframes:x.candidate_timeframes,quote_status:x.quote_status,quote_age_seconds:x.quote_age_seconds,diagnostics:x.diagnostics,error:x.error}))}));
   const telegramDispatch:any={status:"disabled_by_user",sent:0,failed:0};
   return reply({status:"ok",active_symbol:scanSymbols[0],scheduled_symbols:scanSymbols,scanned:scanSymbols.length,scan_scope:"WIB_PRIORITY",created_count:created.length,created:created.map((x:any)=>x.position),fresh_signal_count:freshCreated.length,fresh_signals_created:freshCreated,push_notification:pushResult,telegram_dispatch:telegramDispatch,results,warning:"Posisi virtual website, bukan transaksi broker."});
  }
  if(action==="snapshot"){
   const activeSymbol=scheduledPrioritySymbol();
   await purgeExpiredSignals(userId);
   const {data:positions,error}=await db.from("owner_virtual_positions").select("*").eq("user_id",userId).in("symbol",PRIORITY_SYMBOLS).in("status",["OPEN","TP1","TP2"]).or("reason.like.ZERO FLOATING · ENTRY VALID LIVE%,reason.like.ZERO FLOATING · SETUP TRACKED%,source.like.BiQuote live · Zero Floating%").order("opened_at",{ascending:false}).limit(40);
   if(error)throw error;
   const {data:settings}=await db.from("owner_zero_floating_settings").select("*").eq("user_id",userId).maybeSingle();
   const updated=[];
   const targetAlerts:any[]=[];
   // Reuse one live quote and one MTF snapshot per symbol within this response.
   // A dashboard snapshot may contain many positions/signals for the same instrument;
   // sequentially refetching identical provider data for each row creates avoidable latency.
   const quoteCache=new Map<string,Promise<any>>();
   const analysisCache=new Map<string,Promise<any>>();
   const getQuote=(symbol:string)=>{const key=String(symbol||"").toUpperCase();if(!quoteCache.has(key))quoteCache.set(key,market(userId,{action:"broker_quote",symbol:key}));return quoteCache.get(key)!;};
   const getAnalysis=(symbol:string)=>{const key=String(symbol||"").toUpperCase();if(!analysisCache.has(key))analysisCache.set(key,market(userId,{action:"smc_multi_timeframe",symbol:key,timeframe:"M15"}));return analysisCache.get(key)!;};
   for(const p of positions||[]){
    try{
     const q=await getQuote(p.symbol);
     const quote=q.broker_quote||{},now=Number(quote.mid);
     const quoteAge=Number(quote.quote_age_seconds);
     if(quote.status!=="LIVE"||!(now>0)||!Number.isFinite(quoteAge)||quoteAge<0||quoteAge>300){
      // Feed offline must not erase/close an already-open virtual position.
      // Preserve last known running pips and show the feed as stale until the next valid tick.
      updated.push({...p,feed_status:quote.status==="LIVE"||quote.status==="CLOSED"?"STALE":(quote.status||"OFFLINE"),feed_reason:quote.reason||(Number.isFinite(quoteAge)?"Kutipan harga sudah berumur "+Math.round(quoteAge)+" detik":"Harga live belum tersedia"),quote_age_seconds:Number.isFinite(quoteAge)?quoteAge:null});
      continue;
     }
     const unit=pip(p.symbol),raw=(p.side==="BUY"?(now-Number(p.entry_price)):(Number(p.entry_price)-now))/unit;
     // Revalidate an open virtual position against current multi-timeframe structure.
     let structureInvalid=false,structureReason="";
     try{
      const liveAnalysis=await getAnalysis(p.symbol);
      const validRows=(liveAnalysis.timeframes||[]).filter((x:any)=>x.status==="ok");
      const ownTf=validRows.find((x:any)=>String(x.timeframe||"")===String(p.timeframe||""));
      const opposite=!!ownTf&&(p.side==="BUY"?ownTf.trend==="BEARISH":ownTf.trend==="BULLISH");
      if(opposite){structureInvalid=true;structureReason="Struktur timeframe "+p.timeframe+" berbalik berlawanan dengan posisi "+p.side+".";}
     }catch{}
     if(structureInvalid){
      const closedAt=new Date().toISOString();
      const riskDistance=Math.abs(Number(p.entry_price)-Number(p.initial_stop_loss??p.stop_loss));
       const realizedR=riskDistance>0?((p.side==="BUY"?now-Number(p.entry_price):Number(p.entry_price)-now)/riskDistance):null;
       const patch={current_price:now,current_pips:+raw.toFixed(2),status:"CLOSED_INVALID",closed_at:closedAt,close_price:now,close_pips:+raw.toFixed(2),realized_r:realizedR===null?null:+realizedR.toFixed(3),close_reason:structureReason,last_tick_at:closedAt};
      // Compare-and-set the observed active status: a concurrent snapshot may already have closed this position.
      const {data:transitioned,error:closeError}=await db.from("owner_virtual_positions").update(patch)
       .eq("id",p.id).eq("user_id",userId).eq("status",String(p.status)).select("id").maybeSingle();
      if(closeError)throw closeError;
      if(transitioned){
       updated.push({...p,...patch,feed_status:quote.status,quote_source:quote.source,quote_age_seconds:quote.quote_age_seconds});
      }else{
       const {data:latest,error:latestError}=await db.from("owner_virtual_positions").select("*").eq("id",p.id).eq("user_id",userId).maybeSingle();
       if(latestError)throw latestError;
       if(latest)updated.push({...latest,feed_status:quote.status,quote_source:quote.source,quote_age_seconds:quote.quote_age_seconds});
      }
      continue;
     }
     const best=Math.max(Number(p.best_pips||0),raw);
     const be=Number(settings?.break_even_trigger_pips??5),lockAt=Number(settings?.profit_lock_trigger_pips??10),lock=Number(settings?.profit_lock_pips??2),trail=Number(settings?.trailing_distance_pips??5);
     let protectedPips=Number(p.protected_pips||0);
     let protectedStop=Number(p.stop_loss);
     if(raw>=be){protectedPips=Math.max(protectedPips,0);protectedStop=p.side==="BUY"?Math.max(protectedStop,Number(p.entry_price)):Math.min(protectedStop,Number(p.entry_price));}
     if(raw>=lockAt){const lockValue=Math.max(0,Math.min(lock,raw-trail));protectedPips=Math.max(protectedPips,lockValue);const lockPrice=Number(p.entry_price)+(p.side==="BUY"?1:-1)*lockValue*unit;protectedStop=p.side==="BUY"?Math.max(protectedStop,lockPrice):Math.min(protectedStop,lockPrice);}
     let status=String(p.status);
     const slHit=p.side==="BUY"?now<=protectedStop:now>=protectedStop;
     const tp1Hit=p.side==="BUY"?now>=Number(p.take_profit_1):now<=Number(p.take_profit_1);
     const tp2Hit=p.side==="BUY"?now>=Number(p.take_profit_2):now<=Number(p.take_profit_2);
     const tp3Hit=p.side==="BUY"?now>=Number(p.take_profit_3):now<=Number(p.take_profit_3);
     // A single sampled quote cannot establish which level was hit first after a price gap.
     // Mark a simultaneous SL/TP crossing as VOID/ambiguous; never award a false TP win.
     const targetHit=tp3Hit||tp2Hit||tp1Hit;
     const ambiguousCross=slHit&&targetHit;
     if(ambiguousCross)status="CLOSED_INVALID";
     else if(slHit)status="SL";
     else if(tp3Hit)status="TP3";
     else if(tp2Hit)status="TP2";
     else if(tp1Hit)status=status==="OPEN"?"TP1":status;
     const closed=["SL","TP3","CLOSED_INVALID"].includes(status);
     const closeReason=ambiguousCross?"AMBIGUOUS · Satu sampel harga melewati SL dan TP; urutan intrabar tidak dapat diverifikasi.":status==="SL"?"SL tersentuh berdasarkan quote live.":status==="TP3"?"TP3 tercapai berdasarkan quote live.":null;
     const closedAt=closed?new Date().toISOString():null;
      const riskDistance=Math.abs(Number(p.entry_price)-Number(p.initial_stop_loss??p.stop_loss));
      const realizedR=riskDistance>0?((p.side==="BUY"?now-Number(p.entry_price):Number(p.entry_price)-now)/riskDistance):null;
      const patch={current_price:now,current_pips:+raw.toFixed(2),best_pips:+best.toFixed(2),protected_pips:+protectedPips.toFixed(2),stop_loss:protectedStop,status,last_tick_at:closedAt||new Date().toISOString(),closed_at:closedAt,close_price:closed?now:null,close_pips:closed?+raw.toFixed(2):null,realized_r:closed&&realizedR!==null?+realizedR.toFixed(3):null,close_reason:closed?closeReason:null};
     // Compare-and-set the observed status so concurrent snapshots cannot emit duplicate target alerts.
     const {data:transitioned,error:up}=await db.from("owner_virtual_positions").update(patch)
      .eq("id",p.id).eq("user_id",userId).eq("status",String(p.status)).select("id").maybeSingle();
     if(up)throw up;
     if(transitioned){
      if(status==="TP1"&&String(p.status)==="OPEN")targetAlerts.push({position:p,target:"TP1",price:now});
      if(status==="TP2"&&String(p.status)!=="TP2")targetAlerts.push({position:p,target:"TP2",price:now});
      if(status==="TP3"&&String(p.status)!=="TP3")targetAlerts.push({position:p,target:"TP3",price:now});
      updated.push({...p,...patch,feed_status:quote.status,quote_source:quote.source,quote_age_seconds:quote.quote_age_seconds});
     }else{
      // Another snapshot won the status transition; return persisted state, never the losing snapshot's proposed patch.
      const {data:latest,error:latestError}=await db.from("owner_virtual_positions").select("*").eq("id",p.id).eq("user_id",userId).maybeSingle();
      if(latestError)throw latestError;
      if(latest)updated.push({...latest,feed_status:quote.status,quote_source:quote.source,quote_age_seconds:quote.quote_age_seconds});
     }
    }catch(e){
     // Snapshot errors do not close a running virtual position; retain its last pips.
     updated.push({...p,feed_status:"OFFLINE",feed_reason:String(e)});
    }
   }
   let targetPush:any={sent:0,failed:0};
   if(targetAlerts.length){
    try{
     const {data:subs,error:subErr}=await db.from("push_subscriptions").select("id,subscription").eq("user_id",userId);
     if(subErr)throw subErr;
     const {data:privateKey,error:keyErr}=await db.rpc("get_news_push_vapid_private_key");
     if(keyErr||!privateKey)throw new Error("VAPID key unavailable");
     const publicKey="BFFqStWjPiRarL3JUvF8BnmM3GWBA5Go8_REDbNi11PTe5n6-0ciBtnJY10KQubNJ69Ve3TdI28ADv398LvSvo8";
     webpush.setVapidDetails(Deno.env.get("VAPID_SUBJECT")||"mailto:support@ritelai-vision.pages.dev",publicKey,String(privateKey));
     for(const event of targetAlerts){
      const p=event.position,title="RitelAI · "+event.target+" HIT · "+p.side+" "+p.symbol;
      const body=["TF "+p.timeframe,"Harga "+event.price,"Entry "+p.entry_price,"SL "+p.stop_loss,"TP1 "+p.take_profit_1,"TP2 "+p.take_profit_2,"TP3 "+p.take_profit_3].join(" · ");
      for(const sub of subs||[]){
       try{await webpush.sendNotification(sub.subscription,JSON.stringify({title,body,url:"./",tag:"ritelai-target-"+p.id+"-"+event.target,renotify:false}));targetPush.sent++;}
       catch(err:any){targetPush.failed++;if(err?.statusCode===404||err?.statusCode===410)await db.from("push_subscriptions").delete().eq("id",sub.id);}
      }
     }
    }catch(e){targetPush.error=String(e).slice(0,180);}
   }
   const {data:freshSignals}=await db.from("owner_virtual_signals").select("*").eq("user_id",userId).eq("symbol",activeSymbol).in("status",["WATCH","READY","FRESH"]).order("created_at",{ascending:false}).limit(150);
   const freshWithQuotes=[];
   for(const signal of freshSignals||[]){
    try{
     const q=await getQuote(signal.symbol);
     const quote=q.broker_quote||{},live=Number(quote.mid),age=Number(quote.quote_age_seconds);
     const quoteLive=quote.status==="LIVE"&&live>0&&Number.isFinite(age)&&age>=0&&age<=300;
     const entry=Number(signal.entry_price||((Number(signal.entry_low)+Number(signal.entry_high))/2));
     const currentPips=quoteLive&&entry>0?+((signal.side==="BUY"?(live-entry):(entry-live))/pip(signal.symbol)).toFixed(1):null;
     const expiry=Date.parse(signal.expires_at||"");
     let displayStatus=String(signal.status||"FRESH");
     let validationReason="";
     // Every setup state is short-lived and revalidated against a fresh live quote.
     if(["WATCH","READY","FRESH"].includes(displayStatus)&&(!Number.isFinite(expiry)||expiry<=Date.now())){
      displayStatus="EXPIRED";validationReason="Masa berlaku setup 10 menit habis; setup ditutup dan disimpan untuk riwayat audit.";
      await db.from("owner_virtual_signals").update({status:"EXPIRED",validated_at:new Date().toISOString()}).eq("id",signal.id).eq("user_id",userId).in("status",["WATCH","READY","FRESH"]);
      continue;
     }else if(quoteLive&&((Number(signal.take_profit_1)>0&&(signal.side==="BUY"?live>=Number(signal.take_profit_1):live<=Number(signal.take_profit_1)))||(Number(signal.take_profit_2)>0&&(signal.side==="BUY"?live>=Number(signal.take_profit_2):live<=Number(signal.take_profit_2)))||(Number(signal.take_profit_3)>0&&(signal.side==="BUY"?live>=Number(signal.take_profit_3):live<=Number(signal.take_profit_3))))){
      displayStatus="COMPLETED";validationReason="Target TP setup sudah tercapai/terlewati; setup ditutup dan disimpan untuk riwayat audit.";
      await db.from("owner_virtual_signals").update({status:"COMPLETED",validated_at:new Date().toISOString()}).eq("id",signal.id).eq("user_id",userId).in("status",["WATCH","READY","FRESH"]);
      continue;
     }else if(quoteLive&&Number(signal.stop_loss)>0&&((signal.side==="BUY"&&live<=Number(signal.stop_loss))||(signal.side==="SELL"&&live>=Number(signal.stop_loss)))){
      displayStatus="INVALID";validationReason="Harga live telah menyentuh/melewati Stop Loss; setup digugurkan dan disimpan untuk riwayat audit.";
      await db.from("owner_virtual_signals").update({status:"INVALID",validated_at:new Date().toISOString()}).eq("id",signal.id).eq("user_id",userId).in("status",["WATCH","READY","FRESH"]);
     }else if(!quoteLive){
      // Keep analytical WATCH/READY candidates visible during quote outages, but never
      // certify them as FRESH. Only a previously-FRESH setup is invalidated without a live tick.
      if(displayStatus==="WATCH"||displayStatus==="READY"){
       validationReason="Feed live belum tersedia; kandidat tetap ditampilkan sebagai referensi dan tidak dipromosikan ke FRESH."+(quote.reason?" · "+quote.reason:"");
       freshWithQuotes.push({...signal,display_status:displayStatus,validation_reason:validationReason,fresh_is_valid:false,fresh_live_price:null,fresh_current_pips:null,fresh_feed_status:quote.status||"UNAVAILABLE"});
       continue;
      }
      await db.from("owner_virtual_signals").update({status:"INVALID",validated_at:new Date().toISOString()}).eq("id",signal.id).eq("user_id",userId).eq("status","FRESH");
      continue;
     }else if(displayStatus==="WATCH"||displayStatus==="READY"){
      validationReason=(displayStatus==="WATCH"?"Harga mendekati zona; pantau konfirmasi.":"Setup mendekati valid; tunggu harga masuk area entry untuk FRESH.")+(signal.reason?" · "+signal.reason:"");
     }else if(displayStatus==="FRESH"){
      const lo=Math.min(Number(signal.entry_low),Number(signal.entry_high)),hi=Math.max(Number(signal.entry_low),Number(signal.entry_high));
      const zoneWidth=hi-lo;
      if(!(zoneWidth>0)||zoneWidth/Math.max(live,1)>0.005){
       displayStatus="INVALID";validationReason="Zona entry terlalu lebar untuk entry presisi (lebih dari 0,5% harga); sinyal digugurkan dan disimpan untuk riwayat audit.";
       await db.from("owner_virtual_signals").update({status:"INVALID",validated_at:new Date().toISOString()}).eq("id",signal.id).eq("user_id",userId).in("status",["WATCH","READY","FRESH"]);
       continue;
      }
      const pad=Math.max(Math.min(zoneWidth*0.1,Math.abs(live)*0.00005),Math.abs(live)*0.00002);
      const inEntry=live>=lo-pad&&live<=hi+pad;
      if(!inEntry){
       // A FRESH entry that moved away is no longer actionable; remove it and let the next scan validate a replacement.
       displayStatus="INVALID";validationReason="Momentum FRESH sudah lewat dari zona entry; sinyal lama digugurkan dan disimpan untuk riwayat audit.";
       await db.from("owner_virtual_signals").update({status:"INVALID",validated_at:new Date().toISOString()}).eq("id",signal.id).eq("user_id",userId).eq("status","FRESH");
       continue;
      }else validationReason="Harga live berada di area entry dan belum menyentuh Stop Loss."+(signal.reason?" · "+signal.reason:"");
     }
     freshWithQuotes.push({...signal,display_status:displayStatus,validation_reason:validationReason,fresh_is_valid:displayStatus==="FRESH",fresh_live_price:quoteLive?live:null,fresh_current_pips:currentPips,fresh_feed_status:quoteLive?quote.status:"STALE"});
    }catch(error){
     // Provider exceptions follow the same rule as an unavailable quote: retain WATCH/READY
     // for visibility, but invalidate FRESH because its live entry can no longer be certified.
     const state=String(signal.status||"").toUpperCase();
     if(state==="WATCH"||state==="READY"){
      freshWithQuotes.push({...signal,display_status:state,validation_reason:"Feed live gagal diambil; kandidat tetap terlihat sebagai referensi, bukan entry aktif. "+String(error).slice(0,180),fresh_is_valid:false,fresh_live_price:null,fresh_current_pips:null,fresh_feed_status:"UNAVAILABLE"});
     }else{
      await db.from("owner_virtual_signals").update({status:"INVALID",validated_at:new Date().toISOString()}).eq("id",signal.id).eq("user_id",userId).eq("status","FRESH");
     }
    }
   }
   const {data:closedPositions,error:closedError}=await db.from("owner_virtual_positions").select("*").eq("user_id",userId).in("symbol",PRIORITY_SYMBOLS).in("status",["SL","TP3","CLOSED_INVALID"]).order("closed_at",{ascending:false}).limit(50);if(closedError)throw closedError;
   const closedWithOutcome=(closedPositions||[]).map((p:any)=>({...p,outcome:p.status==="TP3"?"WIN":p.status==="SL"?"LOSS":"VOID"}));
   return reply({status:"ok",active_symbol:activeSymbol,positions:updated.filter((p:any)=>String(p.symbol||"").toUpperCase()===activeSymbol),closed_positions:closedWithOutcome,target_notifications:targetPush,target_events:targetAlerts.filter((x:any)=>String(x.position.symbol||"").toUpperCase()===activeSymbol).map((x:any)=>({symbol:x.position.symbol,timeframe:x.position.timeframe,target:x.target,price:x.price})),fresh_signals:freshWithQuotes,scanned_at:new Date().toISOString(),source:"BiQuote website tick feed",settings:settings||null,disclaimer:"Pips dihitung dari posisi virtual website. Spread, komisi, slippage, ukuran lot dan P/L broker tidak dihitung."});
  }
  return reply({error:"Unknown action"},400);
 }catch(e){return reply({error:e instanceof Error?e.message:String(e)},500);}
});
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.8";
const URL=Deno.env.get("SUPABASE_URL")!;
const SERVICE=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const BOT=Deno.env.get("TELEGRAM_BOT_TOKEN")!;
const db=createClient(URL,SERVICE,{auth:{persistSession:false}});
const out=(x:any,s=200)=>new Response(JSON.stringify(x),{status:s,headers:{"Content-Type":"application/json"}});
const SYMBOLS=["XAUUSD","BTCUSD","EURUSD","GBPUSD","USDJPY","US30","ETHUSD","SOLUSD"];
const SIGNAL_CAPS:Record<string,number>={free:5,starter:30,pro:100,elite:150};
const esc=(v:any)=>String(v??"").replace(/[&<>]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;"}[c]!));
const price=(v:any)=>Number(v).toLocaleString("en-US",{maximumFractionDigits:5});
async function send(chat:number,msg:string){
 const r=await fetch("https://api.telegram.org/bot"+BOT+"/sendMessage",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({chat_id:chat,text:msg,parse_mode:"HTML",disable_web_page_preview:true}),signal:AbortSignal.timeout(12000)});
 const j=await r.json();if(!r.ok||!j.ok)throw Error(j.description||"Telegram send failed");return j.result?.message_id;
}
Deno.serve(async(req)=>{
 if(req.method!=="POST")return out({error:"POST required"},405);
 try{
  const token=req.headers.get("x-cron-secret")||"";
  if(!token)return out({error:"Unauthorized"},401);
  const {data:ok,error:ve}=await db.rpc("verify_news_push_cron_secret",{p_token:token});
  if(ve||ok!==true)return out({error:"Unauthorized"},401);
  if(!BOT)return out({error:"Telegram bot token missing"},503);

  const [{data:links,error:le},{data:owners,error:oe}]=await Promise.all([
   db.from("telegram_accounts").select("user_id,chat_id"),
   db.from("profiles").select("id").eq("role","owner").limit(1)
  ]);
  if(le)throw le;if(oe)throw oe;
  const scannerUserId=owners?.[0]?.id;
  if(!scannerUserId)return out({error:"Owner scanner account not found"},503);
  if(!links?.length)return out({status:"ok",linked_accounts:0,scanned:0,sent:0,skipped:0,failed:0});

  // Read each recipient's entitlement and rolling 30-day signal usage.
  const recipients=await Promise.all(links.map(async(link:any)=>{
   const [{data:profile,error:pe},{data:sub,error:se}]=await Promise.all([
    db.from("profiles").select("role").eq("id",link.user_id).maybeSingle(),
    db.from("subscriptions").select("status,ends_at,plans(code)").eq("user_id",link.user_id).eq("status","active").gt("ends_at",new Date().toISOString()).order("ends_at",{ascending:false}).limit(1).maybeSingle()
   ]);
   if(pe)throw pe;if(se)throw se;
   const role=String(profile?.role||"").toLowerCase();
   const privileged=["owner","admin","super_admin"].includes(role);
   const plan=String((sub as any)?.plans?.code||"free").toLowerCase();
   const cap=privileged?Number.POSITIVE_INFINITY:(SIGNAL_CAPS[plan]??0);
   if(cap<=0)return {...link,cap,used:0,eligible:false};
   let used=0;
   if(Number.isFinite(cap)){
    const {count,error:ce}=await db.from("telegram_signal_events").select("id",{count:"exact",head:true}).eq("user_id",link.user_id).eq("status","sent").gte("sent_at",new Date(Date.now()-30*24*60*60*1000).toISOString());
    if(ce)throw ce;used=count||0;
   }
   return {...link,cap,used,eligible:used<cap};
  }));
  const activeRecipients=recipients.filter((x:any)=>x.eligible);
  if(!activeRecipients.length)return out({status:"ok",linked_accounts:links.length,scanned:0,sent:0,skipped:links.length,failed:0,reason:"All recipients reached their 30-day quota or are ineligible"});

  // One global market scan per minute, then fan out the same validated signal.
  // This avoids multiplying Market Engine requests by the number of Telegram users.
  const symbol=SYMBOLS[Math.floor(Date.now()/60000)%SYMBOLS.length];
  const r=await fetch(URL+"/functions/v1/market-engine",{method:"POST",headers:{"content-type":"application/json","apikey":SERVICE,"Authorization":"Bearer "+SERVICE},body:JSON.stringify({action:"smc_multi_timeframe",symbol,timeframe:"M15",internal_user_id:scannerUserId}),signal:AbortSignal.timeout(45000)});
  const d=await r.json();
  if(!r.ok||!Array.isArray(d.timeframes))return out({status:"scan_error",symbol,http_status:r.status,details:d?.error||"Market Engine returned invalid data",linked_accounts:links.length,scanned:1,sent:0,skipped:0,failed:1},502);
  const rows=d.timeframes.filter((x:any)=>x.status==="ok");
  if(rows.length<6)return out({status:"ok",symbol,linked_accounts:links.length,scanned:1,sent:0,skipped:0,failed:0,reason:"Less than 6 valid timeframes"});
  const bull=rows.filter((x:any)=>x.trend==="BULLISH").length;
  const bear=rows.filter((x:any)=>x.trend==="BEARISH").length;
  const m15=rows.find((x:any)=>x.timeframe==="M15");
  if(!m15||!Number.isFinite(Number(m15.last_price)))return out({status:"ok",symbol,linked_accounts:links.length,scanned:1,sent:0,skipped:0,failed:0,reason:"M15 price unavailable"});
  const ev=(m15.events||[]).map((x:any)=>String(x.type||""));
  const px=Number(m15.last_price);
  let side="",zone:any=null,reason="";
  if(bull>=6&&m15.trend==="BULLISH"&&m15.buy_zone&&px>=Number(m15.buy_zone.low)&&px<=Number(m15.buy_zone.high)&&(ev.includes("BULLISH BOS")||ev.includes("LIQUIDITY SWEEP LOW"))){
   side="BUY";zone=m15.buy_zone;reason="Konfluensi bullish minimal 6 timeframe, harga berada di buy zone, dan ada konfirmasi BOS/sweep low.";
  }else if(bear>=6&&m15.trend==="BEARISH"&&m15.sell_zone&&px>=Number(m15.sell_zone.low)&&px<=Number(m15.sell_zone.high)&&(ev.includes("BEARISH BOS")||ev.includes("LIQUIDITY SWEEP HIGH"))){
   side="SELL";zone=m15.sell_zone;reason="Konfluensi bearish minimal 6 timeframe, harga berada di sell zone, dan ada konfirmasi BOS/sweep high.";
  }else return out({status:"ok",symbol,linked_accounts:links.length,scanned:1,sent:0,skipped:0,failed:0,reason:"No validated BUY/SELL setup"});
  const entry=px,sl=side==="BUY"?Number(zone.low):Number(zone.high),risk=Math.abs(entry-sl);
  if(!(risk>0)||!Number.isFinite(risk)||risk/entry>0.02)return out({status:"ok",symbol,linked_accounts:links.length,scanned:1,sent:0,skipped:0,failed:0,reason:"Risk filter rejected setup"});
  const tp1=side==="BUY"?entry+2*risk:entry-2*risk,tp2=side==="BUY"?entry+3*risk:entry-3*risk;
  const candle=String(m15.last_closed_bar_at||d.generated_at||"");
  const score=Math.round(Math.max(bull,bear)/rows.length*100);
  const stamp=new Date().toLocaleString("id-ID",{timeZone:"Asia/Jakarta",dateStyle:"medium",timeStyle:"short"});
  const payload={symbol,side,entry,sl,tp1,tp2,score,reason,candle,source:d.source||"BiQuote"};
  const msg="🚨 <b>RITELAI — SINYAL "+side+"</b>\n\n<b>"+esc(symbol)+"</b> · M15\nEntry: <code>"+price(entry)+"</code>\nStop Loss: <code>"+price(sl)+"</code>\nTP1 (2R): <code>"+price(tp1)+"</code>\nTP2 (3R): <code>"+price(tp2)+"</code>\nKonfluensi TF: <b>"+score+"%</b> ("+rows.length+"/8 TF valid)\n\n<b>Alasan:</b> "+esc(reason)+"\nWaktu: "+esc(stamp)+" WIB\nSumber: "+esc(payload.source)+"\n\n<i>Konfluensi bukan probabilitas menang. Risiko tetap ada; verifikasi spread dan harga broker sebelum entry.</i>";
  let sent=0,skipped=0,failed=0;
  for(const recipient of activeRecipients){
   const signalKey=[recipient.user_id,symbol,side,candle].join(":");
   const {data:inserted,error:ie}=await db.from("telegram_signal_events").insert({user_id:recipient.user_id,symbol,side,signal_key:signalKey,payload}).select("id").maybeSingle();
   if(ie){if(String(ie.code)==="23505"){skipped++;continue;}failed++;console.error("event insert",recipient.user_id,ie);continue;}
   try{
    const mid=await send(Number(recipient.chat_id),msg);
    const {error:ue}=await db.from("telegram_signal_events").update({status:"sent",telegram_message_id:mid,sent_at:new Date().toISOString()}).eq("id",inserted.id);
    if(ue)throw ue;sent++;
   }catch(e){
    await db.from("telegram_signal_events").update({status:"failed",error:String(e).slice(0,500)}).eq("id",inserted.id);
    failed++;console.error("telegram send",recipient.user_id,e);
   }
  }
  return out({status:"ok",symbol,side,linked_accounts:links.length,eligible_recipients:activeRecipients.length,scanned:1,sent,skipped,failed,generated_at:new Date().toISOString()});
 }catch(e){console.error(e);return out({error:String(e)},500);}
});
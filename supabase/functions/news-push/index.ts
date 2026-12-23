import webpush from "npm:web-push@3.6.7";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info, x-cron-secret","Access-Control-Allow-Methods":"POST, OPTIONS","Content-Type":"application/json"};
const reply=(x:any,s=200)=>new Response(JSON.stringify(x),{status:s,headers:cors});
Deno.serve(async(req)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
 if(req.method!=="POST")return reply({error:"Method tidak didukung"},405);
 try{
  const url=Deno.env.get("SUPABASE_URL")!,anon=Deno.env.get("SUPABASE_ANON_KEY")!,service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const admin=createClient(url,service,{auth:{persistSession:false}});
  const body=await req.json().catch(()=>({}));
  if(body.action==="subscribe"||body.action==="unsubscribe"){
   const auth=req.headers.get("Authorization")||"";
   if(!auth.startsWith("Bearer "))return reply({error:"Login diperlukan"},401);
   const client=createClient(url,anon,{global:{headers:{Authorization:auth}},auth:{persistSession:false}});
   const {data,error}=await client.auth.getUser();if(error||!data.user)return reply({error:"Sesi tidak valid"},401);
   if(body.action==="unsubscribe"){
    if(body.endpoint)await admin.from("push_subscriptions").delete().eq("user_id",data.user.id).eq("endpoint",body.endpoint);
    return reply({status:"ok"});
   }
   const sub=body.subscription;
   if(!sub?.endpoint||!sub?.keys?.p256dh||!sub?.keys?.auth)return reply({error:"Subscription browser tidak valid"},400);
   const {error:saveError}=await admin.from("push_subscriptions").upsert({user_id:data.user.id,endpoint:sub.endpoint,subscription:sub,updated_at:new Date().toISOString()},{onConflict:"endpoint"});
   if(saveError)throw saveError;
   return reply({status:"ok"});
  }
  if(body.action==="test-owner-push"){
   const cronToken=req.headers.get("x-cron-secret")||"";
   const {data:valid,error:verifyError}=await admin.rpc("verify_news_push_cron_secret",{p_token:cronToken});
   if(verifyError||valid!==true)return reply({error:"Tidak diizinkan"},401);
   const {data:ownerProfiles,error:ownerError}=await admin.from("profiles").select("id").in("role",["owner","super_admin"]);
   if(ownerError)throw ownerError;
   const ownerIds=(ownerProfiles||[]).map((p:any)=>String(p.id));
   if(!ownerIds.length)return reply({error:"Akun Owner tidak ditemukan"},404);
   const {data:subs,error:subsError}=await admin.from("push_subscriptions").select("id,user_id,subscription").in("user_id",ownerIds);
   if(subsError)throw subsError;
   if(!subs?.length)return reply({error:"Belum ada perangkat Owner yang berlangganan push"},409);
   const publicKey="BFFqStWjPiRarL3JUvF8BnmM3GWBA5Go8_REDbNi11PTe5n6-0ciBtnJY10KQubNJ69Ve3TdI28ADv398LvSvo8";
   const {data:privateKey,error:privateKeyError}=await admin.rpc("get_news_push_vapid_private_key");
   if(privateKeyError||!privateKey)return reply({error:"VAPID private key belum tersedia di Supabase Vault"},503);
   webpush.setVapidDetails(Deno.env.get("VAPID_SUBJECT")||"mailto:support@ritelai-vision.pages.dev",publicKey,String(privateKey));
   let delivered=0,failed=0;
   const testId=Date.now();
   for(const sub of subs){
    try{
     await webpush.sendNotification(sub.subscription,JSON.stringify({title:"🔔 TEST NOTIFIKASI RITELAI",body:"Ini notifikasi uji layar Owner. Push news RitelAI berhasil mencapai layanan push perangkat.",url:"./?tab=news",tag:"ritelai-owner-screen-test-"+testId,priority:"high"}),{TTL:300,urgency:"high"});
     delivered++;
    }catch(err:any){
     failed++;
     if(err?.statusCode===404||err?.statusCode===410)await admin.from("push_subscriptions").delete().eq("id",sub.id);
    }
   }
   return reply({status:delivered?"sent":"failed",delivered,failed,owner_subscriptions:subs.length,test_id:testId});
  }
  if(body.action==="test"){
   const auth=req.headers.get("Authorization")||"";
   if(!auth.startsWith("Bearer "))return reply({error:"Login OWNER diperlukan"},401);
   const client=createClient(url,anon,{global:{headers:{Authorization:auth}},auth:{persistSession:false}});
   const {data:userData,error:userError}=await client.auth.getUser();
   if(userError||!userData.user)return reply({error:"Sesi login tidak valid"},401);
   const {data:profile,error:profileError}=await admin.from("profiles").select("role").eq("id",userData.user.id).maybeSingle();
   if(profileError)throw profileError;
   if(!profile||!["owner","super_admin"].includes(String(profile.role||"").toLowerCase()))return reply({error:"Tes push hanya untuk OWNER"},403);
   const testBucket=Math.floor(Date.now()/600000);
   const testKey="owner-push-test:"+userData.user.id+":"+testBucket;
   const {error:claimError}=await admin.from("push_event_deliveries").insert({event_key:testKey});
   if(claimError?.code==="23505")return reply({error:"Tes push dibatasi satu kali setiap 10 menit agar Chrome tidak menandai situs sebagai spam. Tunggu sebentar sebelum tes lagi."},429);
   if(claimError)throw claimError;
   const {data:subs,error:subError}=await admin.from("push_subscriptions").select("id,subscription").eq("user_id",userData.user.id);
   if(subError){await admin.from("push_event_deliveries").delete().eq("event_key",testKey);throw subError;}
   if(!subs?.length){await admin.from("push_event_deliveries").delete().eq("event_key",testKey);return reply({error:"Langganan push perangkat ini belum terdaftar. Aktifkan izin notifikasi terlebih dahulu."},409);}
   const publicKey="BFFqStWjPiRarL3JUvF8BnmM3GWBA5Go8_REDbNi11PTe5n6-0ciBtnJY10KQubNJ69Ve3TdI28ADv398LvSvo8";
   const {data:privateKey,error:privateKeyError}=await admin.rpc("get_news_push_vapid_private_key");
   if(privateKeyError||!privateKey)return reply({error:"VAPID private key belum tersedia di Supabase Vault"},503);
   const subject=Deno.env.get("VAPID_SUBJECT")||"mailto:support@ritelai-vision.pages.dev";
   webpush.setVapidDetails(subject,publicKey,String(privateKey));
   let delivered=0,failed=0;
   for(const sub of subs){
    try{await webpush.sendNotification(sub.subscription,JSON.stringify({title:"TEST MODE SIAGA RITELAI",body:"Tes push berhasil dikirim ke perangkat Owner.",url:"./?tab=news",tag:"ritelai-owner-push-test-"+testBucket,renotify:false}),{TTL:300,urgency:"high"});delivered++;}
    catch(err:any){failed++;if(err?.statusCode===404||err?.statusCode===410)await admin.from("push_subscriptions").delete().eq("id",sub.id);}
   }
   if(!delivered)await admin.from("push_event_deliveries").delete().eq("event_key",testKey);
   return reply({status:delivered?"sent":"failed",delivered,failed,cooldown_minutes:10});
  }
  const serviceRole=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")||"";
  const isServiceCall=!!serviceRole&&req.headers.get("Authorization")===`Bearer ${serviceRole}`;
  const cronToken=req.headers.get("x-cron-secret")||"";
  let isCronCall=false;
  if(cronToken){
   const {data:valid,error:verifyError}=await admin.rpc("verify_news_push_cron_secret",{p_token:cronToken});
   isCronCall=!verifyError&&valid===true;
  }
  if(!isServiceCall&&!isCronCall)return reply({error:"Tidak diizinkan"},401);
  const publicKey="BFFqStWjPiRarL3JUvF8BnmM3GWBA5Go8_REDbNi11PTe5n6-0ciBtnJY10KQubNJ69Ve3TdI28ADv398LvSvo8";
  const {data:privateKey,error:privateKeyError}=await admin.rpc("get_news_push_vapid_private_key");
  if(privateKeyError||!privateKey)return reply({error:"VAPID private key belum tersedia di Supabase Vault"},503);
  const subject=Deno.env.get("VAPID_SUBJECT")||"mailto:support@ritelai-vision.pages.dev";
  webpush.setVapidDetails(subject,publicKey,String(privateKey));
  const calendar=await fetch(url+"/functions/v1/quick-service",{method:"POST",headers:{"Content-Type":"application/json","apikey":anon,"x-cron-secret":cronToken},body:JSON.stringify({action:"market_calendar",pushOnly:true}),signal:AbortSignal.timeout(35000)});
  if(!calendar.ok)throw new Error("Gagal mengambil kalender pasar (HTTP "+calendar.status+")");
  const payload=await calendar.json();
  if(payload.calendarError)throw new Error("Feed kalender gagal: "+String(payload.calendarError).slice(0,180));
  const now=Date.now();
  // Cron runs every minute. Reminder windows and release notifications are deduplicated by event key.
  const stages=[{name:"tepat waktu",min:-0.99,max:0.01},{name:"1 menit",min:0.01,max:1},{name:"5 menit",min:1,max:5},{name:"15 menit",min:10,max:15},{name:"1 jam",min:55,max:60}];
  const allEvents=Array.isArray(payload.events)?payload.events:[];
  const events=allEvents.filter((e:any)=>{
   const t=Date.parse(e.time),impact=String(e.importance||"").toLowerCase();
   return Number.isFinite(t)&&t>now-60000&&impact==="high"&&String(e.name||"").trim().length>0;
  });
  let sent=0,skipped=0,failed=0;
  const {data:subs,error:subsError}=await admin.from("push_subscriptions").select("id,user_id,subscription");
  if(subsError)throw subsError;
  // Actual-release alerts are OWNER-only. Never fan out the release payload to customer subscriptions.
  const {data:ownerProfiles,error:ownerError}=await admin.from("profiles").select("id").in("role",["owner","super_admin"]);
  if(ownerError)throw ownerError;
  const ownerIds=new Set((ownerProfiles||[]).map((p:any)=>String(p.id)));
  const ownerSubs=(subs||[]).filter((s:any)=>ownerIds.has(String(s.user_id)));
  const releasedEvents=allEvents.filter((e:any)=>{
   const t=Date.parse(e.time),name=String(e.name||e.title||e.event||"").toLowerCase();
   const currency=String(e.currency||"").toUpperCase(),country=String(e.countryCode||e.country_code||"").toUpperCase();
   const impact=String(e.importance||e.impact||"").toLowerCase();
   const high=impact==="high"||impact==="3"||/\b(cpi|ppi|pce|non.?farm|payroll|retail sales|fomc|federal reserve|interest rate decision|gdp|jobless claims|unemployment rate|average hourly earnings|ism|pmi)\b/.test(name);
   const actual=e.actual??e.actualValue??e.actual_value??e.actual_value_formatted??e.actual_result??e.actualResult??e.result??null;
   return Number.isFinite(t)&&t<=now+120000&&t>=now-48*60*60*1000&&high&&(currency==="USD"||country==="US"||/^us\b/.test(name))&&actual!=null&&String(actual).trim()!=="";
  });
  let actualSent=0,actualSkipped=0,actualFailed=0;
  const numeric=(v:any)=>{if(v==null||String(v).trim()==="")return null;let s=String(v).trim().replace(/\s/g,"").replace(/%/g,"").replace(/[^0-9.,+-]/g,"");if(s.includes(",")&&s.includes(".")){s=s.lastIndexOf(",")>s.lastIndexOf(".")?s.replace(/\./g,"").replace(",","."):s.replace(/,/g,"");}else if(s.includes(",")){const decimals=s.split(",").pop()?.length||0;s=decimals>0&&decimals<=2?s.replace(",","."):s.replace(/,/g,"");}const n=Number(s);return Number.isFinite(n)?n:null;};
  const fmt=(v:any)=>v===null||v===undefined||String(v).trim()===""?"Belum tersedia":String(v);
  for(const e of releasedEvents){
   const eventId=String(e.id||e.name||e.title)+":"+String(e.time);
   const actual=fmt(e.actual??e.actualValue??e.actual_value??e.actual_value_formatted??e.actual_result??e.actualResult??e.result);
   const deliveryKey="actual:"+eventId+":"+actual;
   const {data:already,error:alreadyError}=await admin.from("push_event_deliveries").select("id").eq("event_key",deliveryKey).maybeSingle();
   if(alreadyError)throw alreadyError;
   if(already){actualSkipped++;continue;}
   if(!ownerSubs.length){actualSkipped++;continue;}
   const a=numeric(actual),f=numeric(e.forecast??e.consensus??e.estimate??e.forecastValue??e.forecast_value??e.consensus_value);
   const name=String(e.name||e.title||e.event||"Rilis USD").toLowerCase();
   const inverse=/unemployment rate|jobless claims|initial claims|continuing claims|unemployment claims/.test(name);
   const fed=/fomc|federal reserve|fed funds|interest rate decision/.test(name);
   let usdBias="NETRAL — forecast belum tersedia";
   if(fed)usdBias="PERLU BACA KEPUTUSAN, STATEMENT, DAN PROYEKSI FED";
   else if(a!==null&&f!==null){const higher=a>f,lower=a<f;const bullishUsd=inverse?lower:higher;usdBias=a===f?"NETRAL — sesuai forecast":bullishUsd?"POTENSI BULLISH USD":"POTENSI BEARISH USD";}
   const goldBias=usdBias.includes("BULLISH USD")?"POTENSI BEARISH GOLD":usdBias.includes("BEARISH USD")?"POTENSI BULLISH GOLD":"BELUM ADA ARAH GOLD YANG TERKONFIRMASI";
   const surprise=a===null||f===null?"Belum dapat dihitung":(a-f>0?"+":"")+(a-f).toFixed(4)+(a>f?" (di atas forecast)":a<f?" (di bawah forecast)":" (sesuai forecast)");
   const title="🚨 RITELAI ACTUAL · "+String(e.name||e.title||"USD NEWS");
   const bodyText=["Actual: "+actual,"Forecast: "+fmt(e.forecast??e.consensus??e.estimate??e.forecastValue??e.forecast_value??e.consensus_value),"Previous: "+fmt(e.previous??e.prior??e.previousValue??e.previous_value),"Revisi previous: "+fmt(e.revisedPrevious??e.revised_previous??e.revisedFrom??e.revised_from),"Surprise: "+surprise,"Bias awal: "+usdBias,"Gold: "+goldBias,"Sumber: "+String(e.eventSource||e.source||payload.calendarSource||"Calendar feed"),"Konfirmasi DXY, yield, spread, dan price action sebelum entry."].join(" · ");
   let delivered=false;
   for(const sub of ownerSubs){
    try{await webpush.sendNotification(sub.subscription,JSON.stringify({title,body:bodyText,url:"./?tab=news",tag:"ritelai-actual-"+eventId,renotify:false,priority:"high"}),{TTL:300,urgency:"high"});delivered=true;}
    catch(err:any){actualFailed++;if(err?.statusCode===404||err?.statusCode===410)await admin.from("push_subscriptions").delete().eq("id",sub.id);}
   }
   if(delivered){const {error:markError}=await admin.from("push_event_deliveries").insert({event_key:deliveryKey});if(markError&&markError.code!=="23505")throw markError;actualSent++;}
  }
  for(const e of events){
   const minutes=(Date.parse(e.time)-now)/60000;
   const stage=stages.find(s=>minutes<=s.max&&minutes>=s.min);
   if(!stage)continue;
   const eventKey=String(e.id||e.name)+":"+String(e.time);
   const key=eventKey+":"+stage.name;
   const {data:existing,error:existingError}=await admin.from("push_event_deliveries").select("id").eq("event_key",key).maybeSingle();
   if(existingError)throw existingError;
   if(existing){skipped++;continue}
   const fmt=(v:any)=>v===null||v===undefined||String(v).trim()===""?"Belum tersedia":String(v);
   const title="🔔 RITELAI · "+String(e.name)+" · "+stage.name+" lagi";
   const bodyText=[String(e.currency||e.countryCode||"Market"),"Rilis "+new Date(e.time).toLocaleString("id-ID",{timeZone:"Asia/Jakarta"})+" WIB","Forecast: "+fmt(e.forecast),"Previous: "+fmt(e.previous),"Actual: "+fmt(e.actual)].join(" · ");
   let delivered=false;
   // All scheduled reminders are Owner-only. Never broadcast market alerts to customer subscriptions.
   for(const sub of ownerSubs){
    try{
     await webpush.sendNotification(sub.subscription,JSON.stringify({title,body:bodyText,url:"./?tab=news",tag:"ritelai-reminder-"+key,renotify:false,priority:"high"}),{TTL:300,urgency:"high"});
     delivered=true;
    }catch(err:any){
     failed++;
     if(err?.statusCode===404||err?.statusCode===410)await admin.from("push_subscriptions").delete().eq("id",sub.id);
    }
   }
   if(delivered){
    const {error:insertError}=await admin.from("push_event_deliveries").insert({event_key:key});
    if(insertError&&insertError.code!=="23505")throw insertError;
    sent++;
   }
  }
  return reply({status:"ok",events:events.length,released_events:releasedEvents.length,actual_sent:actualSent,actual_skipped:actualSkipped,actual_failed:actualFailed,sent,skipped,failed,subscriptions:(subs||[]).length,owner_subscriptions:ownerSubs.length,calendarSource:payload.calendarSource||"unknown",stages:stages.map(s=>s.name)});
 }catch(e){return reply({error:e instanceof Error?e.message:String(e)},500)}
});
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.8";

const URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const BOT = Deno.env.get("TELEGRAM_BOT_TOKEN")!;
const db = createClient(URL, SERVICE, { auth: { persistSession: false } });
const out = (x: any, s = 200) => new Response(JSON.stringify(x), { status: s, headers: { "Content-Type": "application/json" } });
const SIGNAL_CAPS: Record<string, number> = { free: 5, starter: 30, pro: 100, elite: 150 };
const esc = (v: any) => String(v ?? "").replace(/[&<>]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]!));
const price = (v: any) => Number(v).toLocaleString("en-US", { maximumFractionDigits: 6 });

async function send(chat: number, msg: string) {
  const r = await fetch("https://api.telegram.org/bot" + BOT + "/sendMessage", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ chat_id: chat, text: msg, parse_mode: "HTML", disable_web_page_preview: true }),
    signal: AbortSignal.timeout(12000)
  });
  const j = await r.json();
  if (!r.ok || !j.ok) throw Error(j.description || "Telegram send failed");
  return j.result?.message_id;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return out({ error: "POST required" }, 405);
  try {
    const token = req.headers.get("x-cron-secret") || "";
    if (!token) return out({ error: "Unauthorized" }, 401);
    const { data: ok, error: ve } = await db.rpc("verify_news_push_cron_secret", { p_token: token });
    if (ve || ok !== true) return out({ error: "Unauthorized" }, 401);
    if (!BOT) return out({ error: "Telegram bot token missing" }, 503);

    const [{ data: links, error: le }, { data: owners, error: oe }] = await Promise.all([
      db.from("telegram_accounts").select("user_id,chat_id"),
      db.from("profiles").select("id").eq("role", "owner").limit(1)
    ]);
    if (le) throw le;
    if (oe) throw oe;
    const scannerUserId = owners?.[0]?.id;
    if (!scannerUserId) return out({ error: "Owner scanner account not found" }, 503);
    if (!links?.length) return out({ status: "ok", linked_accounts: 0, scanned: 0, sent: 0, skipped: 0, failed: 0 });

    // Owner Zero Floating alerts are private to the Owner-linked Telegram chat only.
    const ownerLinks = links.filter((link: any) => link.user_id === scannerUserId);
    const recipients = await Promise.all(ownerLinks.map(async (link: any) => {
      const [{ data: profile, error: pe }, { data: sub, error: se }] = await Promise.all([
        db.from("profiles").select("role").eq("id", link.user_id).maybeSingle(),
        db.from("subscriptions").select("status,ends_at,plans(code)").eq("user_id", link.user_id)
          .eq("status", "active").gt("ends_at", new Date().toISOString())
          .order("ends_at", { ascending: false }).limit(1).maybeSingle()
      ]);
      if (pe) throw pe;
      if (se) throw se;
      const role = String(profile?.role || "").toLowerCase();
      const privileged = ["owner", "admin", "super_admin"].includes(role);
      const plan = String((sub as any)?.plans?.code || "free").toLowerCase();
      const cap = privileged ? Number.POSITIVE_INFINITY : (SIGNAL_CAPS[plan] ?? 0);
      if (cap <= 0) return { ...link, cap, used: 0, eligible: false };
      let used = 0;
      if (Number.isFinite(cap)) {
        const { count, error: ce } = await db.from("telegram_signal_events")
          .select("id", { count: "exact", head: true }).eq("user_id", link.user_id)
          .eq("status", "sent").gte("sent_at", new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString());
        if (ce) throw ce;
        used = count || 0;
      }
      return { ...link, cap, used, eligible: used < cap };
    }));
    const activeRecipients = recipients.filter((x: any) => x.eligible);
    if (!activeRecipients.length) return out({
      status: "ok", linked_accounts: links.length, scanned: 0, sent: 0, skipped: links.length, failed: 0,
      reason: "All recipients reached their 30-day quota or are ineligible"
    });

    // Telegram now consumes the exact FRESH candidates produced by Zero Floating.
    // No separate M15-only market scan is performed here.
    const now = new Date();
    const body = await req.json().catch(() => ({}));
    let signals:any[] = [];
    // Scanner may pass the exact just-validated FRESH rows to avoid a race
    // where the next one-minute scan invalidates/replaces them before Telegram queries the table.
    if (Array.isArray(body?.signals)) {
      signals = body.signals.filter((x:any) =>
        String(x.user_id) === scannerUserId &&
        String(x.status) === "FRESH" &&
        ["XAUUSD","BTCUSD"].includes(String(x.symbol||"").toUpperCase()) &&
        ["BUY","SELL"].includes(String(x.side||"").toUpperCase()) &&
        Number.isFinite(Date.parse(String(x.expires_at||""))) &&
        Date.parse(String(x.expires_at)) > now.getTime()
      ).slice(0,20);
    } else {
      const { data, error: se } = await db.from("owner_virtual_signals")
        .select("id,user_id,symbol,timeframe,side,entry_low,entry_high,entry_price,stop_loss,take_profit_1,take_profit_2,confluence_score,reason,status,created_at,expires_at,validated_at")
        .eq("user_id", scannerUserId).eq("status", "FRESH")
        .gt("expires_at", now.toISOString())
        .gte("validated_at", new Date(now.getTime() - 10 * 60 * 1000).toISOString())
        .order("created_at", { ascending: false }).limit(200);
      if (se) throw se;
      signals = data || [];
    }

    // Private Owner-only Zero Floating feed: keep every valid fresh setup
    // across XAUUSD/BTCUSD and all timeframes. Never fan this feed out to customers.
    const selectedSignals = [...new Map(signals
      .filter((signal:any) => ["XAUUSD","BTCUSD"].includes(String(signal.symbol||"").toUpperCase()))
      .map((signal:any) => [String(signal.id), signal])).values()]
      .sort((a:any,b:any) => new Date(b.created_at).getTime()-new Date(a.created_at).getTime())
      .slice(0, 100);

    let sent = 0, skipped = 0, failed = 0;
    const failures: any[] = [];
    const groups = new Map<string, any[]>();
    for (const signal of selectedSignals) {
      const key = String(signal.symbol).toUpperCase()+"|"+String(signal.side).toUpperCase();
      if(!groups.has(key))groups.set(key,[]);
      groups.get(key)!.push(signal);
    }
    for (const [groupKey, items] of groups) {
      const [symbol,side]=groupKey.split("|");
      if(!["BUY","SELL"].includes(side))continue;
      const valid=items.filter((x:any)=>Number.isFinite(Date.parse(String(x.expires_at||"")))&&Date.parse(x.expires_at)>now.getTime());
      if(!valid.length)continue;
      valid.sort((a:any,b:any)=>Number(b.confluence_score||0)-Number(a.confluence_score||0));
      const best=valid[0];
      const tfList=[...new Set(valid.map((x:any)=>String(x.timeframe||"—")))];
      const groupKeyTime=Math.floor(now.getTime()/(30*60*1000));
      const signalKey="zero-floating-group:"+symbol+":"+side+":"+groupKeyTime;
      for(const recipient of activeRecipients){
        const {data:recent,error:re}=await db.from("telegram_signal_events").select("id,payload,status")
          .eq("user_id",recipient.user_id).eq("symbol",symbol).eq("side",side)
          .eq("status","sent").gte("sent_at",new Date(now.getTime()-4*60*60*1000).toISOString()).limit(40);
        if(re)throw re;
        const currentIds=valid.map((x:any)=>String(x.id));
        const sameGroupAlreadySent=(recent||[]).some((x:any)=>{
          if(String(x.payload?.source||"")!=="owner_zero_floating_group")return false;
          const priorIds=Array.isArray(x.payload?.signal_ids)?x.payload.signal_ids.map(String):[];
          return currentIds.length>0&&currentIds.every((id:string)=>priorIds.includes(id));
        });
        const recentGroupCooldown=(recent||[]).some((x:any)=>String(x.payload?.source||"")==="owner_zero_floating_group"&&Date.parse(x.payload?.sent_at||"")>now.getTime()-30*60*1000);
        if(sameGroupAlreadySent||recentGroupCooldown){skipped++;continue;}
        const expiry=valid.reduce((min:number,x:any)=>Math.min(min,Date.parse(x.expires_at)),Number.POSITIVE_INFINITY);
        const remaining=Math.max(0,Math.ceil((expiry-now.getTime())/1000));
        const detail=valid.map((x:any)=>[
          "• <b>"+esc(x.timeframe)+"</b> · skor "+Number(x.confluence_score||0)+"%",
          "  Entry "+esc(price(x.entry_low))+"–"+esc(price(x.entry_high))+" | SL "+esc(price(x.stop_loss)),
          "  TP1 "+esc(price(x.take_profit_1))+" | TP2 "+esc(price(x.take_profit_2)),
          "  "+esc(String(x.reason||"Konfluensi zona/struktur").slice(0,260))
        ].join("\n")).join("\n\n");
        const msg=[
          "━━━━━━━━━━━━━━━━━━━━","🤖 <b>RITELAI CHART VISION</b>",
          "📡 <b>ZERO FLOATING · "+(side==="BUY"?"🟢 BUY / LONG":"🔴 SELL / SHORT")+"</b>",
          "💹 <b>"+esc(symbol)+"</b> · "+tfList.length+" timeframe searah",
          "TF pendukung: <b>"+esc(tfList.join(", "))+"</b>",
          "Setup terbaik: <b>"+esc(best.timeframe)+" · "+Number(best.confluence_score||0)+"%</b>",
          "━━━━━━━━━━━━━━━━━━━━","",detail,"",
          "⏳ Berlaku paling cepat "+Math.floor(remaining/60)+"m "+(remaining%60)+"s",
          "🕒 "+now.toLocaleString("id-ID",{timeZone:"Asia/Jakarta",dateStyle:"medium",timeStyle:"short"})+" WIB",
          "⚠️ <i>Skor adalah konfluensi teknikal, bukan probabilitas profit. Setup virtual, bukan transaksi broker.</i>",
          "━━━━━━━━━━━━━━━━━━━━"
        ].join("\n");
        const payload={source:"owner_zero_floating_group",symbol,side,timeframes:tfList,signal_ids:valid.map((x:any)=>x.id),signals:valid.map((x:any)=>({timeframe:x.timeframe,entry_low:x.entry_low,entry_high:x.entry_high,entry_price:x.entry_price,stop_loss:x.stop_loss,tp1:x.take_profit_1,tp2:x.take_profit_2,score:x.confluence_score,expires_at:x.expires_at}))};
        const {data:inserted,error:ie}=await db.from("telegram_signal_events")
          .insert({user_id:recipient.user_id,symbol,side,signal_key:signalKey,payload})
          .select("id").maybeSingle();
        if(ie){if(String(ie.code)==="23505"){skipped++;continue;}failed++;failures.push({user_id:recipient.user_id,error:String(ie).slice(0,220)});continue;}
        try{
          const mid=await send(Number(recipient.chat_id),msg);
          const {error:ue}=await db.from("telegram_signal_events").update({status:"sent",telegram_message_id:mid,sent_at:new Date().toISOString()}).eq("id",inserted.id);
          if(ue)throw ue;sent++;
        }catch(e){
          const err=String(e).slice(0,400);
          await db.from("telegram_signal_events").update({status:"failed",error:err}).eq("id",inserted.id);
          failed++;failures.push({user_id:recipient.user_id,error:err});
        }
      }
    }

    return out({
      status: failures.length ? "partial" : "ok", source: "owner_virtual_signals",
      linked_accounts: links.length, eligible_recipients: activeRecipients.length,
      fresh_signals: selectedSignals.length, scanned_fresh_signals: signals?.length || 0, sent, skipped, failed, failures,
      note: "Only highest-confluence unexpired FRESH signal per XAUUSD/BTCUSD per run is sent to Owner-linked Telegram chat; duplicate signal-recipient pairs are skipped.",
      generated_at: new Date().toISOString()
    });
  } catch (e) {
    console.error(e);
    return out({ error: String(e) }, 500);
  }
});
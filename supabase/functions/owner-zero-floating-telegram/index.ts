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
    for (const signal of selectedSignals) {
      const side = String(signal.side || "").toUpperCase();
      if (!["BUY", "SELL"].includes(side)) continue;
      const expires = new Date(signal.expires_at);
      if (!Number.isFinite(expires.getTime()) || expires <= now) continue;
      const remaining = Math.max(0, Math.ceil((expires.getTime() - now.getTime()) / 1000));
      const minutes = Math.floor(remaining / 60);
      const seconds = remaining % 60;
      const sideLabel = side === "BUY" ? "🟢 BUY / LONG" : "🔴 SELL / SHORT";
      const entryLow = Number(signal.entry_low);
      const entryHigh = Number(signal.entry_high);
      const entry = Number(signal.entry_price);
      const entryText = Number.isFinite(entryLow) && Number.isFinite(entryHigh)
        ? price(Math.min(entryLow, entryHigh)) + " – " + price(Math.max(entryLow, entryHigh))
        : price(entry);
      const score = Number(signal.confluence_score);
      const msg = [
        "━━━━━━━━━━━━━━━━━━━━",
        "🤖 <b>RITELAI CHART VISION</b>",
        "📡 <b>ZERO FLOATING · " + sideLabel + "</b>",
        "━━━━━━━━━━━━━━━━━━━━",
        "",
        "💹 <b>" + esc(signal.symbol) + "</b>  |  <b>" + esc(signal.timeframe) + "</b>",
        "",
        "🎯 <b>ZONA ENTRY</b>",
        "┣ Entry : <code>" + esc(entryText) + "</code>",
        "┣ Live reference : <code>" + esc(price(entry)) + "</code>",
        "┣ Stop Loss : <code>" + esc(price(signal.stop_loss)) + "</code>",
        "┣ Take Profit 1 : <code>" + esc(price(signal.take_profit_1)) + "</code>",
        "┗ Take Profit 2 : <code>" + esc(price(signal.take_profit_2)) + "</code>",
        "",
        "📊 <b>KONFLUENSI</b>",
        "┗ Skor keselarasan : <b>" + (Number.isFinite(score) ? score : 0) + "%</b>",
        "",
        "🧠 <b>ALASAN SETUP</b>",
        esc(signal.reason || "Setup tervalidasi oleh Zero Floating."),
        "",
        "⏳ <b>Masa berlaku tersisa:</b> " + minutes + "m " + seconds + "s",
        "🕒 <b>Dibuat:</b> " + esc(new Date(signal.created_at).toLocaleString("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "medium", timeStyle: "short" })) + " WIB",
        "",
        "⚠️ <i>Skor konfluensi bukan probabilitas profit. Sinyal bukan jaminan hasil; cek harga, spread, dan risiko broker sebelum entry.</i>",
        "━━━━━━━━━━━━━━━━━━━━",
        "RitelAI · Zero Floating"
      ].join("\n");

      for (const recipient of activeRecipients) {
        // Anti-spam across scanner-generated row IDs: suppress a repeated setup
        // when the same owner already received a materially overlapping zone
        // for the same symbol, timeframe and direction within the last 4 hours.
        const { data: recentSent, error: de } = await db.from("telegram_signal_events")
          .select("id,payload")
          .eq("user_id", recipient.user_id)
          .eq("symbol", signal.symbol)
          .eq("side", side)
          .eq("status", "sent")
          .gte("sent_at", new Date(now.getTime() - 4 * 60 * 60 * 1000).toISOString())
          .order("sent_at", { ascending: false })
          .limit(40);
        if (de) throw de;
        const lo = Math.min(entryLow, entryHigh), hi = Math.max(entryLow, entryHigh);
        const width = Math.max(hi - lo, 1e-9);
        const repeated = (recentSent || []).some((event:any) => {
          const prior = event.payload || {};
          if (String(prior.timeframe || "") !== String(signal.timeframe || "")) return false;
          const plo = Number(prior.entry_low), phi = Number(prior.entry_high);
          if (!Number.isFinite(plo) || !Number.isFinite(phi)) return false;
          const overlap = Math.max(0, Math.min(hi, Math.max(plo,phi)) - Math.max(lo, Math.min(plo,phi)));
          const priorWidth = Math.max(Math.max(plo,phi) - Math.min(plo,phi), 1e-9);
          return overlap / Math.min(width, priorWidth) >= 0.65;
        });
        if (repeated) { skipped++; continue; }

        const signalKey = "zero-floating:" + signal.id + ":" + recipient.user_id;
        const payload = {
          source: "owner_virtual_signals", signal_id: signal.id, symbol: signal.symbol,
          timeframe: signal.timeframe, side, entry_low: signal.entry_low, entry_high: signal.entry_high,
          entry_price: signal.entry_price, stop_loss: signal.stop_loss,
          take_profit_1: signal.take_profit_1, take_profit_2: signal.take_profit_2,
          confluence_score: signal.confluence_score, reason: signal.reason, expires_at: signal.expires_at
        };
        const { data: inserted, error: ie } = await db.from("telegram_signal_events")
          .insert({ user_id: recipient.user_id, symbol: signal.symbol, side, signal_key: signalKey, payload })
          .select("id").maybeSingle();
        if (ie) {
          if (String(ie.code) === "23505") { skipped++; continue; }
          failed++; failures.push({ user_id: recipient.user_id, signal_id: signal.id, error: String(ie).slice(0, 250) });
          continue;
        }
        try {
          const mid = await send(Number(recipient.chat_id), msg);
          const { error: ue } = await db.from("telegram_signal_events")
            .update({ status: "sent", telegram_message_id: mid, sent_at: new Date().toISOString() })
            .eq("id", inserted.id);
          if (ue) throw ue;
          sent++;
        } catch (e) {
          const err = String(e).slice(0, 500);
          await db.from("telegram_signal_events").update({ status: "failed", error: err }).eq("id", inserted.id);
          failed++; failures.push({ user_id: recipient.user_id, signal_id: signal.id, error: err });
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
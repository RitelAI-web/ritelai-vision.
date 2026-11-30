import { createClient } from "npm:@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const BOT_TOKEN = Deno.env.get("TELEGRAM_BOT_TOKEN")!;
const WEBHOOK_SECRET = Deno.env.get("TELEGRAM_WEBHOOK_SECRET") || "";
const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json; charset=utf-8",
};

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: cors });
}
function hex(bytes: Uint8Array) {
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}
async function sha256(value: string) {
  return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))));
}
function randomCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return [...bytes].map((b) => alphabet[b % alphabet.length]).join("");
}
async function telegram(method: string, body: Record<string, unknown>) {
  if (!BOT_TOKEN) throw new Error("TELEGRAM_BOT_TOKEN belum tersedia");
  const response = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(12000),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || result.ok === false) throw new Error(String(result.description || `Telegram HTTP ${response.status}`));
  return result;
}
function mainMenu(isOwner = false) {
  const rows: any[] = [
    [{ text: "📦 Paket Saya", callback_data: "menu:paket" }, { text: "📊 Market Live", callback_data: "menu:market" }],
    [{ text: "🧠 Analisis SMC", callback_data: "menu:analisis" }, { text: "📰 News", callback_data: "menu:news" }],
  ];
  if (isOwner) rows.push([{ text: "👑 Dashboard Owner", callback_data: "menu:owner" }, { text: "🕒 Aktivitas Pelanggan", callback_data: "menu:aktivitas" }]);
  rows.push([{ text: "❓ Bantuan", callback_data: "menu:help" }]);
  return { inline_keyboard: rows };
}
async function send(chatId: number, text: string) {
  let isOwner = false;
  try {
    const { data: link } = await admin.from("telegram_accounts").select("user_id").eq("chat_id", chatId).maybeSingle();
    if (link?.user_id) {
      const { data: profile } = await admin.from("profiles").select("role").eq("id", link.user_id).maybeSingle();
      isOwner = String(profile?.role || "").toLowerCase() === "owner";
    }
  } catch (e) { console.warn("owner menu role lookup:", e); }
  return telegram("sendMessage", {
    chat_id: chatId,
    text,
    parse_mode: "HTML",
    disable_web_page_preview: true,
    reply_markup: mainMenu(isOwner),
  });
}
async function getEntitlement(userId: string) {
  const [{ data: profile }, { data: sub }] = await Promise.all([
    admin.from("profiles").select("role,display_name,username").eq("id", userId).maybeSingle(),
    admin.from("subscriptions").select("status,ends_at,plans(code,name,analysis_quota,features)")
      .eq("user_id", userId).eq("status", "active").gt("ends_at", new Date().toISOString())
      .order("ends_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  const role = String(profile?.role || "").toLowerCase();
  if (["owner", "admin", "super_admin"].includes(role)) {
    return { name: "Owner/Admin", code: role, quota: "Sesuai akses pengelola", features: ["Akses pengelolaan sesuai role"] };
  }
  const plan = (sub as any)?.plans;
  if (plan) return { name: String(plan.name), code: String(plan.code), quota: Number(plan.analysis_quota || 0), features: Array.isArray(plan.features) ? plan.features : [] };
  const { data: free } = await admin.from("plans").select("code,name,analysis_quota,features").eq("code", "free").maybeSingle();
  return { name: String(free?.name || "Gratis"), code: "free", quota: Number(free?.analysis_quota || 10), features: Array.isArray(free?.features) ? free.features : [] };
}

const SYMBOLS=["XAUUSD","BTCUSD","EURUSD","GBPUSD","USDJPY","US30"];
const SUPABASE_ANON=Deno.env.get("SUPABASE_ANON_KEY")||"";
async function internalPost(fn:string,body:Record<string,unknown>){
 const res=await fetch(SUPABASE_URL+"/functions/v1/"+fn,{method:"POST",headers:{"Content-Type":"application/json","apikey":SERVICE_KEY,"Authorization":"Bearer "+SERVICE_KEY},body:JSON.stringify(body),signal:AbortSignal.timeout(25000)});
 const data=await res.json().catch(()=>({}));if(!res.ok)throw new Error(String(data.error||fn+" HTTP "+res.status));return data;
}
function fmtPrice(v:any){const n=Number(v);return Number.isFinite(n)?n.toLocaleString("en-US",{maximumFractionDigits:5}):"Tidak tersedia";}
function escapeHtml(v:any){return String(v??"").replace(/[&<>]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;"}[c]!));}

async function createLinkCode(req: Request) {
  const auth = req.headers.get("Authorization") || "";
  const jwt = auth.replace(/^Bearer\s+/i, "");
  if (!jwt) return json({ error: "Login website diperlukan." }, 401);
  const { data: userData, error: userError } = await admin.auth.getUser(jwt);
  if (userError || !userData.user) return json({ error: "Sesi login tidak valid." }, 401);
  const userId = userData.user.id;
  const code = randomCode();
  const codeHash = await sha256(code);
  const { error } = await admin.from("telegram_link_codes").insert({
    user_id: userId, code_hash: codeHash,
    expires_at: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
  });
  if (error) return json({ error: "Gagal membuat kode penghubung." }, 500);
  return json({ code, expires_in_minutes: 10, instruction: "Kirim /link KODE ke @RitelAI_BOT. Kode hanya berlaku sekali." });
}
async function handleUpdate(update: any) {
  const callback = update?.callback_query;
  const msg = callback?.message || update?.message;
  const actor = callback?.from || update?.message?.from;
  if (!msg?.chat?.id || !actor?.id) return;
  const chatId = Number(msg.chat.id);
  const telegramUserId = Number(actor.id);
  const text = callback ? String(callback.data || "").replace(/^menu:/, "/") : String(msg.text || "").trim();
  const username = actor.username ? String(actor.username) : null;
  if (callback?.id) {
    try { await telegram("answerCallbackQuery", { callback_query_id: callback.id }); } catch (e) { console.warn("answerCallbackQuery:", e); }
  }

  if (/^\/start(?:@\w+)?/i.test(text)) {
    await send(chatId, "👋 <b>Selamat datang di RitelAI Chart Vision!</b>\n\nHubungkan akun website dengan kode sekali pakai:\n1. Login ke website RitelAI\n2. Buat kode Telegram dari menu akun\n3. Kirim <code>/link KODE</code> di sini\n\nGunakan tombol menu untuk melihat paket dan bantuan.");
    return;
  }
  const linkMatch = text.match(/^\/link(?:@\w+)?\s+([A-Z0-9]{8})$/i);
  if (linkMatch) {
    const hash = await sha256(linkMatch[1].toUpperCase());
    const { data: row, error } = await admin.from("telegram_link_codes").select("id,user_id,expires_at,used_at")
      .eq("code_hash", hash).is("used_at", null).gt("expires_at", new Date().toISOString()).maybeSingle();
    if (error || !row) { await send(chatId, "❌ Kode tidak valid atau sudah kedaluwarsa. Buat kode baru dari website."); return; }
    const { error: linkError } = await admin.from("telegram_accounts").upsert({
      user_id: row.user_id, telegram_user_id: telegramUserId, chat_id: chatId,
      telegram_username: username, last_seen_at: new Date().toISOString(),
    }, { onConflict: "user_id" });
    if (linkError) { await send(chatId, "❌ Akun Telegram ini mungkin sudah terhubung ke akun RitelAI lain. Hubungi admin."); return; }
    await admin.from("telegram_link_codes").update({ used_at: new Date().toISOString() }).eq("id", row.id);
    await send(chatId, "✅ <b>Akun berhasil terhubung!</b>\nSekarang bot akan mengikuti paket dan hak akses akun RitelAI Anda.");
    return;
  }

  const { data: linked } = await admin.from("telegram_accounts").select("user_id").eq("telegram_user_id", telegramUserId).maybeSingle();
  if (!linked) {
    await send(chatId, "Akun belum terhubung. Login ke website, buat kode penghubung, lalu kirim <code>/link KODE</code>.");
    return;
  }
  await admin.from("telegram_accounts").update({ last_seen_at: new Date().toISOString(), chat_id: chatId, telegram_username: username }).eq("user_id", linked.user_id);
  const { data: linkedProfile } = await admin.from("profiles").select("role").eq("id", linked.user_id).maybeSingle();
  const ownerOnly = String(linkedProfile?.role || "").toLowerCase() === "owner";
  if (/^\/owner|^👑 Dashboard Owner$/i.test(text)) {
    if (!ownerOnly) { await send(chatId, "⛔ Menu ini khusus Owner RitelAI."); return; }
    const now = new Date().toISOString();
    const [customers, analyses, analyzed, activeSubs, pendingPayments] = await Promise.all([
      admin.from("profiles").select("id", { count: "exact", head: true }).not("role", "in", '("owner","admin","super_admin")'),
      admin.from("analysis_history").select("id", { count: "exact", head: true }),
      admin.from("analysis_history").select("user_id"),
      admin.from("subscriptions").select("id", { count: "exact", head: true }).eq("status", "active").gt("ends_at", now),
      admin.from("payment_proofs").select("id", { count: "exact", head: true }).eq("status", "pending"),
    ]);
    const uniqueAnalyzed = new Set((analyzed.data || []).map((x: any) => x.user_id)).size;
    const lines = [
      "👑 <b>RITELAI OWNER CONTROL CENTER</b>",
      "",
      "👥 Total pelanggan: <b>" + (customers.count ?? "—") + "</b>",
      "🧠 Pernah analisis: <b>" + uniqueAnalyzed + "</b>",
      "📊 Total analisis tersimpan: <b>" + (analyses.count ?? "—") + "</b>",
      "💳 Langganan aktif: <b>" + (activeSubs.count ?? "—") + "</b>",
      "🧾 Bukti pembayaran menunggu: <b>" + (pendingPayments.count ?? "—") + "</b>",
      "",
      "<i>Ringkasan berdasarkan data Supabase saat dibuka.</i>",
    ];
    const errors = [customers.error, analyses.error, analyzed.error, activeSubs.error, pendingPayments.error].filter(Boolean);
    if (errors.length) lines.push("", "⚠️ Sebagian metrik gagal dimuat. Periksa izin tabel dan log backend.");
    await send(chatId, lines.join("\n")); return;
  }
  if (/^\/aktivitas|^🕒 Aktivitas Pelanggan$/i.test(text)) {
    if (!ownerOnly) { await send(chatId, "⛔ Menu ini khusus Owner RitelAI."); return; }
    const { data: rows, error } = await admin.from("analysis_history")
      .select("user_id,asset,timeframe,created_at").order("created_at", { ascending: false }).limit(8);
    if (error) { await send(chatId, "⚠️ Gagal memuat aktivitas pelanggan."); return; }
    const ids = [...new Set((rows || []).map((r: any) => r.user_id))];
    const { data: people } = ids.length ? await admin.from("profiles").select("id,display_name,username").in("id", ids) : { data: [] as any[] };
    const names = new Map((people || []).map((p: any) => [p.id, p.display_name || p.username || "Pelanggan"]));
    const items = (rows || []).map((r: any) => {
      const when = new Date(r.created_at).toLocaleString("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "short", timeStyle: "short" });
      return "• <b>" + escapeHtml(names.get(r.user_id) || "Pelanggan") + "</b> — " + escapeHtml(r.asset) + " / " + escapeHtml(r.timeframe) + "\n  <i>" + escapeHtml(when) + " WIB</i>";
    });
    await send(chatId, "🕒 <b>AKTIVITAS ANALISIS TERBARU</b>\n\n" + (items.length ? items.join("\n") : "Belum ada aktivitas analisis.") + "\n\n<i>Maksimal 8 aktivitas terakhir.</i>"); return;
  }

  if (/^\/paket|^📦 Paket Saya$/i.test(text)) {
    const ent = await getEntitlement(linked.user_id);
    const featureText = ent.features.length ? ent.features.map((f: string) => "• " + f).join("\n") : "• Fitur mengikuti paket aktif Anda";
    await send(chatId, `📦 <b>Paket ${ent.name}</b>\nKode: <code>${ent.code}</code>\nKuota analisis paket: <b>${ent.quota}</b>\n\n<b>Hak paket:</b>\n${featureText}`);
    return;
  }
  if (/^\/help|^❓ Bantuan$/i.test(text)) {
    await send(chatId, "Perintah tersedia:\n/start — Mulai bot\n/link KODE — Hubungkan akun website\n/paket — Lihat paket dan kuota\n/help — Bantuan\n\nFitur analisis, market, dan news akan tersedia di Telegram sesuai paket setelah modulnya diaktifkan.");
    return;
  }
  if (/^\/market|^📊 Market$/i.test(text)) {
    const lines=await Promise.all(SYMBOLS.map(async s=>{try{const d=await internalPost("quick-service",{action:"market_quotes",symbol:s});const q=d.quote||{};return "• <b>"+s+"</b>: "+(q.mid?fmtPrice(q.mid):"Tidak tersedia")+" ("+escapeHtml(q.status||d.statusLabel||"N/A")+")";}catch{return "• <b>"+s+"</b>: Feed tidak tersedia";}}));
    await send(chatId,"📊 <b>Market Live RitelAI</b>\n"+lines.join("\n")+"\n\n<i>Harga referensi feed, dapat berbeda dari broker.</i>");return;
  }
  if (/^\/analisis|^🧠 Analisis$/i.test(text)) {
    const ent=await getEntitlement(linked.user_id);
    if(!["pro","elite","owner","admin","super_admin"].includes(ent.code)){await send(chatId,"🔒 Analisis SMC multi-timeframe tersedia untuk paket Pro/Elite dan pengelola.");return;}
    const symbol=(text.match(/\b(XAUUSD|BTCUSD|EURUSD|GBPUSD|USDJPY|US30|ETHUSD|SOLUSD)\b/i)?.[1]||"XAUUSD").toUpperCase();
    try{
      const d=await internalPost("market-engine",{action:"smc_multi_timeframe",symbol,timeframe:"M15",internal_user_id:linked.user_id});
      const rows=Array.isArray(d.timeframes)?d.timeframes:[];
      const good=rows.filter((x:any)=>x.status==="ok");
      const out=good.map((x:any)=>{const z=[];z.push("<b>"+x.timeframe+"</b> · "+escapeHtml(x.trend||"N/A")+" · "+escapeHtml(x.structure||"N/A"));z.push("Harga: "+fmtPrice(x.last_price));if(x.buy_zone)z.push("Buy zone: "+fmtPrice(x.buy_zone.low)+" – "+fmtPrice(x.buy_zone.high));if(x.sell_zone)z.push("Sell zone: "+fmtPrice(x.sell_zone.low)+" – "+fmtPrice(x.sell_zone.high));if(x.demand)z.push("Demand: "+fmtPrice(x.demand.low)+" – "+fmtPrice(x.demand.high));if(x.supply)z.push("Supply: "+fmtPrice(x.supply.low)+" – "+fmtPrice(x.supply.high));if(x.events?.length)z.push("Struktur: "+x.events.map((e:any)=>e.type).join(", "));return z.join("\n");});
      await send(chatId,"🧠 <b>SMC "+symbol+"</b>\nBias gabungan: <b>"+escapeHtml(d.consensus||"MIXED")+"</b>\nTF valid: "+good.length+"/"+rows.length+"\n\n"+(out.length?out.join("\n\n"):"Belum ada data candle valid. Tidak ada sinyal entry.")+"\n\n<i>Zona bukan instruksi entry; tunggu konfirmasi harga.</i>");
    }catch(e){await send(chatId,"⚠️ Analisis belum tersedia: "+escapeHtml(e instanceof Error?e.message:"kesalahan layanan"));}
    return;
  }
  if (/^\/news|^📰 News$/i.test(text)) {
    const ent=await getEntitlement(linked.user_id);
    if(!["pro","elite","owner","admin","super_admin"].includes(ent.code)){await send(chatId,"🔒 News & kalender ekonomi tersedia untuk Pro/Elite dan pengelola.");return;}
    try{const d=await internalPost("quick-service",{action:"market_calendar"});const events=Array.isArray(d.events)?d.events:[];const rows=events.filter((e:any)=>Date.parse(e.time)>=Date.now()).sort((a:any,b:any)=>Date.parse(a.time)-Date.parse(b.time)).slice(0,8);const lines=rows.map((e:any)=>"• <b>"+escapeHtml(e.name)+"</b> · "+escapeHtml(new Date(e.time).toLocaleString("id-ID",{timeZone:"Asia/Jakarta"}))+" WIB · "+escapeHtml(e.currency||e.countryCode||"")+" · "+escapeHtml(e.importance||""));await send(chatId,"📰 <b>Kalender Ekonomi RitelAI</b>\n"+(lines.length?lines.join("\n"):"Belum ada agenda mendatang.")+"\nSumber: "+escapeHtml(d.calendarSource||"RitelAI")+(d.calendarError?"\nPeringatan: "+escapeHtml(d.calendarError):""));}catch(e){await send(chatId,"⚠️ News sementara tidak tersedia: "+escapeHtml(e instanceof Error?e.message:"kesalahan layanan"));}return;
  }
  await send(chatId, "Pilih menu di bawah atau ketik /help untuk melihat perintah.");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method === "POST" && req.headers.get("x-telegram-bot-api-secret-token")) {
    const provided = req.headers.get("x-telegram-bot-api-secret-token") || "";
    if (!WEBHOOK_SECRET || provided !== WEBHOOK_SECRET) return json({ error: "Unauthorized webhook" }, 401);
    try { await handleUpdate(await req.json()); return json({ ok: true }); }
    catch (error) { console.error("telegram webhook error", error); return json({ ok: false }, 500); }
  }
  if (req.method === "POST" && req.headers.get("Authorization")) {
    try {
      const body = await req.json();
      if (body?.action === "create_link_code") return await createLinkCode(req);
    } catch { return json({ error: "Request tidak valid." }, 400); }
  }
  return json({ error: "Not found" }, 404);
});

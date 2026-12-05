// VitaTakip — uygulama KAPALIYKEN bildirim (Web Push). Supabase Edge Function: bildirim-gonder (verify_jwt: false)
//
// İstek türleri (gövde: { kind }):
//   "key"       → herkese açık VAPID anahtarı (istemci aboneliği için). Anahtar çifti ilk istekte SUNUCUDA üretilir ve
//                 private.app_secrets'a yazılır (depoda / istemcide gizli anahtar yok).
//   "test"      → oturum açmış kullanıcının kendi cihazlarına deneme bildirimi (günde en fazla 10).
//   "event"     → veritabanı tetikleyicisi (x-hook-secret): not, yanıt, istek, onay olayları (supabase/migrations/*bildirim_push.sql)
//   "reminders" → pg_cron her dakika (x-hook-secret): saati gelen ilaç / takviye dozları; aynı doz aynı gün bir kez.
//                 Yerel 09:00'da: kontrol tahlili günü ve stoğu ≤ 5 gün kalan takviye ("kutu bitmek üzere").
//                 "Aldım" işaretli ilaç dozu (med_taken, bugünün tarihi) ve bugün alınmış / atlanmış takviye için gönderilmez.
// Şifreleme: RFC 8291 (aes128gcm) + RFC 8292 (VAPID, ES256) — yalnız WebCrypto. 404/410 dönen abonelik silinir.
import { createClient } from "npm:@supabase/supabase-js@2.119.0";

const ALLOWED_ORIGINS = new Set(["https://vitatakip.com.tr", "https://www.vitatakip.com.tr", "http://localhost:8090"]);
const SUBJECT = "https://vitatakip.com.tr";
const enc = new TextEncoder();

function cors(origin: string | null): HeadersInit {
  return {
    "Access-Control-Allow-Origin": origin && ALLOWED_ORIGINS.has(origin) ? origin : "https://vitatakip.com.tr",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Vary": "Origin",
  };
}
function json(body: unknown, status: number, origin: string | null): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...cors(origin), "Content-Type": "application/json" } });
}
function secretKey(): string {
  try { const k = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}"); if (typeof k.default === "string" && k.default) return k.default; } catch (_) { /* eski sistem */ }
  return Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
}

/* ---------- base64url ---------- */
export function b64u(buf: ArrayBuffer | Uint8Array): string {
  const b = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = ""; for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
export function unb64u(s: string): Uint8Array {
  const t = s.replace(/-/g, "+").replace(/_/g, "/"); const p = t + "===".slice((t.length + 3) % 4);
  const bin = atob(p); const out = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return out;
}
function concat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; } return out;
}
async function hmac(key: Uint8Array, data: Uint8Array): Promise<Uint8Array> {
  const k = await crypto.subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", k, data));
}

/* ---------- VAPID anahtarları ---------- */
type Vapid = { publicKey: string; privateJwk: JsonWebKey };
export async function newVapid(): Promise<Vapid> {
  const kp = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]) as CryptoKeyPair;
  return { publicKey: b64u(await crypto.subtle.exportKey("raw", kp.publicKey)), privateJwk: await crypto.subtle.exportKey("jwk", kp.privateKey) };
}
export async function vapidAuth(endpoint: string, v: Vapid, now = Date.now()): Promise<string> {
  const aud = new URL(endpoint).origin;
  const head = b64u(enc.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const claims = b64u(enc.encode(JSON.stringify({ aud, exp: Math.floor(now / 1000) + 12 * 3600, sub: SUBJECT })));
  const key = await crypto.subtle.importKey("jwk", v.privateJwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, enc.encode(head + "." + claims));
  return `vapid t=${head}.${claims}.${b64u(sig)}, k=${v.publicKey}`;
}

/* ---------- RFC 8291: içerik şifreleme (aes128gcm, tek kayıt) ---------- */
export async function encryptPayload(p256dh: string, authSecret: string, payload: Uint8Array, salt = crypto.getRandomValues(new Uint8Array(16))): Promise<Uint8Array> {
  const uaPublic = unb64u(p256dh), auth = unb64u(authSecret);
  const as = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]) as CryptoKeyPair;
  const asPublic = new Uint8Array(await crypto.subtle.exportKey("raw", as.publicKey));
  const uaKey = await crypto.subtle.importKey("raw", uaPublic, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: uaKey }, as.privateKey, 256));
  const prkKey = await hmac(auth, shared);
  const ikm = await hmac(prkKey, concat(enc.encode("WebPush: info\0"), uaPublic, asPublic, new Uint8Array([1])));
  const prk = await hmac(salt, ikm);
  const cek = (await hmac(prk, concat(enc.encode("Content-Encoding: aes128gcm\0"), new Uint8Array([1])))).slice(0, 16);
  const nonce = (await hmac(prk, concat(enc.encode("Content-Encoding: nonce\0"), new Uint8Array([1])))).slice(0, 12);
  const key = await crypto.subtle.importKey("raw", cek, { name: "AES-GCM" }, false, ["encrypt"]);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, key, concat(payload, new Uint8Array([2]))));
  const header = new Uint8Array(21); header.set(salt, 0); new DataView(header.buffer).setUint32(16, 4096); header[20] = 65;
  return concat(header, asPublic, ct);
}

type Sub = { id: string; user_id: string; endpoint: string; p256dh: string; auth: string; tz: string; reminders: boolean };
type Msg = { title: string; body: string; tag: string; url?: string };

// Yalnız bilinen Web Push servisleri (veritabanı kısıtıyla aynı: 20261205110000_push_adresi_ve_yanit_silme.sql).
// Kullanıcının seçtiği keyfi bir adrese sunucu ağından istek atılmaz.
export const PUSH_HOST_RE = /^https:\/\/(fcm\.googleapis\.com|android\.googleapis\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|([a-z0-9-]+\.)*notify\.windows\.com|web\.push\.apple\.com)(:443)?\//;
const SEND_TIMEOUT_MS = 10000; // yanıt vermeyen servis ortak hatırlatma turunu bekletmesin

async function sendOne(admin: any, v: Vapid, s: Sub, m: Msg, ttl: number): Promise<boolean> {
  if (!PUSH_HOST_RE.test(s.endpoint)) { await admin.from("push_subscriptions").delete().eq("id", s.id); return false; }
  try {
    const body = await encryptPayload(s.p256dh, s.auth, enc.encode(JSON.stringify(m)));
    const r = await fetch(s.endpoint, {
      method: "POST",
      headers: { "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream", "TTL": String(ttl), "Urgency": "high", "Authorization": await vapidAuth(s.endpoint, v) },
      body,
      redirect: "manual", // push servisleri yönlendirmez; yönlendirme başka adrese istek demektir
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    });
    if (r.status === 404 || r.status === 410) { await admin.from("push_subscriptions").delete().eq("id", s.id); return false; }
    if (!r.ok) { await r.body?.cancel().catch(() => {}); await admin.from("push_subscriptions").update({ fail_count: 1 }).eq("id", s.id); console.error("push", r.status); return false; }
    await admin.from("push_subscriptions").update({ last_ok_at: new Date().toISOString(), fail_count: 0 }).eq("id", s.id);
    return true;
  } catch (e) { console.error("push gönderilemedi", String(e).slice(0, 200)); return false; }
}

/* ---------- Hatırlatma hesabı (istemcideki kurallarla aynı: js/app/18a, js/app/06, js/app/12) ---------- */
function localNow(tz: string, now = new Date()) {
  let parts: Record<string, string> = {};
  try { new Intl.DateTimeFormat("en-GB", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", weekday: "short", hourCycle: "h23" }).formatToParts(now).forEach((p) => { parts[p.type] = p.value; }); }
  catch (_) { return localNow("Europe/Istanbul", now); }
  const wd = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(parts.weekday);
  const min = Number(parts.hour) * 60 + Number(parts.minute);
  return { day: `${parts.year}-${parts.month}-${parts.day}`, weekday: wd, min };
}
const hmToMin = (hm: string) => { const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(hm || "")); return m ? Number(m[1]) * 60 + Number(m[2]) : -1; };
const supTime = (it: any) => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(it?.scheduleTime || "")) ? String(it.scheduleTime)
  : (it?.timing === "Sabah" || it?.timing === "morning") ? "08:00" : (it?.timing === "Öğle" || it?.timing === "noon") ? "13:00" : "21:30";
const WINDOW_MIN = 3; // cron gecikse de doz kaçmaz; push_mark aynı dozu bir kez gönderir

export function dueReminders(stores: Record<string, { v: any; updated_at: string }>, tz: string, now = new Date()) {
  const t = localNow(tz, now), out: { key: string; msg: Msg }[] = [];
  const inWin = (hm: string) => { const m = hmToMin(hm); return m >= 0 && m <= t.min && t.min - m < WINDOW_MIN; };
  const meds = Array.isArray(stores.medications?.v) ? stores.medications.v : [];
  const taken = stores.med_taken?.v && stores.med_taken.v.date === t.day ? (stores.med_taken.v.doses || {}) : {};
  for (const m of meds) {
    if (!m || !m.name || m.frequency === "gerektiginde") continue;
    if (m.frequency === "haftada1" && Number(m.weekday) !== t.weekday) continue;
    if (m.frequency === "plan" && Array.isArray(m.days) && m.days.length && !m.days.map(Number).includes(t.weekday)) continue;
    for (const dose of (Array.isArray(m.clocks) ? m.clocks : [])) {
      if (!inWin(dose) || (taken[m.id] && taken[m.id][dose])) continue;
      const how = [m.aclikDurumu, m.unit ? `${m.dose || 1} ${m.unit}` : ""].filter(Boolean).join(" ");
      out.push({ key: `med|${m.id}|${dose}|${t.day}`, msg: { title: `💊 İlaç Vakti: ${m.name}`, body: `İlaç Vakti: ${m.name} alma zamanınız geldi (${dose})${how ? ` — ${how}` : ""}.`, tag: `vita-med-${m.id}-${dose}`, url: "./#view-home" } });
    }
  }
  // Takviye: "alındı" bayrağı yalnız bugün eşitlendiyse geçerli (uygulama gün değişince sıfırlar)
  const sups = Array.isArray(stores.supplements?.v) ? stores.supplements.v : [];
  const supToday = stores.supplements?.updated_at ? localNow(tz, new Date(stores.supplements.updated_at)).day === t.day : false;
  const byHm = new Map<string, any[]>();
  for (const s of sups) {
    if (!s || !s.name) continue;
    const days = s.scheduleDays;
    const scheduled = Array.isArray(days) && days.length ? days.map(Number).includes(t.weekday) : !s.explicitlyUnscheduled;
    if (!scheduled || s.skippedOn === t.day || (s.taken && supToday)) continue;
    const hm = supTime(s); if (!inWin(hm)) continue;
    if (!byHm.has(hm)) byHm.set(hm, []); byHm.get(hm)!.push(s);
  }
  byHm.forEach((items, hm) => {
    const names = items.map((s) => s.name);
    out.push({ key: `sup|${hm}|${t.day}`, msg: { title: items.length === 1 ? `⏰ ${names[0]} alma zamanı (${hm})` : `⏰ VitaTakip: ${hm} takviye zamanı`, body: `${names.map((n) => `${n} alma zamanı`).join("; ")}.`, tag: `vita-sup-${hm}`, url: "./#view-home" } });
  });

  // Sabah 09:00 (yerel) turu: kontrol tahlili günü ve "kutu bitmek üzere" (istemci: js/kontrol-hatirlatma.js, js/app/12 ve 10)
  if (inWin(MORNING)) {
    const rechecks = Array.isArray(stores.recheck?.v) ? stores.recheck.v : [];
    for (const r of rechecks) {
      if (!r || r.due !== t.day || !Array.isArray(r.labels) || !r.labels.length) continue;
      out.push({ key: `recheck|${r.id}|${t.day}`, msg: { title: "Kontrol tahlili zamanı", body: `${r.labels.join(", ")} için planladığınız kontrol ölçümü bugün.`, tag: `vita-recheck-${r.id}`, url: "./#view-labs" } });
    }
    const groups = new Map<string, any[]>();
    for (const s of sups) { if (!s || !s.name) continue; const k = String(s.groupId || s.id || s.name); if (!groups.has(k)) groups.set(k, []); groups.get(k)!.push(s); }
    groups.forEach((members, k) => {
      const num = (v: unknown, fb: number) => { const x = Number(v); return Number.isFinite(x) && x >= 0 ? Math.round(x) : fb; };
      const remaining = members.reduce((n, m) => n + num(m.kalanAdet, Math.max(1, num(m.toplamKutuAdedi, 30))), 0);
      const daily = Math.max(1, members.reduce((n, m) => n + Math.max(1, num(m.gunlukDoz, 1)), 0));
      const days = Math.floor(remaining / daily);
      if (days > LOW_STOCK_DAYS) return;
      const name = members[0].name;
      out.push({ key: `stock|${k}|${t.day}`, msg: { title: `📦 ${name} bitmek üzere`, body: `${name}: ${days} gün yetecek kadar kaldı (${remaining} adet). Yeni kutuyu açınca uygulamada “Yeni kutu açtım”a dokunun.`, tag: `vita-stock-${k}`, url: "./#view-home" } });
    });
  }
  return out;
}
const MORNING = "09:00";
const LOW_STOCK_DAYS = 5;

async function ensureVapid(admin: any): Promise<Vapid> {
  const r = await admin.rpc("push_keys");
  if (r.data && r.data.publicKey) return r.data as Vapid;
  const k = await admin.rpc("push_keys_init", { p_keys: await newVapid() }); // yarışta ilk yazılan kazanır
  return k.data as Vapid;
}
const clean = (s: unknown, n: number) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, n);

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("Origin");
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors(origin) });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405, origin);
  const url = Deno.env.get("SUPABASE_URL") ?? "", key = secretKey();
  if (!url || !key) return json({ error: "server_misconfigured" }, 500, origin);
  const admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  let p: any; try { p = JSON.parse((await req.text()).slice(0, 20000)); } catch (_) { return json({ error: "bad_json" }, 400, origin); }

  if (p?.kind === "key") { const v = await ensureVapid(admin); return json({ publicKey: v.publicKey }, 200, origin); }

  if (p?.kind === "test") {
    const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/, "");
    const { data: ud } = token ? await admin.auth.getUser(token) : { data: null };
    const user = ud?.user; if (!user) return json({ error: "unauthorized" }, 401, origin);
    const c = await admin.rpc("push_count_today", { p_user: user.id, p_prefix: "test|" });
    if ((c.data ?? 0) >= 10) return json({ ok: false, reason: "rate_limit" }, 200, origin);
    await admin.rpc("push_mark", { p_user: user.id, p_key: `test|${Date.now()}` });
    const { data: subs } = await admin.from("push_subscriptions").select("*").eq("user_id", user.id);
    const v = await ensureVapid(admin); let sent = 0;
    for (const s of subs || []) if (await sendOne(admin, v, s, { title: "VitaTakip bildirim denemesi", body: "Bildirimler bu cihazda uygulama kapalıyken de gelecek.", tag: "vita-test", url: "./#view-settings" }, 600)) sent++;
    return json({ ok: true, devices: (subs || []).length, sent }, 200, origin);
  }

  // Tetikleyici / zamanlayıcı: paylaşılan sır
  const ok = await admin.rpc("push_hook_ok", { p_secret: req.headers.get("x-hook-secret") ?? "" });
  if (ok.data !== true) return json({ error: "forbidden" }, 403, origin);
  const v = await ensureVapid(admin);

  if (p?.kind === "event") {
    const users = (Array.isArray(p.users) ? p.users : []).filter((x: unknown) => typeof x === "string").slice(0, 50);
    if (!users.length) return json({ ok: true, sent: 0 }, 200, origin);
    const msg: Msg = { title: clean(p.title, 80), body: clean(p.body, 200), tag: clean(p.tag, 60) || "vita", url: /^\.\/#view-[a-z-]+$/.test(String(p.url)) ? p.url : "./" };
    const { data: subs } = await admin.from("push_subscriptions").select("*").in("user_id", users);
    let sent = 0; for (const s of subs || []) if (await sendOne(admin, v, s, msg, 86400)) sent++;
    return json({ ok: true, sent }, 200, origin);
  }

  if (p?.kind === "reminders") {
    const { data: subs } = await admin.from("push_subscriptions").select("*").eq("reminders", true).limit(2000);
    const byUser = new Map<string, Sub[]>();
    for (const s of subs || []) { if (!byUser.has(s.user_id)) byUser.set(s.user_id, []); byUser.get(s.user_id)!.push(s); }
    const ids = [...byUser.keys()]; let sent = 0;
    for (let i = 0; i < ids.length; i += 100) {
      const chunk = ids.slice(i, i + 100);
      const { data: rows } = await admin.from("user_stores").select("user_id, store, data, updated_at").in("user_id", chunk).in("store", ["medications", "med_taken", "supplements", "recheck"]);
      const per = new Map<string, Record<string, { v: any; updated_at: string }>>();
      for (const r of rows || []) { if (!per.has(r.user_id)) per.set(r.user_id, {}); per.get(r.user_id)![r.store] = { v: r.data?.v, updated_at: r.updated_at }; }
      for (const uid of chunk) {
        const list = byUser.get(uid)!, stores = per.get(uid); if (!stores) continue;
        for (const d of dueReminders(stores, list[0].tz)) {
          const first = await admin.rpc("push_mark", { p_user: uid, p_key: d.key });
          if (first.data !== true) continue;
          for (const s of list) if (await sendOne(admin, v, s, d.msg, 1800)) sent++;
        }
      }
    }
    return json({ ok: true, users: ids.length, sent }, 200, origin);
  }
  return json({ error: "bad_kind" }, 400, origin);
});

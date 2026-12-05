// VitaTakip — hesap güvenliği işlemleri (giriş yapmış kullanıcı). Supabase Edge Function: hesap-guvenlik
//
// Kalıcı giriş bilgisini değiştiren iki işlem yalnız MEVCUT ŞİFRE sunucuda doğrulandıktan sonra yapılır; tek başına
// oturum belirteci yetmez (çalınmış / açık unutulmuş bir oturum kalıcı hesap ele geçirmeye dönüşmesin):
//   { action: "code",     password }                → yeni kurtarma kodu SUNUCUDA üretilir, yalnız özeti saklanır,
//                                                     kod bir kez döndürülür (eski kod geçersiz olur)
//   { action: "password", password, new_password }  → şifre değişir; bu cihaz dışındaki tüm oturumlar kapatılır
//
// Mevcut şifre ayrı bir istemciyle signInWithPassword ile denenir; bu denemenin açtığı oturum hemen kapatılır.
// Hatalı şifre denemeleri sınırlıdır (hesap başına 15 dk'da 5; public.recovery_attempts, kullanıcı adı "uid:<id>").
// public.recovery_codes istemciye yazmaya kapalıdır (supabase/migrations/20261205100000_hesap_guvenligi.sql).
//
// verify_jwt=false: doğrulama kodda (admin.auth.getUser) yapılır; yalnız belirtecin sahibi için işlem yapılır.
import { createClient } from "npm:@supabase/supabase-js@2.119.0";

const ALLOWED_ORIGINS = new Set([
  "https://vitatakip.com.tr",
  "https://www.vitatakip.com.tr",
  "http://localhost:8090", // yerel test (tests/manuel)
]);
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // 32 karakter → 16 karakter = 80 bit
const HASH_PREFIX = "vitatakip-kurtarma:";
const MIN_PASSWORD = 6, MAX_PASSWORD = 72;
const FAIL_LIMIT = 5, FAIL_WINDOW_MIN = 15;

function corsHeaders(origin: string | null): HeadersInit {
  const allow = origin && ALLOWED_ORIGINS.has(origin) ? origin : "https://vitatakip.com.tr";
  return {
    "Access-Control-Allow-Origin": allow,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Vary": "Origin",
  };
}
function json(body: unknown, status: number, origin: string | null): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders(origin), "Content-Type": "application/json" } });
}
function secretKey(): string {
  try {
    const keys = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}");
    if (keys && typeof keys.default === "string" && keys.default) return keys.default;
  } catch (_) { /* eski anahtar sistemine düş */ }
  return Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
}
async function sha256Hex(s: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}
function newCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const s = Array.from(bytes, (b) => CODE_ALPHABET[b % 32]).join(""); // 256 % 32 = 0 → eşit dağılım
  return s.match(/.{4}/g)!.join("-");
}
// Belirteç getUser ile doğrulandıktan SONRA okunur: yalnız bu cihazın oturum kimliği (diğer oturumları kapatmak için).
function sessionIdOf(token: string): string | null {
  try {
    const p = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const claims = JSON.parse(atob(p + "=".repeat((4 - (p.length % 4)) % 4)));
    return typeof claims.session_id === "string" ? claims.session_id : null;
  } catch (_) { return null; }
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("Origin");
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders(origin) });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405, origin);

  const auth = req.headers.get("Authorization") ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  if (!token) return json({ error: "unauthorized" }, 401, origin);

  let body: Record<string, unknown> = {};
  try { body = await req.json(); } catch (_) { return json({ error: "bad_request" }, 400, origin); }
  const action = String(body.action ?? "");
  const password = String(body.password ?? "");
  const next = String(body.new_password ?? "");
  if (action !== "code" && action !== "password") return json({ error: "bad_request" }, 400, origin);
  if (!password || password.length > MAX_PASSWORD) return json({ error: "wrong_password" }, 400, origin);
  if (action === "password") {
    if (next.length < MIN_PASSWORD || next.length > MAX_PASSWORD) return json({ error: "weak_password" }, 400, origin);
    if (next === password) return json({ error: "same_password" }, 400, origin);
  }

  const url = Deno.env.get("SUPABASE_URL") ?? "";
  const key = secretKey();
  if (!url || !key) return json({ error: "server_misconfigured" }, 500, origin);
  const opts = { auth: { persistSession: false, autoRefreshToken: false } };
  const admin = createClient(url, key, opts);

  const { data, error } = await admin.auth.getUser(token);
  const user = data?.user;
  if (error || !user || !user.email) return json({ error: "unauthorized" }, 401, origin);
  const uid = user.id;

  // Hatalı şifre deneme sınırı (yalnız hatalı denemeler sayılır)
  const bucket = "uid:" + uid;
  const since = new Date(Date.now() - FAIL_WINDOW_MIN * 60000).toISOString();
  const fails = await admin.from("recovery_attempts").select("id", { count: "exact", head: true }).eq("username", bucket).eq("ok", false).gte("at", since);
  if (fails.error) return json({ error: "server_error" }, 500, origin);
  if ((fails.count ?? 0) >= FAIL_LIMIT) return json({ error: "too_many_attempts", retry_after_min: FAIL_WINDOW_MIN }, 429, origin);
  const record = (ok: boolean) => admin.from("recovery_attempts").insert({ username: bucket, ip: "", ok });

  // Mevcut şifre: ayrı istemciyle denenir (admin istemcisinin yetkisi bu oturuma geçmesin); açılan oturum hemen kapatılır.
  const verifier = createClient(url, key, opts);
  const signIn = await verifier.auth.signInWithPassword({ email: user.email, password });
  if (signIn.data?.session?.access_token) {
    await admin.auth.admin.signOut(signIn.data.session.access_token, "local").catch(() => {});
  }
  if (signIn.error || signIn.data?.user?.id !== uid) {
    await record(false);
    return json({ error: "wrong_password" }, 400, origin);
  }

  if (action === "code") {
    const code = newCode();
    const hash = await sha256Hex(HASH_PREFIX + code.replace(/-/g, ""));
    const save = await admin.from("recovery_codes").upsert({ user_id: uid, code_hash: hash, created_at: new Date().toISOString() });
    if (save.error) return json({ error: "server_error" }, 500, origin);
    await record(true);
    return json({ ok: true, code }, 200, origin);
  }

  const upd = await admin.auth.admin.updateUserById(uid, { password: next });
  if (upd.error) {
    const weak = /password/i.test(upd.error.message ?? "") || (upd.error as { code?: string }).code === "weak_password";
    return json({ error: weak ? "weak_password" : "server_error" }, weak ? 400 : 500, origin);
  }
  await record(true);
  // Bu cihaz açık kalır; diğer cihazlardaki oturumlar (yenileme belirteçleri) kapatılır.
  const rev = await admin.rpc("auth_revoke_sessions", { p_user: uid, p_keep: sessionIdOf(token) });
  if (rev.error) console.error("hesap-guvenlik: oturumlar kapatılamadı", uid, rev.error.message);
  return json({ ok: true }, 200, origin);
});

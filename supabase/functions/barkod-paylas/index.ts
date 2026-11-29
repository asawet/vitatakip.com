// VitaTakip — paylaşımlı takviye barkodu gönderimi + yapay zekâ teyidi. Supabase Edge Function: barkod-paylas
//
// İstemci, kullanıcının öğrettiği takviye barkodunu (barkod + ürün adı [+ marka, etken madde]) buraya gönderir;
// isteğe bağlı olarak kutu fotoğrafını da ekler. Teyit YALNIZ burada yapılır (istemci "teyitli" diyemez):
//   1) Barkod GS1 kontrol hanesiyle doğrulanır; ürün adı katlanıp "ad anahtarı" üretilir.
//   2) Fotoğraf varsa Gemini'ye (VitaTakip anahtarı; günlük kota ai_quota_take) sorulur: ambalajdaki ürün adı, marka,
//      barkod çizgilerinin altında YAZILI rakamlar, ürün takviye mi / ilaç mı.
//      - İlaç çıkarsa gönderim reddedilir (ilaçlar TİTCK listesinden gelir).
//      - Okunan barkod rakamları okutulan barkoddan FARKLIYSA reddedilir (fotoğraf başka ürünün).
//      - Rakamlar okutulan barkodla aynı VE ad eşleşiyorsa "yapay zekâ teyitli" kaydedilir (tek başına herkese görünür).
//      - Rakamlar okunamadıysa ya da yapay zekâ yanıt vermediyse teyitsiz kaydedilir (iki kişi kuralı bekler).
//   3) public.barcode_submit (yalnız service_role) kaydeder; kim gönderdiği saklanmaz (HMAC özeti).
// Fotoğraf saklanmaz; yalnız Google'a teyit için gönderilir. Yanıt: { ok, verified, reason? }.
import { createClient } from "npm:@supabase/supabase-js@2.119.0";

const ALLOWED_ORIGINS = new Set(["https://vitatakip.com.tr", "https://www.vitatakip.com.tr", "http://localhost:8090"]);
const DEFAULT_MODELS = ["gemini-3.5-flash-lite", "gemini-3.8-flash", "gemini-3.1-flash-lite", "gemini-2.5-flash", "gemini-2.0-flash"];
const GEMINI_BASE = "https://generativelanguage.googleapis.com/v1beta";
const MAX_BODY_BYTES = 5 * 1024 * 1024;
const PER_MODEL_TIMEOUT_MS = 25000;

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
function intEnv(name: string, fb: number): number { const n = Number(Deno.env.get(name)); return Number.isFinite(n) && n > 0 ? Math.floor(n) : fb; }

/* Barkod: yalnız rakam, GS1 kontrol hanesi doğru (8/12/13/14 hane); anahtar = baştaki sıfırlar atılmış hâl (istemciyle aynı) */
export function barcodeKey(value: string): string {
  const d = String(value || "").replace(/\D/g, "");
  if (![8, 12, 13, 14].includes(d.length)) return "";
  const nums = d.split("").map(Number), check = nums.pop() as number;
  const sum = nums.reverse().reduce((s, x, i) => s + x * (i % 2 === 0 ? 3 : 1), 0);
  if ((10 - (sum % 10)) % 10 !== check) return "";
  return d.replace(/^0+/, "") || "0";
}
/* Türkçe harf duyarsız katlama (istemcideki vitaFold ile aynı amaç) */
export function fold(value: string): string {
  return String(value || "").toLocaleLowerCase("tr-TR")
    .replace(/ı/g, "i").replace(/ş/g, "s").replace(/ğ/g, "g").replace(/ü/g, "u").replace(/ö/g, "o").replace(/ç/g, "c")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ").replace(/\s+/g, " ").trim();
}
/* Ad eşleşmesi: gönderilen addaki anlamlı sözcüklerin (≥3 harf / rakamlı) en az yarısı yapay zekânın okuduğu ad+markada geçer */
export function namesMatch(submitted: string, seen: string): boolean {
  const a = fold(submitted), b = fold(seen);
  if (!a || !b) return false;
  if (b.includes(a) || a.includes(b)) return true;
  const words = a.split(" ").filter((w) => w.length >= 3 || /\d/.test(w));
  if (!words.length) return false;
  const hit = words.filter((w) => b.includes(w)).length;
  return hit / words.length >= 0.5;
}

const PROMPT = 'Fotoğraftaki ürün ambalajını incele ve YALNIZ şu JSON nesnesini döndür: {"urunAdi":"","marka":"","barkod":"","takviyeMi":false,"ilacMi":false}. ' +
  'barkod: ambalajdaki barkod çizgilerinin hemen altında YAZILI rakamlar (rakamlar net görünmüyorsa boş bırak, tahmin etme). ' +
  'takviyeMi: vitamin/mineral/gıda takviyesi ise true. ilacMi: reçeteli ya da reçetesiz ilaç ise true. Emin olmadığın alanı boş bırak.';

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("Origin");
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors(origin) });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405, origin);

  const auth = req.headers.get("Authorization") ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  if (!token) return json({ error: "unauthorized" }, 401, origin);
  if (Number(req.headers.get("content-length") || 0) > MAX_BODY_BYTES) return json({ error: "too_large" }, 413, origin);

  const url = Deno.env.get("SUPABASE_URL") ?? "";
  const key = secretKey();
  if (!url || !key) return json({ error: "server_misconfigured" }, 500, origin);
  const admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: ud, error: ue } = await admin.auth.getUser(token);
  const user = ud?.user;
  if (ue || !user) return json({ error: "unauthorized" }, 401, origin);

  let p: any;
  try { const text = await req.text(); if (text.length > MAX_BODY_BYTES) return json({ error: "too_large" }, 413, origin); p = JSON.parse(text); }
  catch (_) { return json({ error: "bad_json" }, 400, origin); }

  const barcode = barcodeKey(p?.barcode);
  const urunAdi = String(p?.urunAdi ?? "").replace(/\s+/g, " ").trim().slice(0, 120);
  const marka = String(p?.marka ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
  const etken = String(p?.etkenMadde ?? "").replace(/\s+/g, " ").trim().slice(0, 160);
  const nameKey = fold(urunAdi).slice(0, 120);
  if (!barcode) return json({ ok: false, reason: "bad_barcode" }, 400, origin);
  if (urunAdi.length < 2 || nameKey.length < 2) return json({ ok: false, reason: "bad_name" }, 400, origin);

  // Yapay zekâ teyidi (yalnız fotoğraf varsa ve anahtar tanımlıysa)
  let verified = false;
  let aiSeen: { urunAdi: string; barkod: string } | null = null;
  const img = p?.image;
  const gemini = Deno.env.get("GEMINI_API_KEY") ?? "";
  if (img && typeof img.data === "string" && /^image\/(jpeg|png|webp)$/.test(String(img.mimeType)) && img.data.length > 100 && gemini) {
    const q = await admin.rpc("ai_quota_take", { p_user: user.id, p_user_limit: intEnv("AI_DAILY_USER_LIMIT", 10), p_global_limit: intEnv("AI_DAILY_GLOBAL_LIMIT", 100) });
    const quota = q.data as { ok: boolean } | null;
    if (!q.error && quota?.ok) {
      const envModels = (Deno.env.get("AI_MODELS") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
      let answered = false;
      for (const model of envModels.length ? envModels : DEFAULT_MODELS) {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), PER_MODEL_TIMEOUT_MS);
        try {
          const r = await fetch(`${GEMINI_BASE}/models/${encodeURIComponent(model)}:generateContent`, {
            method: "POST", signal: ctrl.signal,
            headers: { "Content-Type": "application/json", "x-goog-api-key": gemini },
            body: JSON.stringify({
              contents: [{ role: "user", parts: [{ text: PROMPT }, { inlineData: { mimeType: img.mimeType, data: img.data } }] }],
              generationConfig: { temperature: 0, maxOutputTokens: 300, responseMimeType: "application/json" },
            }),
          });
          if (r.status === 401 || r.status === 403) break;
          if (!r.ok) continue;
          const data = await r.json();
          const text = (data?.candidates?.[0]?.content?.parts || []).map((x: any) => x.text || "").join("");
          const out = JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1));
          answered = true;
          const seenName = `${String(out?.marka ?? "")} ${String(out?.urunAdi ?? "")}`.trim();
          const seenCode = barcodeKey(String(out?.barkod ?? ""));
          aiSeen = { urunAdi: seenName.slice(0, 120), barkod: seenCode };
          if (out?.ilacMi === true && out?.takviyeMi !== true) return json({ ok: false, reason: "medication" }, 200, origin);
          if (seenCode && seenCode !== barcode) return json({ ok: false, reason: "barcode_mismatch", ai: aiSeen }, 200, origin);
          verified = Boolean(seenCode && seenCode === barcode && out?.takviyeMi === true && namesMatch(`${marka} ${urunAdi}`, seenName));
          break;
        } catch (_) { /* zaman aşımı / bozuk JSON: sıradaki model */ }
        finally { clearTimeout(timer); }
      }
      if (!answered) await admin.rpc("ai_quota_refund", { p_user: user.id });
    }
  }

  const s = await admin.rpc("barcode_submit", { p_user: user.id, p_barcode: barcode, p_urun: urunAdi, p_marka: marka, p_etken: etken, p_name_key: nameKey, p_ai: verified });
  if (s.error) { console.error("barkod-paylas: kayıt", s.error.message); return json({ ok: false, reason: "server_error" }, 500, origin); }
  const res = s.data as { ok: boolean; reason?: string };
  if (!res?.ok) return json({ ok: false, reason: res?.reason || "rejected" }, 200, origin);
  return json({ ok: true, verified, ai: aiSeen }, 200, origin);
});

// VitaTakip — kayıtta e-posta adresi denetimi. Supabase Edge Function: eposta-kontrol (verify_jwt: false)
//
// İki kullanım, aynı kural:
//   1) Supabase Auth "Before User Created" kancası (Authentication > Hooks, HTTPS): Supabase kullanıcıyı oluşturmadan önce
//      { metadata, user } gönderir. Uygunsa {} döner; değilse { error: { http_code: 400, message } } → hesap AÇILMAZ.
//      Bu sunucu tarafı zorunluluktur; uygulamayı atlayıp doğrudan signUp çağıran da geçemez.
//   2) Uygulamanın kayıttan önceki ön denetimi: { email } → { ok, reason, message } (kullanıcıya hemen anlaşılır uyarı).
//
// Kural: (a) bilinen geçici / tek kullanımlık e-posta servisleri reddedilir; (b) alan adı e-posta alamıyorsa reddedilir:
// alan adı yok (NXDOMAIN), "boş MX" (RFC 7505) ya da ne MX ne A/AAAA kaydı var. DNS sorgusu Cloudflare DNS-over-HTTPS ile
// yapılır ve YALNIZ alan adı gönderilir (adresin @ öncesi gönderilmez). DNS yanıt vermezse kayıt engellenmez (açık kapı:
// gerçek kullanıcıyı ağ sorunu yüzünden kapıda bırakmamak için); alan adı gerçek ama kutu yoksa hesap onaylanamaz ve
// 24 saat sonra silinir (supabase/migrations/20261205130000_onaysiz_hesap_temizligi.sql).
//
// İsteğe bağlı imza denetimi: EPOSTA_HOOK_SECRET (panelde kancaya verilen "v1,whsec_..." sırrı) tanımlıysa kanca
// çağrıları Standard Webhooks imzasıyla doğrulanır. Tanımlı değilse de güvenlidir: yanıt yalnız sorana bir evet/hayır'dır.
import { Webhook } from "npm:standardwebhooks@1.0.0";

const ALLOWED_ORIGINS = new Set(["https://vitatakip.com.tr", "https://www.vitatakip.com.tr", "http://localhost:8090"]);
const DNS_TIMEOUT_MS = 2500; // kancanın süre sınırı içinde kalır
const EMAIL_RE = /^[^\s@]{1,64}@([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+)$/;

// Yaygın geçici e-posta servisleri (alt alan adları da yakalanır)
export const DISPOSABLE = new Set([
  "mailinator.com", "guerrillamail.com", "guerrillamail.net", "guerrillamail.org", "guerrillamailblock.com", "sharklasers.com",
  "grr.la", "pokemail.net", "spam4.me", "10minutemail.com", "10minutemail.net", "10minemail.com", "temp-mail.org", "temp-mail.io",
  "tempmail.com", "tempmail.net", "tempmailo.com", "tempmail.plus", "tempail.com", "tempr.email", "throwawaymail.com",
  "yopmail.com", "yopmail.net", "yopmail.fr", "getnada.com", "nada.email", "trashmail.com", "trashmail.de", "trashmail.net",
  "maildrop.cc", "mailnesia.com", "mintemail.com", "mohmal.com", "dispostable.com", "fakeinbox.com", "fakemail.net",
  "emailondeck.com", "mailcatch.com", "mytemp.email", "moakt.com", "tmail.ws", "tmpmail.org", "tmpmail.net", "burnermail.io",
  "spambox.us", "spamgourmet.com", "inboxkitten.com", "mail.tm", "mail.gw", "emailfake.com", "email-fake.com", "fakemailgenerator.com",
  "33mail.com", "anonaddy.me", "dropmail.me", "linshiyouxiang.net", "harakirimail.com", "mailpoof.com", "discard.email",
  "tempinbox.com", "mailtemp.net", "luxusmail.org", "byom.de", "wegwerfmail.de", "einrot.com", "cuvox.de", "armyspy.com",
  "dayrep.com", "fleckens.hu", "gustr.com", "jourrapide.com", "rhyta.com", "superrito.com", "teleworm.us", "minuteinbox.com",
]);

type Verdict = { ok: true } | { ok: false; reason: "invalid" | "disposable" | "no_mail"; message: string };
const MSG = {
  invalid: "Geçerli bir e-posta adresi girin (ör. ad@ornek.com).",
  disposable: "Geçici (tek kullanımlık) e-posta adresleriyle hesap açılamaz. Lütfen kendi e-posta adresinizi yazın.",
  no_mail: "Bu e-posta adresine posta gönderilemiyor: alan adı yok ya da e-posta almıyor. Adresi kontrol edin.",
};

export function isDisposable(domain: string): boolean {
  const parts = domain.split(".");
  for (let i = 0; i < parts.length - 1; i++) if (DISPOSABLE.has(parts.slice(i).join("."))) return true;
  return false;
}

// Cloudflare DoH JSON: Status 3 = NXDOMAIN. null döner = karar verilemedi (zaman aşımı / ağ).
async function dns(name: string, type: "MX" | "A" | "AAAA"): Promise<{ status: number; answers: { type: number; data: string }[] } | null> {
  try {
    const r = await fetch(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(name)}&type=${type}`, {
      headers: { accept: "application/dns-json" }, signal: AbortSignal.timeout(DNS_TIMEOUT_MS),
    });
    if (!r.ok) { await r.body?.cancel().catch(() => {}); return null; }
    const j = await r.json();
    return { status: Number(j.Status), answers: Array.isArray(j.Answer) ? j.Answer : [] };
  } catch (_) { return null; }
}

export async function checkEmail(raw: unknown, lookup = dns): Promise<Verdict> {
  const email = String(raw ?? "").trim().toLowerCase();
  const m = EMAIL_RE.exec(email);
  if (!m || email.length > 254) return { ok: false, reason: "invalid", message: MSG.invalid };
  const domain = m[1];
  if (domain.endsWith("hesap.vitatakip.com.tr")) return { ok: true }; // takma ad kuralını veritabanı tetikleyicisi yönetir
  if (isDisposable(domain)) return { ok: false, reason: "disposable", message: MSG.disposable };
  const mx = await lookup(domain, "MX");
  if (!mx) return { ok: true }; // DNS yanıt vermedi: engelleme
  if (mx.status === 3) return { ok: false, reason: "no_mail", message: MSG.no_mail };
  const mxs = mx.answers.filter((a) => a.type === 15).map((a) => String(a.data).trim());
  if (mxs.length) {
    // RFC 7505 "boş MX": "0 ." → alan adı e-posta kabul etmez
    const real = mxs.filter((d) => !/^\d+\s+\.?$/.test(d));
    return real.length ? { ok: true } : { ok: false, reason: "no_mail", message: MSG.no_mail };
  }
  // MX yoksa RFC 5321: A/AAAA kaydı örtük posta sunucusudur
  const [a, aaaa] = await Promise.all([lookup(domain, "A"), lookup(domain, "AAAA")]);
  if (!a && !aaaa) return { ok: true };
  const has = (x: typeof a, t: number) => Boolean(x && x.answers.some((r) => r.type === t));
  return has(a, 1) || has(aaaa, 28) ? { ok: true } : { ok: false, reason: "no_mail", message: MSG.no_mail };
}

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

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("Origin");
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors(origin) });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405, origin);
  const text = (await req.text()).slice(0, 20000);

  // 1) Auth kancası (Standard Webhooks başlıkları var)
  if (req.headers.get("webhook-id")) {
    const secret = (Deno.env.get("EPOSTA_HOOK_SECRET") ?? "").replace(/^v1,whsec_/, "");
    let p: any;
    try {
      if (secret) p = new Webhook(secret).verify(text, Object.fromEntries(req.headers));
      else p = JSON.parse(text);
    } catch (_) {
      return json({ error: { http_code: 401, message: "Kayıt doğrulanamadı. Lütfen tekrar deneyin." } }, 401, origin);
    }
    const email = p?.user?.email;
    if (!email) return json({}, 200, origin); // e-postasız kayıt (bu uygulamada yok): karışma
    const v = await checkEmail(email);
    if (v.ok) return json({}, 200, origin);
    return json({ error: { http_code: 400, message: "VT_EPOSTA:" + v.reason + ":" + v.message } }, 400, origin);
  }

  // 2) Uygulamanın ön denetimi
  let p: any; try { p = JSON.parse(text); } catch (_) { return json({ error: "bad_json" }, 400, origin); }
  const v = await checkEmail(p?.email);
  return json(v, 200, origin);
});

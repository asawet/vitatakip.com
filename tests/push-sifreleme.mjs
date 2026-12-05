/* Web Push sunucu fonksiyonunun (supabase/functions/bildirim-gonder) yerel doğrulaması — ağ yok, Deno gerekmez:
   RFC 8291 şifreleme gidiş-dönüş (alıcı tarafı burada ayrıca yazıldı), VAPID (ES256) imza doğrulaması,
   ilaç / takviye hatırlatma hesabı (saat dilimi, "Aldım", haftalık / planlı günler, gerektiğinde).
   Fonksiyon dosyası okunur, npm içe aktarımı ve Deno.serve çıkarılıp Node'da (tip silme) içe aktarılır.
   Çalıştırma: node tests/push-sifreleme.mjs */
import fs from 'fs'; import os from 'os'; import path from 'path'; import { pathToFileURL } from 'url';
const src = fs.readFileSync(new URL('../supabase/functions/bildirim-gonder/index.ts', import.meta.url), 'utf8')
  .replace(/^import \{ createClient \}.*$/m, 'const createClient: any = null;').replace(/^Deno\.serve\(/m, 'const __serve = (');
const tmp = path.join(os.tmpdir(), 'vitatakip-bildirim-gonder.mts'); fs.writeFileSync(tmp, src);
const { b64u, unb64u, newVapid, vapidAuth, encryptPayload, dueReminders, PUSH_HOST_RE } = await import(pathToFileURL(tmp).href);
const enc = new TextEncoder(), dec = new TextDecoder();
const results = []; const log = (n, ok, d) => { results.push(ok); console.log((ok ? 'OK   ' : 'FAIL ') + n + (d ? ' -> ' + d : '')); };
const cat = (...a) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of a) { o.set(x, i); i += x.length; } return o; };
const hmac = async (k, d) => new Uint8Array(await crypto.subtle.sign('HMAC', await crypto.subtle.importKey('raw', k, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']), d));

// Alıcı (tarayıcı) anahtarları
const ua = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
const uaPub = new Uint8Array(await crypto.subtle.exportKey('raw', ua.publicKey));
const auth = crypto.getRandomValues(new Uint8Array(16));
const payload = JSON.stringify({ title: 'Deneme ğüşıöç', body: 'x'.repeat(300), tag: 't' });
const body = await encryptPayload(b64u(uaPub), b64u(auth), enc.encode(payload));

// Alıcı tarafı çözme (RFC 8291 §3.4, RFC 8188)
const salt = body.slice(0, 16), rs = new DataView(body.buffer, body.byteOffset).getUint32(16), idlen = body[20];
const asPub = body.slice(21, 21 + idlen), ct = body.slice(21 + idlen);
const asKey = await crypto.subtle.importKey('raw', asPub, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: asKey }, ua.privateKey, 256));
const ikm = await hmac(await hmac(auth, shared), cat(enc.encode('WebPush: info\0'), uaPub, asPub, new Uint8Array([1])));
const prk = await hmac(salt, ikm);
const cek = (await hmac(prk, cat(enc.encode('Content-Encoding: aes128gcm\0'), new Uint8Array([1])))).slice(0, 16);
const nonce = (await hmac(prk, cat(enc.encode('Content-Encoding: nonce\0'), new Uint8Array([1])))).slice(0, 12);
const pt = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce }, await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['decrypt']), ct));
log('aes128gcm başlığı: kayıt boyutu 4096, anahtar 65 bayt (sıkıştırılmamış P-256)', rs === 4096 && idlen === 65 && asPub[0] === 4, `rs=${rs} idlen=${idlen}`);
log('Şifreli içerik alıcıda çözülür; son kayıt ayıracı 0x02; Türkçe metin bozulmaz', pt[pt.length - 1] === 2 && dec.decode(pt.slice(0, -1)) === payload);

// VAPID
const v = await newVapid();
const hdr = await vapidAuth('https://fcm.googleapis.com/fcm/send/abc', v);
const m = /^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/.exec(hdr);
const claims = JSON.parse(dec.decode(unb64u(m[2])));
const pubKey = await crypto.subtle.importKey('raw', unb64u(m[4]), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
const sigOk = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pubKey, unb64u(m[3]), enc.encode(m[1] + '.' + m[2]));
log('VAPID: ES256 imzası açık anahtarla doğrulanır; aud = push sunucusu kökeni; exp ≤ 24 sa', sigOk && claims.aud === 'https://fcm.googleapis.com' && claims.exp - Date.now() / 1000 <= 86400 && /^https:/.test(claims.sub), JSON.stringify(claims));
log('VAPID açık anahtarı 65 bayt (applicationServerKey)', unb64u(v.publicKey).length === 65);

// Hatırlatma hesabı (İstanbul, 2026-11-30 Pazartesi 09:01 yerel = 06:01 UTC)
const now = new Date('2026-11-30T06:01:30Z');
const st = (v, upd = '2026-11-30T05:00:00Z') => ({ v, updated_at: upd });
const stores = {
  medications: st([
    { id: 'med_a', name: 'Euthyrox', frequency: 'gunde1', clocks: ['09:00'], aclikDurumu: 'Aç karnına', dose: 1, unit: 'tablet' },
    { id: 'med_b', name: 'Alınmış', frequency: 'gunde1', clocks: ['09:00'] },
    { id: 'med_c', name: 'Haftalık Salı', frequency: 'haftada1', weekday: 2, clocks: ['09:00'] },
    { id: 'med_d', name: 'Plan Pzt', frequency: 'plan', days: [1], clocks: ['09:01'] },
    { id: 'med_e', name: 'Gerektiğinde', frequency: 'gerektiginde', clocks: ['09:00'] },
    { id: 'med_f', name: 'Geçmiş', frequency: 'gunde1', clocks: ['08:50'] },
  ]),
  med_taken: st({ date: '2026-11-30', doses: { med_b: { '09:00': true } } }),
  supplements: st([
    { id: 's1', name: 'D3', scheduleTime: '09:00', scheduleDays: [0, 1, 2, 3, 4, 5, 6] },
    { id: 's2', name: 'Magnezyum', scheduleTime: '09:00' },
    { id: 's3', name: 'Alınmış B12', scheduleTime: '09:00', taken: true },
    { id: 's4', name: 'Atlanan', scheduleTime: '09:00', skippedOn: '2026-11-30' },
    { id: 's5', name: 'Salı', scheduleTime: '09:00', scheduleDays: [2] },
  ]),
};
const due = dueReminders(stores, 'Europe/Istanbul', now);
const keys = due.map(d => d.key).sort();
log('İlaç: saati gelen (son 3 dk) gönderilir; alınmış / başka gün / gerektiğinde / 11 dk geçmiş gönderilmez', keys.join(',') === ['med|med_a|09:00|2026-11-30', 'med|med_d|09:01|2026-11-30', 'sup|09:00|2026-11-30'].sort().join(','), keys.join(','));
const sup = due.find(d => d.key.startsWith('sup'));
log('Takviye: aynı saattekiler tek bildirimde; bugün alınmış ve atlanmış hariç', sup && /D3/.test(sup.msg.body) && /Magnezyum/.test(sup.msg.body) && !/B12|Atlanan|Salı/.test(sup.msg.body), sup && sup.msg.body);
const med = due.find(d => d.key.includes('med_a'));
log('İlaç bildirimi istemcidekiyle aynı başlık / etiket (uygulama açıksa üst üste binmez)', med.msg.title === '💊 İlaç Vakti: Euthyrox' && med.msg.tag === 'vita-med-med_a-09:00' && /Aç karnına 1 tablet/.test(med.msg.body), JSON.stringify(med.msg));
// Dünden kalan "alındı" bayrağı (takviyeler bugün eşitlenmedi) → yine hatırlatılır
const due2 = dueReminders({ supplements: st([{ id: 's3', name: 'B12', scheduleTime: '09:00', taken: true }], '2026-11-29T18:00:00Z') }, 'Europe/Istanbul', now);
log('Dünden kalan "alındı" bayrağı bugünün hatırlatmasını engellemez', due2.length === 1, JSON.stringify(due2.map(d => d.key)));
const due3 = dueReminders({ medications: st([{ id: 'med_a', name: 'X', frequency: 'gunde1', clocks: ['09:00'] }]), med_taken: st({ date: '2026-11-29', doses: { med_a: { '09:00': true } } }) }, 'Europe/Istanbul', now);
log('Dünkü "Aldım" işareti bugünün ilaç hatırlatmasını engellemez', due3.length === 1);
const due4 = dueReminders(stores, 'Europe/Berlin', now); // Berlin 07:01
log('Saat dilimi: cihazın saat dilimine göre hesaplanır (Berlin 07:01 → doz yok)', due4.length === 0, String(due4.length));
// Sabah 09:00 (İstanbul) turu: kontrol tahlili günü ve "kutu bitmek üzere"
const nine = new Date('2026-11-30T06:00:20Z'), ten = new Date('2026-11-30T07:00:20Z');
const morning = {
  recheck: st([{ id: 'rc1', labels: ['D vitamini', 'B12'], due: '2026-11-30' }, { id: 'rc2', labels: ['Ferritin'], due: '2026-12-15' }]),
  supplements: st([
    { id: 'a1', groupId: 'g1', name: 'Magnezyum', kalanAdet: 3, gunlukDoz: 1, toplamKutuAdedi: 30, scheduleTime: '08:00' },
    { id: 'a2', groupId: 'g1', name: 'Magnezyum', kalanAdet: 4, gunlukDoz: 1, toplamKutuAdedi: 30, scheduleTime: '20:00' },
    { id: 'b1', name: 'D3', kalanAdet: 40, gunlukDoz: 1, toplamKutuAdedi: 60, scheduleTime: '08:00' }]),
};
const m9 = dueReminders(morning, 'Europe/Istanbul', nine), m10 = dueReminders(morning, 'Europe/Istanbul', ten);
const rc = m9.find(d => d.key.startsWith('recheck')), stk = m9.filter(d => d.key.startsWith('stock'));
log("09:00'da bugünkü kontrol tahlili hatırlatılır; ileri tarihli olan hatırlatılmaz", rc && rc.key === 'recheck|rc1|2026-11-30' && /D vitamini, B12/.test(rc.msg.body) && !m9.some(d => d.key.includes('rc2')), JSON.stringify(rc && rc.msg));
log('"Kutu bitmek üzere": aynı takviyenin vakitleri birlikte sayılır (7 adet / günde 2 = 3 gün); yeterli olan (40 gün) yok', stk.length === 1 && stk[0].key === 'stock|g1|2026-11-30' && /3 gün yetecek kadar kaldı \(7 adet\)/.test(stk[0].msg.body) && stk[0].msg.tag === 'vita-stock-g1', JSON.stringify(stk.map(d => d.msg.body)));
log("Sabah turu yalnız 09:00'da (10:00'da gönderilmez)", !m10.some(d => /^(recheck|stock)/.test(d.key)), JSON.stringify(m10.map(d => d.key)));
/* Push adresi izin listesi (veritabanı kısıtıyla aynı): bilinen servisler kabul, keyfi adres / iç ağ / benzer ad reddedilir */
const okHosts = ["https://fcm.googleapis.com/fcm/send/abc:APA91", "https://updates.push.services.mozilla.com/wpush/v2/gAAA", "https://wns2-db5p.notify.windows.com/w/?token=BQY", "https://web.push.apple.com/QGuH"];
const badHosts = ["https://evil.example/fcm.googleapis.com/x", "https://fcm.googleapis.com.evil.example/x", "https://169.254.169.254/latest", "https://localhost/x", "http://fcm.googleapis.com/x", "https://fcm.googleapis.com:8443/x", "https://user@fcm.googleapis.com/x"];
log("Push adresi: bilinen servisler kabul; keyfi / iç ağ / benzer ad / http / başka port reddedilir", okHosts.every(u => PUSH_HOST_RE.test(u)) && badHosts.every(u => !PUSH_HOST_RE.test(u)), JSON.stringify({ ok: okHosts.filter(u => !PUSH_HOST_RE.test(u)), bad: badHosts.filter(u => PUSH_HOST_RE.test(u)) }));
console.log(`ÖZET ${results.filter(Boolean).length}/${results.length}`);
try { fs.unlinkSync(tmp); } catch (_) {}
if (results.some(r => !r)) process.exitCode = 1;

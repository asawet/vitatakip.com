/* Kayıt e-posta denetimi (supabase/functions/eposta-kontrol) — ağ yok, Deno gerekmez. DNS sahte bir sorgu işleviyle
   taklit edilir. Fonksiyon dosyası okunur, npm içe aktarımı ve Deno.serve çıkarılıp Node'da (tip silme) içe aktarılır.
   Çalıştırma: node tests/eposta-kontrol.mjs */
import fs from 'fs'; import os from 'os'; import path from 'path'; import { pathToFileURL } from 'url';
const src = fs.readFileSync(new URL('../supabase/functions/eposta-kontrol/index.ts', import.meta.url), 'utf8')
  .replace(/^import \{ Webhook \}.*$/m, 'const Webhook: any = null;').replace(/^Deno\.serve\(/m, 'const __serve = (');
const tmp = path.join(os.tmpdir(), 'vitatakip-eposta-kontrol.mts'); fs.writeFileSync(tmp, src);
const { checkEmail, isDisposable } = await import(pathToFileURL(tmp).href);
const results = []; const log = (n, ok, d) => { results.push(ok); console.log((ok ? 'OK   ' : 'FAIL ') + n + (d ? ' -> ' + d : '')); };

// Sahte DNS: alan adı → { MX, A, AAAA } ya da 'nx' (yok) / 'down' (yanıt yok)
const zone = {
  'gmail.com': { MX: ['5 gmail-smtp-in.l.google.com.'] },
  'ornek-firma.com.tr': { A: ['93.184.216.34'] },          // MX yok, A var → örtük posta sunucusu
  'posta-almaz.com': { MX: ['0 .'] },                     // RFC 7505 boş MX
  'kayitsiz.net': { },                                    // kayıt var ama ne MX ne A
  'asdfgh-yok.com': 'nx',
  'yavas.com': 'down',
};
const asked = [];
const lookup = async (name, type) => {
  asked.push(name);
  const z = zone[name];
  if (z === 'down') return null;
  if (z === undefined || z === 'nx') return { status: 3, answers: [] };
  const t = { MX: 15, A: 1, AAAA: 28 }[type];
  return { status: 0, answers: (z[type] || []).map(data => ({ type: t, data })) };
};
const v = async e => (await checkEmail(e, lookup));

log('Gerçek alan adı (MX var) kabul', (await v('ayse@gmail.com')).ok === true);
log('MX yok ama A kaydı var → kabul (RFC 5321)', (await v('ali@ornek-firma.com.tr')).ok === true);
const nx = await v('ali@asdfgh-yok.com');
log('Var olmayan alan adı reddedilir (no_mail)', nx.ok === false && nx.reason === 'no_mail' && /posta gönderilemiyor/.test(nx.message), JSON.stringify(nx));
log('Boş MX ("0 .") reddedilir', (await v('a@posta-almaz.com')).reason === 'no_mail');
log('Ne MX ne A/AAAA → reddedilir', (await v('a@kayitsiz.net')).reason === 'no_mail');
log('DNS yanıt vermezse kayıt engellenmez', (await v('a@yavas.com')).ok === true);
const disp = await v('x@mailinator.com'), sub = await v('x@abc.yopmail.com');
log('Geçici e-posta servisi (alt alan adı dahil) reddedilir', disp.reason === 'disposable' && sub.reason === 'disposable' && isDisposable('a.b.guerrillamail.com') && !isDisposable('gmail.com'), JSON.stringify([disp.reason, sub.reason]));
const bad = await Promise.all(['ali', 'ali@', '@gmail.com', 'ali@gmail', 'a b@gmail.com'].map(async e => (await v(e)).reason));
log('Biçimsiz adres reddedilir', bad.every(r => r === 'invalid'), JSON.stringify(bad));
asked.length = 0; await v('Gizli.Kisi@GMAIL.com');
log('DNS sorgusuna yalnız alan adı gider (adresin @ öncesi gitmez)', asked.length > 0 && asked.every(n => n === 'gmail.com'), JSON.stringify(asked));

console.log(`ÖZET ${results.filter(Boolean).length}/${results.length}`);
try { fs.unlinkSync(tmp); } catch (_) {}
if (results.some(r => !r)) process.exitCode = 1;

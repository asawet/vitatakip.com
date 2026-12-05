/* Yeni hesap yalnız gerçek e-postayla (2026-12-05). Sahte bulut; canlı sitedeki davranış __VITA_NO_ALIAS_SIGNUP ile
   taklit edilir (gerçek sitede localhost olmadığından takma adla kayıt zaten kapalıdır; sunucu da reddeder:
   supabase/migrations/20261205120000_takma_ad_doktor_listesi_hata_kaydi.sql).
   - Kayıt kutusu "E-posta adresiniz"; "@" olmadan yazılan değerle hesap açılmaz, takma ad isteği gönderilmez.
   - E-postayla kayıt çalışır. Takma adla açılmış ESKİ hesap girişte çalışmaya devam eder.
   Çalıştırma: VT_PORT=8090 node tests/eposta-zorunlu-kayit.mjs */
import { boot, sleep } from './lib.mjs';
import { fakeCloudPreload } from './bulut-sahte.mjs';

const { b, p, errs } = await boot({ register: false, preload: fakeCloudPreload });
await p.setViewport({ width: 390, height: 844 }); p.setDefaultTimeout(20000); p.on('dialog', d => d.accept());
const results = []; const log = (n, ok, d) => { results.push(ok); console.log((ok ? 'OK   ' : 'FAIL ') + n + (d ? ' -> ' + d : '')); };
const fill = (id, v) => p.evaluate((id, v) => { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); }, id, v);
const users = () => p.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('__fakeUsers') || '{}')));
const err = () => p.evaluate(() => document.getElementById('cloudErrorMsg').textContent);
const submit = async () => { await p.evaluate(() => document.getElementById('cloudSubmitBtn').click()); await sleep(1500); };
const logout = async () => { await p.evaluate(() => { try { handleLogout(); } catch (e) {} }); await sleep(400); };
async function open(mode) { await p.evaluate(m => { openAuthModal(); VitaAuthUI.showCloud(); VitaAuthUI.setAcct('patient'); VitaAuthUI.setMode(m); }, mode); await sleep(200); }
async function register(identifier) {
  await open('register');
  await fill('cloudInputFullName', 'Deneme Kişi'); await fill('cloudInputIdentifier', identifier); await fill('cloudInputPassword', 'sifre123'); await fill('cloudInputPasswordConfirm', 'sifre123');
  await p.evaluate(() => { cloudConsentCheckbox.checked = true; });
}

/* 0) Eski bir takma ad hesabı (sunum hesabı gibi): yerel test yolunda açılır, sonra kayıt kapatılır */
await register('sunum_hesap'); await submit();
const alias0 = (await users()).find(u => /^sunum_hesap@/.test(u));
await p.evaluate(() => { const b = document.querySelector('[data-recovery-done], #recoveryDoneBtn'); if (b) b.click(); }); await sleep(300);
await logout();
await p.evaluate(() => { window.__VITA_NO_ALIAS_SIGNUP = true; });

/* 1) Kayıt ekranı yalnız e-posta ister */
await open('register');
const ph = await p.evaluate(() => [cloudInputIdentifier.placeholder, document.getElementById('cloudIdentifierLabel').textContent]);
const loginPh = await (async () => { await open('login'); return p.evaluate(() => cloudInputIdentifier.placeholder); })();
log('Kayıtta kutu "E-posta adresiniz"; girişte de (takma adla giriş eski hesaplarda yine çalışır)', ph[0] === 'E-posta adresiniz' && ph[1] === 'E-posta adresiniz' && loginPh === 'E-posta adresiniz', JSON.stringify({ ph, loginPh }));

/* 2) Takma adla kayıt denemesi: hesap açılmaz, sunucuya istek gitmez */
const before = await users();
await p.evaluate(() => { window.__calls.length = 0; });
await register('yeni_takma'); await submit();
const calls = await p.evaluate(() => window.__calls.filter(c => c[0] === 'signUp').length);
log('"@" olmadan yazılan değerle hesap açılmaz; kayıt isteği gönderilmez; e-posta istenir', (await users()).length === before.length && calls === 0 && /e-posta/i.test(await err()), await err());

/* 3) Doğrudan VitaCloud.signUp({kind:"username"}) da reddedilir */
const direct = await p.evaluate(() => VitaCloud.signUp({ kind: 'username', username: 'arka_kapi', fullName: 'Arka Kapı', password: 'sifre123' }));
log('VitaCloud.signUp takma adla çağrılsa da reddeder', direct && direct.ok === false && /yalnız e-posta/.test(direct.error || ''), JSON.stringify(direct));

/* 3b) Posta almayan alan adı ve geçici e-posta servisiyle hesap açılmaz (ön denetim: supabase/functions/eposta-kontrol) */
await p.evaluate(() => { window.__calls.length = 0; });
await register('sahte@uydurma-alan.invalid'); await submit();
const e1 = await err();
await register('gecici@mailinator.com'); await submit();
const e2 = await err();
const su = await p.evaluate(() => window.__calls.filter(c => c[0] === 'signUp').length);
const us = await users();
log('Posta almayan alan adı / geçici e-posta: hesap açılmaz, anlaşılır uyarı', su === 0 && !us.some(u => /invalid$|mailinator/.test(u)) && /posta gönderilemiyor/.test(e1) && /Geçici/.test(e2), JSON.stringify({ e1, e2, su }));
const hook = await p.evaluate(() => VitaCloud.describeError({ message: 'VT_EPOSTA:no_mail:Bu e-posta adresine posta gönderilemiyor.' }));
log('Sunucu kancasının reddi Türkçe ileti olarak gösterilir', hook.code === 'email_no_mail' && hook.message === 'Bu e-posta adresine posta gönderilemiyor.', JSON.stringify(hook));

/* 4) E-postayla kayıt çalışır */
await register('yeni.kisi@ornek.com'); await submit();
log('E-postayla kayıt çalışır', (await users()).includes('yeni.kisi@ornek.com'), JSON.stringify(await users()));
await logout();

/* 5) Eski takma ad hesabıyla giriş sürer */
await open('login');
await fill('cloudInputIdentifier', 'sunum_hesap'); await fill('cloudInputPassword', 'sifre123'); await submit();
const inUser = await p.evaluate(() => { try { return VitaCloud.currentUserId ? VitaCloud.currentUserId() : (window.currentUser && currentUser.id) || ''; } catch (_) { return ''; } });
const loggedIn = await p.evaluate(() => document.getElementById('cloudErrorMsg').textContent === '' && !document.getElementById('authCloudCard').offsetParent);
log('Takma adla açılmış eski hesap girişte çalışır', Boolean(alias0) && loggedIn, JSON.stringify({ alias0, inUser, err: await err() }));

log('Sayfa hatası yok', errs.length === 0, errs.slice(0, 3).join(' | '));
console.log(`ÖZET ${results.filter(Boolean).length}/${results.length}`);
await b.close();
if (results.some(r => !r)) process.exitCode = 1;

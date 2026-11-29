/* Kullanıcılar ARASI zararlı kod (çapraz XSS) — başka birinin yazdığı metnin görüldüğü ekranlar (sahte bulut):
   - Doktor adı + erişim isteği → hastanın Doktorum ekranı ve bildirim merkezi
   - Hasta adı/geri bildirim metni, girişsiz gönderilebilen hata kaydı, barkod ürün adı → YÖNETİCİ paneli
     (Özet, Kullanıcılar, Doktorlar, Geri bildirimler, Hatalar, Barkodlar, İşlem kaydı sekmelerinin hepsi açılır)
   Hasta↔doktor notları/verisi: tests/doktor-paneli.mjs, tests/doktorum.mjs; kendi verisi: tests/guvenlik-xss.mjs.
   Çalıştırma: VT_PORT=8090 node tests/guvenlik-xss-capraz.mjs */
import { boot, sleep } from './lib.mjs';
import { fakeCloudPreload } from './bulut-sahte.mjs';

const { b, p, errs } = await boot({ register: false, preload: fakeCloudPreload });
await p.setViewport({ width: 390, height: 844 }); p.setDefaultTimeout(20000); p.on('dialog', d => d.accept());
const results = []; const log = (n, ok, d) => { results.push(ok); console.log((ok ? 'OK   ' : 'FAIL ') + n + (d ? ' -> ' + d : '')); };
const fill = (id, v) => p.evaluate((id, v) => { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); }, id, v);
const PAY = n => `<img src=x onerror="window.__xss=(window.__xss||[]).concat('${n}')"><script>window.__xss=(window.__xss||[]).concat('s${n}')</script>`;
const close = () => p.evaluate(() => { try { if (!recoveryCodeBox.classList.contains('hidden')) { recoveryAckCheckbox.click(); recoveryContinueBtn.click(); } } catch (e) {} try { closeProfileModal(); } catch (e) {} try { finishVitaSpotlightTour(true); } catch (e) {} });
async function signup(acct, name, id) {
  await p.evaluate(a => { openAuthModal(); VitaAuthUI.showCloud(); VitaAuthUI.setAcct(a); VitaAuthUI.setMode('register'); }, acct);
  await fill('cloudInputFullName', name); await fill('cloudInputIdentifier', id); await fill('cloudInputPassword', 'parola123'); await fill('cloudInputPasswordConfirm', 'parola123');
  await p.evaluate(a => { if (a === 'doctor') cloudDoctorConsentCheckbox.checked = true; else cloudConsentCheckbox.checked = true; document.getElementById('cloudSubmitBtn').click(); }, acct);
  await sleep(1500); await close(); await sleep(300);
  return p.evaluate(() => activeUserId);
}
async function login(id) {
  await p.evaluate(() => { openAuthModal(); VitaAuthUI.showCloud(); VitaAuthUI.setMode('login'); });
  await fill('cloudInputIdentifier', id); await fill('cloudInputPassword', 'parola123');
  await p.evaluate(() => document.getElementById('cloudSubmitBtn').click()); await sleep(2000); await close(); await sleep(300);
}
const logout = async () => { await p.evaluate(() => handleLogout()); await sleep(500); };
const rpc = (fn, args) => p.evaluate(async (fn, args) => { const c = await VitaCloud.getClient(); const r = await c.rpc(fn, args); return { e: r.error && r.error.message, d: r.data }; }, fn, args);

/* Hesaplar: zararlı adlı doktor ve hasta, yönetici */
const drId = await signup('doctor', 'Dr. Kaya' + PAY('dradi'), 'dr_zarar');
await logout();
const ptId = await signup('patient', 'Hasta' + PAY('hastaadi'), 'hasta_zarar');
await rpc('feedback_submit', { p_kind: 'oneri', p_area: 'genel' + PAY('fbalan'), p_rating: 3, p_message: 'Mesaj' + PAY('fbmesaj'), p_app_version: 'v' + PAY('fbsurum') });
await logout();
// Girişsiz biri hata kaydı gönderir (gerçek sunucuda da girişsiz çağrılabilir)
await rpc('error_report', { p_items: [{ message: 'Hata' + PAY('hatamsg'), stack: 'at x' + PAY('hatastack'), source: 's' + PAY('hatakaynak'), kind: 'error', count: 1, at: new Date().toISOString(), view: 'v' + PAY('hatagorunum') }], p_device: 'cihaz' + PAY('hatacihaz'), p_version: 'v1', p_client: 'c' + PAY('hataistemci') });
// Paylaşılan barkod: başka kullanıcıdan gelen ürün adı (yönetici barkod sekmesi + hastada ürün bulma)
await p.evaluate((P) => {
  const now = new Date().toISOString();
  const row = (n, submitter, extra) => ({ barcode: '8690000000017', name_key: 'zararli urun', urun_adi: 'Zararlı Ürün' + P, marka: 'Marka' + P, form: 'Tablet', dozaj: '1' + P, kutu_adedi: 30, submitter, ai_verified: true, created_at: now, ...extra });
  localStorage.setItem('__fakeBarcodes', JSON.stringify([row(1, 'u1'), row(2, 'u2')]));
  localStorage.setItem('__fakeBarcodeReports', JSON.stringify([{ barcode: '8690000000017', name_key: 'zararli urun', reporter: 'u3', kind: 'wrong', created_at: now }]));
}, PAY('barkod'));

/* 1) Doktor (onaylı) hastaya erişim isteği gönderir → hasta Doktorum + bildirim merkezi */
await p.evaluate(id => { window.__verifiedDoctors = [id]; }, drId);
await login('dr_zarar');
const req = await rpc('request_patient_access', { p_identifier: 'hasta_zarar' });
await logout();
await login('hasta_zarar');
await p.evaluate(() => { try { VitaDoctors.open(); } catch (e) {} }); await sleep(1200);
await p.evaluate(() => { try { navigateToView('view-home'); } catch (e) {} const bell = document.querySelector('#vitaNotifyBell, [data-notify-bell], .vnc-bell'); if (bell) bell.click(); }); await sleep(800);
const pt = await p.evaluate(() => ({ xss: window.__xss || [], reqCard: (document.getElementById('doctorRequestsBox') || {}).textContent || '' }));
log('Doktor adı ve erişim isteği hastanın ekranında kod olarak çalışmaz', pt.xss.length === 0 && /Dr\. Kaya/.test(pt.reqCard), JSON.stringify({ xss: pt.xss, req: req.d && req.d.ok, card: pt.reqCard.slice(0, 80) }));
// Hasta barkodu okutur: paylaşılan ürün adı forma ve bildirim kutusuna gelir
await p.evaluate(async () => { try { openAddSupplementModal(); } catch (e) {} const i = document.getElementById('addSupBarcodeInput') || document.querySelector('#view-add-supplement input[inputmode="numeric"]'); if (i) { i.value = '8690000000017'; i.dispatchEvent(new Event('input', { bubbles: true })); } try { await handleAddSupBarcodeDecoded('8690000000017'); } catch (e) { window.__lkErr = String(e); } });
await sleep(1500);
const bc = await p.evaluate(() => ({ xss: window.__xss || [], box: (document.getElementById('addSupBarcodeFeedbackBox') || {}).textContent || '' }));
log('Başka kullanıcıdan gelen barkod ürün adı kod olarak çalışmaz', bc.xss.length === 0, JSON.stringify({ xss: bc.xss, box: bc.box.slice(0, 90) }));
await p.evaluate(() => { try { closeAddSupplementModal(); } catch (e) {} });
await logout();

/* 2) Yönetici panelinin bütün sekmeleri */
const adminId = await signup('patient', 'Yönetici', 'yonetici1');
await logout();
await p.evaluate(id => { window.__admins = [id]; }, adminId);
await login('yonetici1');
await p.evaluate(() => navigateToView('view-admin')); await sleep(800);
const tabs = await p.evaluate(() => [...document.querySelectorAll('[data-admin-tab]')].map(t => t.getAttribute('data-admin-tab')));
const seen = {};
for (const t of tabs) {
  await p.evaluate(t => document.querySelector(`[data-admin-tab="${t}"]`).click(), t); await sleep(900);
  // Kartlardaki "ayrıntı" düğmeleri de açılır (hata ayrıntısı vb.)
  await p.evaluate(() => document.querySelectorAll('#view-admin details').forEach(d => { d.open = true; }));
  await sleep(200);
  seen[t] = await p.evaluate(() => document.getElementById('view-admin').innerText.replace(/\s+/g, ' ').length);
}
const ad = await p.evaluate(() => ({ xss: window.__xss || [], text: document.getElementById('view-admin').innerText, tags: document.querySelectorAll('#view-admin img[src="x"], #view-admin script').length }));
log('Yönetici panelinin bütün sekmeleri açıldı', tabs.length >= 7, tabs.join(','));
log('Geri bildirim, hata kaydı, kullanıcı/doktor adı ve barkod adı YÖNETİCİDE kod olarak çalışmaz', ad.xss.length === 0 && ad.tags === 0, JSON.stringify({ xss: ad.xss, tags: ad.tags }));
await p.evaluate(() => document.querySelector('[data-admin-tab="feedback"]').click()); await sleep(700);
const fbText = await p.evaluate(() => document.getElementById('view-admin').innerText);
await p.evaluate(() => document.querySelector('[data-admin-tab="errors"]').click()); await sleep(700);
const errText = await p.evaluate(() => { document.querySelectorAll('#view-admin details').forEach(d => { d.open = true; }); return document.getElementById('view-admin').innerText; });
log('Zararlı içerik yöneticide düz metin olarak görünür (veri kaybolmaz)', /onerror/.test(fbText) && /onerror/.test(errText), JSON.stringify({ fb: /onerror/.test(fbText), err: /onerror/.test(errText) }));

const real = errs.filter(e => !/Failed to load resource/.test(e));
log('Sayfa hatası yok', real.length === 0, real.slice(0, 3).join(' | '));
console.log(`ÖZET ${results.filter(Boolean).length}/${results.length}`);
await b.close();

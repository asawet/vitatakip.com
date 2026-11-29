/* İstemci hata kaydı (js/hata-kaydi.js) → error_report → Yönetici Paneli > Hatalar. Sahte bulutla.
   Gerçek kurallar: supabase/migrations/20261129160000_hata_kaydi.sql (SQL davranış testi oturumda: oturumsuz gönderim,
   tablo / liste 42501, birleştirme ve sayma, kişi sayısı, çağrı başına 10, bozuk sayı, düzeltildi → yeniden açılma, push).
   Bu test BİLEREK hata üretir; sayfa hatası denetimi yalnız beklenmeyen hataları sayar.
   Çalıştırma: VT_PORT=8090 node tests/hata-kaydi.mjs */
import { boot, sleep } from './lib.mjs';
import { fakeCloudPreload } from './bulut-sahte.mjs';

const { b, p, errs } = await boot({ register: false, preload: fakeCloudPreload });
await p.setViewport({ width: 390, height: 844 }); p.setDefaultTimeout(20000); p.on('dialog', d => d.accept());
const results = []; const log = (n, ok, d) => { results.push(ok); console.log((ok ? 'OK   ' : 'FAIL ') + n + (d ? ' -> ' + d : '')); };
const fill = (id, v) => p.evaluate((id, v) => { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); }, id, v);
const close = () => p.evaluate(() => { try { closeProfileModal(); } catch (e) {} try { finishVitaSpotlightTour(true); } catch (e) {} });
async function signup(name, id, pass) {
  await p.evaluate(() => { openAuthModal(); VitaAuthUI.showCloud(); VitaAuthUI.setAcct('patient'); VitaAuthUI.setMode('register'); });
  await fill('cloudInputFullName', name); await fill('cloudInputIdentifier', id); await fill('cloudInputPassword', pass); await fill('cloudInputPasswordConfirm', pass);
  await p.evaluate(() => { cloudConsentCheckbox.checked = true; document.getElementById('cloudSubmitBtn').click(); });
  await sleep(1500); await p.evaluate(() => { try { if (!document.getElementById('recoveryCodeBox').classList.contains('hidden')) { recoveryAckCheckbox.click(); recoveryContinueBtn.click(); } } catch (e) {} }); await sleep(500); await close(); return p.evaluate(() => activeUserId);
}
async function login(id, pass) {
  await p.evaluate(() => { openAuthModal(); VitaAuthUI.showCloud(); VitaAuthUI.setMode('login'); });
  await fill('cloudInputIdentifier', id); await fill('cloudInputPassword', pass);
  await p.evaluate(() => document.getElementById('cloudSubmitBtn').click()); await sleep(2000); await close();
}
const logout = async () => { await p.evaluate(() => handleLogout()); await sleep(400); };
const pending = () => p.evaluate(() => VitaErrorLog.pending());

/* 1) Oturum açmadan: gerçek hata + Promise hatası + kayıp dosya yakalanır; eklenti / ağ hataları elenir */
await p.evaluate(() => {
  // Sitenin kendi kökeninden (index.html içindeki satır içi kod gibi) iki kez aynı hata → birleşir
  window.__hataUret = () => { const s = document.createElement('script'); s.textContent = 'function vitaTestHata(){ vitaOlmayanFonksiyon(); } setTimeout(vitaTestHata, 0);'; document.body.appendChild(s); s.remove(); };
  __hataUret(); setTimeout(__hataUret, 20);
  const r = document.createElement('script'); r.textContent = "Promise.reject(new Error('Deneme reddi: ali@ornek.com barkod 8699514010050 kimlik 11111111-2222-4333-8444-555555555555'));"; document.body.appendChild(r);
  window.dispatchEvent(new ErrorEvent('error', { message: 'Eklenti hatası', filename: 'chrome-extension://abc/content.js', lineno: 1 }));
  const f = document.createElement('script'); f.textContent = "Promise.reject(new TypeError('Failed to fetch'));"; document.body.appendChild(f);
  const s = document.createElement('script'); s.src = 'js/yok-boyle-dosya.js'; document.head.appendChild(s);
});
await sleep(1200);
const q1 = await pending();
const undef = q1.find(q => /vitaOlmayanFonksiyon/.test(q.message));
const rej = q1.find(q => /Deneme reddi/.test(q.message));
log('Sayfa hatası yakalanır; dosya:satır ve yığın izi var; aynı hata birleşir (2 kez)', undef && undef.count === 2 && /^(index\.html|satır içi kod):\d+:\d+$/.test(undef.source) && undef.stack.length > 0 && undef.kind === 'error', JSON.stringify(undef || q1).slice(0, 200));
log('Promise hatası yakalanır; e-posta, barkod ve kimlik maskelenir', rej && rej.kind === 'rejection' && !/ali@ornek|8699514010050|11111111-2222/.test(rej.message + rej.stack) && /<e-posta>/.test(rej.message) && /<sayı>/.test(rej.message) && /<id>/.test(rej.message), rej && rej.message);
log('Bizim dosyamız yüklenemezse kaydedilir', q1.some(q => q.message === 'Dosya yüklenemedi: js/yok-boyle-dosya.js'), JSON.stringify(q1.map(q => q.message)));
log('Tarayıcı eklentisi ve ağ kesintisi hataları kaydedilmez', !q1.some(q => /Eklenti hatası|Failed to fetch/.test(q.message)), q1.length + ' kayıt');
await p.evaluate(() => VitaErrorLog.flush()); await sleep(600);
const db1 = await p.evaluate(() => JSON.parse(localStorage.getItem('__fakeErrors') || '[]'));
const rep1 = await p.evaluate(() => (window.__errorReports || [])[0] || {});
log('Oturumsuz da sunucuya gider; kuyruk boşalır; cihaz özeti ve sürüm eklenir', db1.length >= 3 && (await pending()).length === 0 && /^(Windows|Linux|macOS|Android|iOS)/.test(rep1.p_device) && /^[a-z0-9]{6,}$/.test(rep1.p_version) && rep1.p_client.length > 5, JSON.stringify({ n: db1.length, dev: rep1.p_device, v: rep1.p_version }));

/* 2) Gönderilemezse kuyruk cihazda bekler, sonra gider */
await p.setOfflineMode(true);
await p.evaluate(() => VitaErrorLog.report(new Error('Çevrimdışıyken elle bildirilen hata'), 'test')); await p.evaluate(() => VitaErrorLog.flush()); await sleep(300);
const held = (await pending()).length;
const stored = await p.evaluate(() => JSON.parse(localStorage.getItem('vita_err_queue') || '[]').length);
await p.setOfflineMode(false); await p.evaluate(() => VitaErrorLog.flush()); await sleep(600);
log('Çevrimdışıyken kuyrukta (cihazda) bekler; bağlantı gelince gönderilir', held === 1 && stored === 1 && (await pending()).length === 0 && (await p.evaluate(() => JSON.parse(localStorage.getItem('__fakeErrors')).some(e => /Çevrimdışıyken/.test(e.message)))), JSON.stringify({ held, stored }));

/* 3) Yönetici: Hatalar sekmesi, rozet, Özet, ayrıntı, durum; düzeltilen hata yeniden görülünce açılır */
const admin = await signup('Yonetici Kisi', 'yonetici1', 'yonetim1'); await logout();
await p.evaluate(a => { window.__admins = [a]; const e = JSON.parse(localStorage.getItem('__fakeErrors')); const x = e.find(r => /Dosya yüklenemedi/.test(r.message)); x.message = '<img src=x onerror="window.__xss=1"> ' + x.message; localStorage.setItem('__fakeErrors', JSON.stringify(e)); }, admin);
await login('yonetici1', 'yonetim1');
await p.evaluate(() => navigateToView('view-admin')); await sleep(1200);
const open0 = await p.evaluate(() => JSON.parse(localStorage.getItem('__fakeErrors')).filter(e => e.status === 'open').length);
const a1 = await p.evaluate(() => ({ badge: document.getElementById('vadTabBadgeErrors').textContent, todo: document.getElementById('vadTodo').textContent }));
log('Yönetici: Hatalar sekmesinde açık hata rozeti; Özet\'te "N açık uygulama hatası"', a1.badge === String(open0) && new RegExp(open0 + ' açık uygulama hatası').test(a1.todo), JSON.stringify(a1));
await p.evaluate(() => VitaAdmin.setTab('errors')); await sleep(300);
const a2 = await p.evaluate(() => { const c = [...document.querySelectorAll('#vadErrorList .vad-err')].find(x => /vitaOlmayanFonksiyon/.test(x.textContent)); return { text: c ? c.innerText.replace(/\s+/g, ' ') : '', stack: !!(c && c.querySelector('details pre')), xss: window.__xss || 0, imgs: document.querySelectorAll('#vadErrorList img').length }; });
log('Kartta hata, dosya:satır, "2 kez · 1 kişi", cihaz, sürüm ve yığın izi', /vitaOlmayanFonksiyon/.test(a2.text) && /satır içi kod:\d+:\d+/.test(a2.text) && /2 kez · 1 kişi/.test(a2.text) && /Sürüm/.test(a2.text) && a2.stack, a2.text.slice(0, 220));
log('Hata metni HTML olarak çalıştırılmaz', a2.xss === 0 && a2.imgs === 0);
const idU = await p.evaluate(() => JSON.parse(localStorage.getItem('__fakeErrors')).find(e => /vitaOlmayanFonksiyon/.test(e.message)).id);
await p.evaluate(id => document.querySelector(`[data-admin-err="${id}|fixed"]`).click(), idU); await sleep(500);
const a3 = await p.evaluate(id => ({ st: JSON.parse(localStorage.getItem('__fakeErrors')).find(e => e.id === id).status, inOpen: !!document.querySelector(`[data-admin-err^="${id}|"]`) }), idU);
log('"Düzeltildi": durum kaydedilir, Açık listeden çıkar', a3.st === 'fixed' && !a3.inOpen, JSON.stringify(a3));
await p.evaluate(() => { const s = document.createElement('script'); s.textContent = 'function vitaTestHata(){ vitaOlmayanFonksiyon(); } setTimeout(vitaTestHata, 0);'; document.body.appendChild(s); }); await sleep(300); await p.evaluate(() => VitaErrorLog.flush()); await sleep(500);
await p.evaluate(() => VitaAdmin.refresh()); await sleep(900);
const a4 = await p.evaluate(id => { const c = document.querySelector(`[data-admin-err="${id}|fixed"]`); return { open: !!c, text: c ? c.closest('.vad-err').innerText : '', st: JSON.parse(localStorage.getItem('__fakeErrors')).find(e => e.id === id).status }; }, idU);
log('Düzeltilen hata yeniden görülünce kendiliğinden açılır ("yeniden görüldü")', a4.open && a4.st === 'open' && /yeniden görüldü/.test(a4.text), JSON.stringify({ open: a4.open, st: a4.st }));
const idR = await p.evaluate(() => JSON.parse(localStorage.getItem('__fakeErrors')).find(e => /Deneme reddi/.test(e.message)).id);
await p.evaluate(id => document.querySelector(`[data-admin-err="${id}|ignored"]`).click(), idR); await sleep(400);
await p.evaluate(() => document.querySelector('[data-admin-errfilter="all"]').click()); await sleep(200);
const a5 = await p.evaluate(id => !!document.querySelector(`[data-admin-err="${id}|open"]`), idR);
log('"Yoksay" ve "Tümü" filtresi: yoksayılan hata "Yeniden aç" ile görünür', a5);

/* 4) Yönetici olmayan liste ve durum değiştiremez */
await logout(); await signup('Pelin Hasta', 'pelin', 'hasta11');
const deny = await p.evaluate(async () => { const c = await VitaCloud.getClient(); return [(await c.rpc('admin_errors_list', {})).error?.code, (await c.rpc('admin_errors_set_status', { p_id: 'x', p_status: 'fixed' })).error?.code].join(','); });
log('Yönetici olmayan: liste ve durum değişikliği reddedilir (42501)', deny === '42501,42501', deny);

const unexpected = errs.filter(e => !/vitaOlmayanFonksiyon|Deneme reddi|Failed to fetch|yok-boyle-dosya|Eklenti hatası|404/.test(e));
log('Bilerek üretilenler dışında sayfa hatası yok', unexpected.length === 0, unexpected.slice(0, 3).join(' | '));
console.log(`ÖZET ${results.filter(Boolean).length}/${results.length}`);
await b.close();

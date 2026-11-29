/* Sunum rehberi (js/sunum-rehberi.js), sahte bulutla:
   - Yalnız ilgili hesapta görünür: sıradan hasta → yok; demo_rehber=hasta2 → "hasta2"; kayıt bilgisine "yonetici" yazan
     hasta → yok (yönetici rehberi yalnız profiles.is_admin); yönetici → "yonetici"; çıkışta kart kalkar
   - Kart: küçük düğmeyle başlar; notlar kapalı başlar (projeksiyon), açılır; küçültülür
   - Yönetici rehberinin her adımı doğru ekranı açar ve vurgular; sayfa hatası yok
   Gerçek demo hesaplarla gezinti: tests/manuel/demo-hesaplar.mjs. Çalıştırma: VT_PORT=8090 node tests/sunum-rehberi.mjs */
import { boot, sleep } from './lib.mjs';
import { fakeCloudPreload } from './bulut-sahte.mjs';

const { b, p, errs } = await boot({ register: false, preload: fakeCloudPreload });
await p.setViewport({ width: 390, height: 844 }); p.setDefaultTimeout(20000); p.on('dialog', d => d.accept());
const results = []; const log = (n, ok, d) => { results.push(ok); console.log((ok ? 'OK   ' : 'FAIL ') + n + (d ? ' -> ' + d : '')); };
const fill = (id, v) => p.evaluate((id, v) => { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); }, id, v);
const close = () => p.evaluate(() => { try { if (!recoveryCodeBox.classList.contains('hidden')) { recoveryAckCheckbox.click(); recoveryContinueBtn.click(); } } catch (e) {} try { closeProfileModal(); } catch (e) {} try { finishVitaSpotlightTour(true); } catch (e) {} });
async function signup(name, id) {
  await p.evaluate(() => { openAuthModal(); VitaAuthUI.showCloud(); VitaAuthUI.setAcct('patient'); VitaAuthUI.setMode('register'); });
  await fill('cloudInputFullName', name); await fill('cloudInputIdentifier', id); await fill('cloudInputPassword', 'parola123'); await fill('cloudInputPasswordConfirm', 'parola123');
  await p.evaluate(() => { cloudConsentCheckbox.checked = true; document.getElementById('cloudSubmitBtn').click(); }); await sleep(1500); await close(); await sleep(400);
  return p.evaluate(() => activeUserId);
}
async function login(id) {
  await p.evaluate(() => { openAuthModal(); VitaAuthUI.showCloud(); VitaAuthUI.setMode('login'); });
  await fill('cloudInputIdentifier', id); await fill('cloudInputPassword', 'parola123');
  await p.evaluate(() => document.getElementById('cloudSubmitBtn').click()); await sleep(2000); await close(); await sleep(400);
}
const logout = async () => { await p.evaluate(() => handleLogout()); await sleep(600); };
// Kayıt bilgisine demo_rehber yazarak hesap açar (gerçekte tests/manuel/demo-hesaplar.mjs aynı alanı kullanır)
const rawSignup = (id, meta) => p.evaluate(async (id, meta) => { const c = await VitaCloud.getClient(); await c.auth.signUp({ email: id + '@hesap.vitatakip.com.tr', password: 'parola123', options: { data: { full_name: 'Demo ' + id, username: id, ...meta } } }); await c.auth.signOut(); }, id, meta);
const st = () => p.evaluate(async () => { await VitaSunum._detect(); return { key: VitaSunum.current(), card: !!document.getElementById('vitaSunumCard'), pill: !!document.querySelector('#vitaSunumCard .vsr-pill'), drawer: !document.getElementById('drawer-nav-sunum').classList.contains('hidden') }; });

/* 1) Sıradan hasta: rehber yok */
await signup('Sıradan Hasta', 'siradan');
const s1 = await st();
log('Sıradan hastada sunum rehberi görünmez (kart ve menü düğmesi yok)', !s1.key && !s1.card && !s1.drawer, JSON.stringify(s1));
await logout();

/* 2) Demo hasta 2 ve kayıt bilgisine "yonetici" yazan hasta */
await rawSignup('demo_x2', { demo_rehber: 'hasta2' });
await rawSignup('sahte_yon', { demo_rehber: 'yonetici' });
await login('demo_x2');
const s2 = await st();
log('demo_rehber=hasta2 hesabında yalnız "hasta2" rehberi; küçük düğmeyle başlar', s2.key === 'hasta2' && s2.pill && s2.drawer, JSON.stringify(s2));
await p.evaluate(() => document.querySelector('#vitaSunumCard .vsr-pill').click()); await sleep(300);
const c1 = await p.evaluate(() => ({ title: document.querySelector('.vsr-title')?.textContent, notes: !!document.querySelector('.vsr-notes'), who: document.querySelector('.vsr-who')?.textContent }));
await p.evaluate(() => document.querySelector('.vsr-notes-btn').click()); await sleep(150);
const c2 = await p.evaluate(() => document.querySelectorAll('.vsr-notes li').length);
await p.evaluate(() => document.querySelector('.vsr-x').click()); await sleep(150);
const c3 = await p.evaluate(() => !!document.querySelector('#vitaSunumCard .vsr-pill') && !document.querySelector('.vsr-title'));
log('Kart açılır; konuşma notları KAPALI başlar, "Notlarım" ile açılır, "–" ile küçülür', /İlaçlarım/.test(c1.title || '') && !c1.notes && c2 >= 2 && c3, JSON.stringify({ ...c1, notlar: c2, kucuk: c3 }));
await logout();
const s2b = await st();
log('Çıkış yapınca kart kalkar', !s2b.card && !s2b.key, JSON.stringify(s2b));
await login('sahte_yon');
const s3 = await st();
log('Kayıt bilgisine "yonetici" yazmak yönetici rehberini açmaz', !s3.key && !s3.card, JSON.stringify(s3));
await logout();

/* 3) Yönetici: boş uygulama rehberi */
const adminId = await signup('Abdulsamet Kılıç', 'yonetici_s');
await logout();
await p.evaluate(id => { window.__admins = [id]; }, adminId);
await login('yonetici_s');
const s4 = await st();
log('Yönetici hesabında "yonetici" rehberi', s4.key === 'yonetici' && s4.pill, JSON.stringify(s4));
const expect = ['view-home', 'view-settings', null, null, 'view-admin', 'view-home'];
const rows = [];
for (let i = 0; i < expect.length; i++) {
  await p.evaluate(i => VitaSunum.go(i), i); await sleep(1700);
  rows.push(await p.evaluate(() => ({ t: document.querySelector('.vsr-title')?.textContent, v: state.activeTab, hl: document.querySelectorAll('.vsr-hl').length,
    onb: (() => { const m = document.getElementById('onboardingModal'); return !!m && !m.classList.contains('hidden') && m.getClientRects().length > 0; })(),
    sup: (() => { const v = document.getElementById('view-add-supplement'); return !!v && !v.classList.contains('hidden'); })() })));
  await p.evaluate(() => { try { closeOnboardingModal(); } catch (e) {} });
}
log('Yönetici rehberi 6 adım; her adım doğru ekranı açar', rows.length === 6 && rows.every((r, i) => !expect[i] || r.v === expect[i]), JSON.stringify(rows.map(r => r.v)));
log('"İlk adımlar" kılavuz penceresini, "Takviye eklemek" takviye sayfasını açar', rows[2].onb && rows[3].sup, JSON.stringify({ onb: rows[2].onb, sup: rows[3].sup }));
log('Ekranda bulunan hedefler vurgulanır (yönetici paneli: Doktorlar sekmesi)', rows[0].hl > 0 && rows[3].hl > 0 && rows[4].hl > 0, JSON.stringify(rows.map(r => r.hl)));
await p.evaluate(() => document.querySelector('.vsr-row .vsr-btn:last-child').click()); await sleep(300);
log('"Bitti" kartı küçültür ve başa döner', await p.evaluate(() => !!document.querySelector('#vitaSunumCard .vsr-pill') && VitaSunum.step() === 0));
await p.evaluate(() => window.print = () => {});
log('Yazdırırken kart gizlenir (print CSS)', await p.evaluate(() => [...document.styleSheets].some(s => { try { return [...s.cssRules].some(r => r.media && /print/.test(r.media.mediaText) && /\.vsr/.test(r.cssText)); } catch (e) { return false; } })));

const real = errs.filter(e => !/Failed to load resource/.test(e));
log('Sayfa hatası / güvenlik kuralı engeli yok', real.length === 0, real.slice(0, 3).join(' | '));
console.log(`ÖZET ${results.filter(Boolean).length}/${results.length}`);
await b.close();

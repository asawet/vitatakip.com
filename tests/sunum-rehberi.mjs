/* Hesaba özel rehber kartı (js/sunum-rehberi.js), sahte bulutla:
   - Kim ne görür: sıradan hasta → yok; demo_rehber=hasta2 → "Vaka: Mehmet"; kayıt bilgisine "yonetici"/"doktor" yazan
     hasta → yok; yönetici → "Uygulama Tanıtımı"; HER doktor (onaysız da) → "Doktor Rehberi"; çıkışta kart kalkar
   - Kart: ilk girişte açık, sonra küçük düğme (sol alt); notlar kapalı başlar, açılır; küçültülür; "Bitti"
   - Uygulama Tanıtımı ve Doktor Rehberi'nin her adımı doğru ekranı açar; adımlar arası açık pencereler kapanır
   Demo hastaların vaka rehberleri gerçek veriyle: tests/manuel/sunum-gez.mjs. Çalıştırma: VT_PORT=8090 node tests/sunum-rehberi.mjs */
import { boot, sleep } from './lib.mjs';
import { fakeCloudPreload } from './bulut-sahte.mjs';

const { b, p, errs } = await boot({ register: false, preload: fakeCloudPreload });
await p.setViewport({ width: 390, height: 844 }); p.setDefaultTimeout(20000); p.on('dialog', d => d.accept());
await p.evaluate(() => localStorage.removeItem('vitatakip_rehber_otomatik')); // ilk girişte otomatik açılmayı da sınar
const results = []; const log = (n, ok, d) => { results.push(ok); console.log((ok ? 'OK   ' : 'FAIL ') + n + (d ? ' -> ' + d : '')); };
const fill = (id, v) => p.evaluate((id, v) => { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); }, id, v);
const close = () => p.evaluate(() => { try { if (!recoveryCodeBox.classList.contains('hidden')) { recoveryAckCheckbox.click(); recoveryContinueBtn.click(); } } catch (e) {} try { closeProfileModal(); } catch (e) {} try { finishVitaSpotlightTour(true); } catch (e) {} });
async function signup(name, id, acct = 'patient') {
  await p.evaluate(a => { openAuthModal(); VitaAuthUI.showCloud(); VitaAuthUI.setAcct(a); VitaAuthUI.setMode('register'); }, acct);
  await fill('cloudInputFullName', name); await fill('cloudInputIdentifier', id); await fill('cloudInputPassword', 'parola123'); await fill('cloudInputPasswordConfirm', 'parola123');
  await p.evaluate(a => { if (a === 'doctor') cloudDoctorConsentCheckbox.checked = true; else cloudConsentCheckbox.checked = true; document.getElementById('cloudSubmitBtn').click(); }, acct); await sleep(1500); await close(); await sleep(400);
  return p.evaluate(() => activeUserId);
}
async function login(id) {
  await p.evaluate(() => { openAuthModal(); VitaAuthUI.showCloud(); VitaAuthUI.setMode('login'); });
  await fill('cloudInputIdentifier', id); await fill('cloudInputPassword', 'parola123');
  await p.evaluate(() => document.getElementById('cloudSubmitBtn').click()); await sleep(2000); await close(); await sleep(400);
}
const logout = async () => { await p.evaluate(() => handleLogout()); await sleep(600); };
const rawSignup = (id, meta) => p.evaluate(async (id, meta) => { const c = await VitaCloud.getClient(); await c.auth.signUp({ email: id + '@hesap.vitatakip.com.tr', password: 'parola123', options: { data: { full_name: 'Demo ' + id, username: id, ...meta } } }); await c.auth.signOut(); }, id, meta);
const st = () => p.evaluate(async () => { await VitaSunum._detect(); const pill = document.querySelector('#vitaSunumCard .vsr-pill'); return { key: VitaSunum.current(), card: !!document.getElementById('vitaSunumCard'), pill: !!pill, pillText: pill ? pill.textContent.trim() : '', full: !!document.querySelector('#vitaSunumCard .vsr-title'), drawer: !document.getElementById('drawer-nav-sunum').classList.contains('hidden'), drawerLabel: (document.getElementById('drawer-nav-sunum-label') || {}).textContent }; });
async function walk(expectViews) {
  const rows = [];
  for (let i = 0; i < expectViews.length; i++) {
    await p.evaluate(i => VitaSunum.go(i), i); await sleep(1700);
    rows.push(await p.evaluate(() => ({ t: document.querySelector('.vsr-title')?.textContent, v: state.activeTab, hl: document.querySelectorAll('.vsr-hl').length,
      onb: (() => { const m = document.getElementById('onboardingModal'); return !!m && !m.classList.contains('hidden') && m.getClientRects().length > 0; })(),
      img: (() => { const o = document.querySelector('.vita-visual-overlay'); return !!o && !o.hidden; })() })));
  }
  return rows;
}

/* 1) Sıradan hasta ve sahte kayıt bilgileri */
await signup('Sıradan Hasta', 'siradan');
const s1 = await st();
log('Sıradan hastada rehber görünmez (kart ve menü düğmesi yok)', !s1.key && !s1.card && !s1.drawer, JSON.stringify(s1));
await logout();
await rawSignup('demo_x2', { demo_rehber: 'hasta2' });
await rawSignup('sahte_yon', { demo_rehber: 'yonetici' });
await rawSignup('sahte_dr', { demo_rehber: 'doktor' });
for (const id of ['sahte_yon', 'sahte_dr']) {
  await login(id); const s = await st();
  log(`Hasta kayıt bilgisine "${id === 'sahte_yon' ? 'yonetici' : 'doktor'}" yazarak tanıtım/doktor rehberi açamaz`, !s.key && !s.card, JSON.stringify(s));
  await logout();
}

/* 2) Demo hasta: Vaka rehberi */
await login('demo_x2');
const s2 = await st();
log('Demo hasta 2: "Vaka: Mehmet" rehberi; ilk girişte kart açık; yan menüde aynı ad', s2.key === 'hasta2' && s2.full && s2.drawerLabel === 'Vaka: Mehmet', JSON.stringify(s2));
const c1 = await p.evaluate(() => ({ title: document.querySelector('.vsr-title')?.textContent, notes: !!document.querySelector('.vsr-notes'), btn: document.querySelector('.vsr-notes-btn')?.textContent }));
await p.evaluate(() => document.querySelector('.vsr-notes-btn').click()); await sleep(150);
const c2 = await p.evaluate(() => document.querySelectorAll('.vsr-notes li').length);
await p.evaluate(() => document.querySelector('.vsr-x').click()); await sleep(150);
const c3 = await p.evaluate(() => { const pl = document.querySelector('#vitaSunumCard .vsr-pill'); const r = pl && pl.getBoundingClientRect(); return { pill: !!pl, left: r ? r.x < innerWidth / 2 : false, text: pl ? pl.textContent.trim() : '' }; });
log('Vaka kartı: notlar KAPALI başlar ("Notlarım"), açılır; "–" ile sol altta "Vaka: Mehmet 1/7" düğmesi', /Vaka: Mehmet/.test(c1.title || '') && !c1.notes && /Notlarım/.test(c1.btn) && c2 >= 3 && c3.pill && c3.left && /Vaka: Mehmet 1\/7/.test(c3.text), JSON.stringify({ ...c1, notlar: c2, ...c3 }));
await logout();
const s2b = await st();
log('Çıkış yapınca kart kalkar', !s2b.card && !s2b.key, JSON.stringify(s2b));
await login('demo_x2');
const s2c = await st();
log('Sonraki girişte kart kapalı, küçük düğme', s2c.pill && !s2c.full, JSON.stringify(s2c));
await logout();

/* 3) Doktor Rehberi: HER doktor (önce onaysız) */
const drId = await signup('Dr. Deneme Kaya', 'dr_deneme', 'doctor');
const s3 = await st();
log('Onaysız doktorda da "Doktor Rehberi" (kalıcı özellik; demo hesabı gerekmez)', s3.key === 'doktor' && s3.full && s3.drawerLabel === 'Doktor Rehberi', JSON.stringify(s3));
const drNotes = await p.evaluate(() => document.querySelector('.vsr-notes-btn')?.textContent || '');
log('Doktor rehberinde not düğmesinin adı "Ayrıntı"', /Ayrıntı/.test(drNotes), drNotes);
await logout();
// Onaylı doktor + izin veren hasta: hasta kayıtları adımı
await p.evaluate(id => { window.__verifiedDoctors = [id]; }, drId);
const code = await p.evaluate(() => { const u = Object.values(JSON.parse(localStorage.getItem('__fakeUsers') || '{}')).find(x => x.meta && x.meta.username === 'dr_deneme'); return u && u.doctorCode; });
await login('siradan');
if (code) await p.evaluate(async c => { const cl = await VitaCloud.getClient(); await cl.rpc('grant_doctor_access', { p_code: c }); }, code);
await logout();
await login('dr_deneme');
const drRows = await walk(['view-doctor', 'view-doctor', 'view-doctor', 'view-doctor', 'view-doctor', 'view-doctor', 'view-doctor', 'view-settings']);
log('Doktor Rehberi 8 adım; her adım doğru ekranı açar', drRows.length === 8 && drRows.every((r, i) => r.v === ['view-doctor', 'view-doctor', 'view-doctor', 'view-doctor', 'view-doctor', 'view-doctor', 'view-doctor', 'view-settings'][i]), JSON.stringify(drRows.map(r => r.v)));
const det = await p.evaluate(() => { VitaSunum.go(5); return new Promise(r => setTimeout(() => r({ active: !!document.querySelector('#vdpPatientList .vdp-patient.is-active'), hl: document.querySelectorAll('.vsr-hl').length }), 1800)); });
log('"Hastanın kayıtları" adımı ilk hastayı açar ve kayıtları vurgular', (det.active || !code) && det.hl > 0, JSON.stringify({ ...det, kod: Boolean(code) }));
await logout();

/* 4) Yönetici: Uygulama Tanıtımı */
const adminId = await signup('Abdulsamet Kılıç', 'yonetici_s');
await logout();
await p.evaluate(id => { window.__admins = [id]; }, adminId);
await login('yonetici_s');
const s4 = await st();
log('Yönetici hesabında "Uygulama Tanıtımı" (ilk girişte açık)', s4.key === 'tanitim' && s4.full && s4.drawerLabel === 'Uygulama Tanıtımı', JSON.stringify(s4));
const expect = ['view-home', 'view-home', 'view-add-supplement', 'view-add-medication', 'view-home', 'view-labs', 'view-labs', 'view-neyim', 'view-neyim', 'view-clinical-results', 'view-report', 'view-settings', 'view-admin'];
const rows = await walk(expect);
log('Uygulama Tanıtımı 13 adım; her adım doğru ekranı açar', rows.length === 13 && rows.every((r, i) => r.v === expect[i]), JSON.stringify(rows.map(r => r.v)));
log('"Görsel örnekler" adımı örnek fotoğrafı açar; sonraki adımda kapanır', rows[8].img && !rows[9].img, JSON.stringify({ g: rows[8].img, sonra: rows[9].img }));
log('Elle giriş adımı elle giriş bölümünü açar; e-Nabız ve takviye ekleme hedefleri vurgulanır', rows[5].hl > 0 && rows[6].hl > 0 && rows[2].hl > 0, JSON.stringify(rows.map(r => r.hl)));
await p.evaluate(() => document.querySelector('.vsr-row .vsr-btn:last-child').click()); await sleep(300);
log('"Bitti" kartı küçültür ve başa döner', await p.evaluate(() => !!document.querySelector('#vitaSunumCard .vsr-pill') && VitaSunum.step() === 0));
log('Yazdırırken kart gizlenir (print CSS)', await p.evaluate(() => [...document.styleSheets].some(s => { try { return [...s.cssRules].some(r => r.media && /print/.test(r.media.mediaText) && /\.vsr/.test(r.cssText)); } catch (e) { return false; } })));

const real = errs.filter(e => !/Failed to load resource/.test(e));
log('Sayfa hatası / güvenlik kuralı engeli yok', real.length === 0, real.slice(0, 3).join(' | '));
console.log(`ÖZET ${results.filter(Boolean).length}/${results.length}`);
await b.close();

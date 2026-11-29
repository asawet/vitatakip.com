/* Bildirim denetimi (sahte bulut): her olay için alıcı tarafta
     (a) uygulama içi işaret (rozet / bildirim kutusu) çıkıyor mu,
     (b) telefonun bildirim çubuğuna SİSTEM bildirimi (servis çalışanı showNotification) düşüyor mu.
   Olaylar: hasta ilaç saati · doktordan not / yanıt · doktordan erişim isteği · doktorun yönetici onayı ·
   hastanın yanıtı (doktora) · hastanın isteği kabul etmesi (doktora) · onay bekleyen doktor (yöneticiye).
   "SORUN" satırı eksik bildirimi gösterir; herhangi biri varsa çıkış kodu 1 (2026-11-29: 21/21).
   Çalıştırma: VT_PORT=8090 node tests/bildirim-denetimi.mjs */
import { boot, sleep } from './lib.mjs';
import { fakeCloudPreload } from './bulut-sahte.mjs';

const { b, p, errs } = await boot({ register: false, preload: fakeCloudPreload });
await p.evaluateOnNewDocument(() => {
  window.__notifs = []; window.__toasts = [];
  function FakeNotification(t, o) { window.__notifs.push({ t, body: o && o.body, via: 'ctor' }); }
  Object.defineProperty(FakeNotification, 'permission', { get: () => 'granted' });
  FakeNotification.requestPermission = async () => 'granted';
  window.Notification = FakeNotification;
  if (navigator.serviceWorker) navigator.serviceWorker.getRegistration = async () => ({ showNotification: async (t, o) => { window.__notifs.push({ t, body: o && o.body, via: 'sw' }); } });
  document.addEventListener('DOMContentLoaded', () => {
    const wrap = () => { if (typeof window.showToast === 'function' && !window.showToast.__spy) { const o = window.showToast; window.showToast = function (t, m) { window.__toasts.push(String(t) + ': ' + String(m)); return o.apply(this, arguments); }; window.showToast.__spy = true; } };
    setInterval(wrap, 50);
  });
});
await p.reload({ waitUntil: 'networkidle2' }); await sleep(1200);
await p.setViewport({ width: 390, height: 844 });
p.setDefaultTimeout(20000);
p.on('dialog', d => d.accept());
const rows = [];
const log = (n, ok, d) => { rows.push({ n, ok }); console.log((ok ? 'VAR   ' : 'SORUN ') + n + (d ? ' -> ' + d : '')); };
const fill = (id, v) => p.evaluate((id, v) => { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); }, id, v);
const close = () => p.evaluate(() => { try { closeProfileModal(); } catch (e) {} try { finishVitaSpotlightTour(true); } catch (e) {} try { VitaMigrate.close(); } catch (e) {} });
async function signup(acct, name, id, pass) {
  await p.evaluate(a => { openAuthModal(); VitaAuthUI.showCloud(); VitaAuthUI.setAcct(a); VitaAuthUI.setMode('register'); }, acct);
  await fill('cloudInputFullName', name); await fill('cloudInputIdentifier', id); await fill('cloudInputPassword', pass); await fill('cloudInputPasswordConfirm', pass);
  await p.evaluate(a => { if (a === 'doctor') cloudDoctorConsentCheckbox.checked = true; else cloudConsentCheckbox.checked = true; document.getElementById('cloudSubmitBtn').click(); }, acct);
  await sleep(1500); await close(); return p.evaluate(() => activeUserId);
}
async function login(id, pass) {
  await p.evaluate(() => { openAuthModal(); VitaAuthUI.showCloud(); VitaAuthUI.setMode('login'); });
  await fill('cloudInputIdentifier', id); await fill('cloudInputPassword', pass);
  await p.evaluate(() => document.getElementById('cloudSubmitBtn').click()); await sleep(2000); await close();
}
const logout = async () => { await p.evaluate(() => handleLogout()); await sleep(400); };
const reset = () => p.evaluate(() => { window.__notifs.length = 0; window.__toasts.length = 0; });
const seen = () => p.evaluate(() => ({ sys: window.__notifs.map(n => n.t), toast: window.__toasts.slice() }));
const sysOk = s => s.sys.length > 0;

/* Hesaplar: yönetici, doktor (henüz onaysız), hasta */
const admin = await signup('patient', 'Yonetici Kisi', 'yonetici1', 'yonetim1'); await logout();
await p.evaluate(a => { window.__admins = [a]; }, admin);
const ayse = await signup('doctor', 'Dr. Ayşe Kaya', 'dr_ayse', 'doktor1'); await logout();
const pelin = await signup('patient', 'Pelin Hasta', 'pelin', 'hasta11');
await p.evaluate(() => localStorage.setItem('vitatakip_notifications_enabled', 'true'));

/* 1) HASTA — ilaç saati (uygulama açık) */
await reset();
const med = await p.evaluate(async () => {
  const d = new Date(Date.now() - 60000); const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  state.medications = state.medications || [];
  state.medications.push(normalizeVitaMedication({ id: 'm1', name: 'Deneme İlaç', frequency: 'daily', clocks: [hm], addedAt: Date.now() - 864e5 }));
  saveState(); checkAndFireScheduledNotifications(); await new Promise(r => setTimeout(r, 300));
  return { hm, sys: window.__notifs.map(n => n.t + ' | ' + n.body) };
});
log('Hasta: ilaç saati gelince sistem bildirimi (uygulama açıkken)', med.sys.some(t => /İlaç Vakti: Deneme İlaç/.test(t)), JSON.stringify(med.sys));
const sched = await p.evaluate(() => ({ interval: !!notificationSchedulerInterval }));
log('Hasta: hatırlatma zamanlayıcısı çalışıyor (30 sn)', sched.interval, JSON.stringify(sched));
const swPush = await p.evaluate(async () => (await (await fetch('./service-worker.js')).text()).includes("addEventListener('push'"));
log('Hasta: uygulama KAPALIYKEN ilaç hatırlatması (sunucudan push)', swPush, swPush ? '' : 'servis çalışanında "push" olayı yok; hatırlatmalar yalnız uygulama açıkken / sekme canlıyken gelir');

/* 2) DOKTOR (onaysız) ↔ YÖNETİCİ — onay bekleyen doktor */
await logout(); await reset(); await login('yonetici1', 'yonetim1');
await p.evaluate(() => navigateToView('view-admin')); await sleep(1200);
const adm = await p.evaluate(() => ({ badge: (document.getElementById('vadTabBadgeDoctors') || {}).textContent || '', todo: (document.getElementById('vadTodo') || {}).textContent || '', nav: (document.querySelector('#drawer-nav-view-admin .vt-nav-badge') || {}).textContent || '' }));
const admS = await seen();
log('Yönetici: onay bekleyen doktor — yönetici ekranında rozet / yapılacak', adm.badge === '1' || /onay/i.test(adm.todo), JSON.stringify(adm));
log('Yönetici: onay bekleyen doktor — menüde (yönetici ekranı açılmadan) rozet', adm.nav !== '', 'yan menü rozeti: ' + (adm.nav || 'yok'));
log('Yönetici: onay bekleyen doktor — sistem bildirimi', sysOk(admS), JSON.stringify(admS.sys));
const admPoll = await p.evaluate(async () => { let n = 0; const o = VitaAdmin.refresh; VitaAdmin.refresh = (...a) => { n++; return o(...a); }; await VitaNotify.tick(); VitaAdmin.refresh = o; return n; });
log('Yönetici: ekran açıkken yeni başvuru kendiliğinden görünür (60 sn kontrol ekranı yeniler)', admPoll > 0, 'yenileme sayısı ' + admPoll);

/* 3) YÖNETİCİ onaylar → DOKTOR */
await p.evaluate(a => { window.__verifiedDoctors = [a]; }, ayse);
await logout(); await reset(); await login('dr_ayse', 'doktor1');
await p.evaluate(() => { if (state.activeTab !== 'view-doctor') navigateToView('view-doctor'); }); await sleep(1200);
const ver = await p.evaluate(() => (document.getElementById('vdpVerifiedBadge') || {}).textContent || '');
const verS = await seen();
log('Doktor: hesabı onaylandı — panelde "Onaylı" görünür', /Onaylı/.test(ver), ver);
log('Doktor: hesabı onaylandı — bildirim kutusu / sistem bildirimi', verS.toast.some(t => /onay/i.test(t)) || sysOk(verS), JSON.stringify(verS));

/* 4) DOKTOR erişim isteği gönderir → HASTA */
await p.evaluate(() => { const i = document.getElementById('vdpInviteInput'); if (i) i.value = 'pelin'; const f = document.getElementById('vdpInviteForm'); if (f) f.requestSubmit ? f.requestSubmit() : f.dispatchEvent(new Event('submit')); }); await sleep(900);
const reqMade = await p.evaluate(() => JSON.parse(localStorage.getItem('__fakeRequests') || '[]').length);
await logout(); await reset(); await login('pelin', 'hasta11'); await sleep(800);
const rq = await p.evaluate(() => ({ badge: document.getElementById('reportDoctorsBadge').textContent, nav: (document.querySelector('#mobile-nav-view-report .vt-nav-badge') || {}).textContent || '' }));
const rqS = await seen();
log('Hasta: doktordan erişim isteği — rozet (alt menü / Doktorum)', reqMade > 0 && rq.badge === '1' && rq.nav === '1', JSON.stringify({ reqMade, ...rq }));
log('Hasta: doktordan erişim isteği — bildirim kutusu (uygulama içi)', rqS.toast.some(t => /Erişim isteği/.test(t)), JSON.stringify(rqS.toast));
log('Hasta: doktordan erişim isteği — sistem bildirimi', sysOk(rqS), JSON.stringify(rqS.sys));

/* 5) HASTA isteği kabul eder → DOKTOR */
await p.evaluate(() => VitaDoctors.open()); await sleep(900);
await p.evaluate(() => { const bt = document.querySelector('[data-request-accept]'); if (bt) bt.click(); }); await sleep(1000);
await logout(); await reset(); await login('dr_ayse', 'doktor1');
await p.evaluate(() => { if (state.activeTab !== 'view-doctor') navigateToView('view-doctor'); }); await sleep(1500);
const acc = await p.evaluate(() => ({ list: (document.getElementById('vdpPatientList') || {}).textContent || '', req: (document.getElementById('vdpRequestList') || {}).textContent || '' }));
const accS = await seen();
log('Doktor: hasta isteği kabul etti — Hastalarım listesinde ve istek "Kabul edildi"', /Pelin Hasta/.test(acc.list) && /Kabul edildi/.test(acc.req), JSON.stringify(acc).slice(0, 160));
log('Doktor: hasta isteği kabul etti — bildirim kutusu / sistem bildirimi', accS.toast.some(t => /kabul/i.test(t)) || sysOk(accS), JSON.stringify(accS));

/* 6) DOKTOR not yazar → HASTA (giriş anında + uygulama açıkken) */
await p.evaluate(() => document.querySelector('[data-patient-id]').click()); await sleep(900);
await fill('vdpNoteInput', 'D3 dozunu artıralım.'); await p.evaluate(() => document.getElementById('vdpNoteSave').click()); await sleep(800);
await logout(); await reset(); await login('pelin', 'hasta11'); await sleep(600);
const nt = await p.evaluate(() => ({ badge: document.getElementById('reportDoctorsBadge').textContent, nav: (document.querySelector('#mobile-nav-view-report .vt-nav-badge') || {}).textContent || '' }));
const ntS = await seen();
log('Hasta: doktordan not — rozet (alt menü / Doktorum)', nt.badge === '1' && nt.nav === '1', JSON.stringify(nt));
log('Hasta: doktordan not — bildirim kutusu / sistem bildirimi', ntS.toast.some(t => /not|doktor/i.test(t)) || sysOk(ntS), JSON.stringify(ntS));
// Uygulama açıkken (Ana sayfadayken) yeni not gelirse: arka plan kontrolü (90 sn) rozetini günceller mi?
await p.evaluate(() => VitaDoctors.open()); await sleep(700); await p.evaluate(() => navigateToView('view-home')); await sleep(300); await reset();
await p.evaluate((d, pt) => { const n = JSON.parse(localStorage.getItem('__fakeNotes') || '[]'); n.push({ id: crypto.randomUUID(), doctor_id: d, patient_id: pt, body: 'Tahlilleri tekrarlayalım.', doctor_label: 'Dr. Ayşe Kaya', created_at: new Date().toISOString() }); localStorage.setItem('__fakeNotes', JSON.stringify(n)); }, ayse, pelin);
await p.evaluate(() => VitaDoctors.refresh()); await sleep(900); // 90 sn'lik düzenli kontrolün yaptığı çağrı
const nt2 = await p.evaluate(() => (document.querySelector('#mobile-nav-view-report .vt-nav-badge') || {}).textContent || '');
const nt2S = await seen();
log('Hasta: uygulama açıkken yeni doktor notu — rozet kendiliğinden güncellenir (90 sn kontrol)', nt2 === '1', nt2);
log('Hasta: uygulama açıkken yeni doktor notu — bildirim kutusu / sistem bildirimi', nt2S.toast.length > 0 || sysOk(nt2S), JSON.stringify(nt2S));

/* 7) HASTA nota yanıt yazar → DOKTOR */
await p.evaluate(() => VitaDoctors.open()); await sleep(800);
await p.evaluate(() => { const f = document.querySelector('[data-reply-note]'); f.querySelector('input').value = 'Aç karnına mı alayım?'; f.querySelector('button').click(); }); await sleep(900);
await logout(); await reset(); await login('dr_ayse', 'doktor1');
await p.evaluate(() => { if (state.activeTab !== 'view-doctor') navigateToView('view-doctor'); }); await sleep(1500);
const rp = await p.evaluate(() => ({ list: (document.getElementById('vdpPatientList') || {}).innerHTML || '', navBadge: (document.querySelector('#mobile-nav-view-doctor .vt-nav-badge, #drawer-nav-view-doctor .vt-nav-badge') || {}).textContent || '' }));
const rpS = await seen();
const rpMark = /vdp-unread|vt-nav-badge|yeni|okunmad/i.test(rp.list) || rp.navBadge !== '';
log('Doktor: hastadan yanıt — hasta listesinde / menüde "yeni" işareti', rpMark, rpMark ? '' : 'hasta listesinde ve menüde işaret yok; yanıt ancak hasta açılınca görülür');
log('Doktor: hastadan yanıt — bildirim kutusu / sistem bildirimi', rpS.toast.length > 0 || sysOk(rpS), JSON.stringify(rpS));
await p.evaluate(() => document.querySelector('[data-patient-id]').click()); await sleep(1000);
const rpOpen = await p.evaluate(() => document.getElementById('vdpNoteList').textContent);
log('Doktor: hastadan yanıt — hasta açılınca yazışmada görünür', /Aç karnına mı alayım\?/.test(rpOpen), rpOpen.slice(0, 120));

/* 8) HASTA "doktora notlar"ını günceller → DOKTOR (uygulama açıkken; push: 20261129180000_doktora_not_bildirimi.sql) */
await p.evaluate(() => navigateToView('view-doctor')); await sleep(300);
await p.evaluate(() => VitaNotify.tick()); await sleep(600); // doktorun bu cihazdaki ilk not kontrolü (sessiz)
const setNotes = text => p.evaluate((pt, text) => { const db = window.__db().filter(r => !(r.user_id === pt && r.store === 'notes')); db.push({ user_id: pt, store: 'notes', data: { t: text }, updated_at: new Date().toISOString() }); window.__dbSave(db); }, pelin, text);
await setNotes('Baş ağrım arttı, ilacı bıraktım.'); await reset();
await p.evaluate(() => VitaNotify.tick()); await sleep(800);
const dn = await p.evaluate(() => ({ badge: (document.querySelector('#vdpPatientList .vdp-unread') || {}).textContent || '', nav: (document.querySelector('#drawer-nav-view-doctor .vt-nav-badge') || {}).textContent || '' }));
const dnS = await seen();
log('Doktor: hasta "doktora notlar"ını yazdı — hasta listesinde "yeni not", menüde rozet', /yeni not/.test(dn.badge) && dn.nav !== '', JSON.stringify(dn));
log('Doktor: hasta "doktora notlar"ını yazdı — bildirim kutusu ve sistem bildirimi (içerik gösterilmez)', dnS.toast.some(t => /Hastanızdan yeni not: Pelin Hasta/.test(t) && !/Baş ağrım/.test(t)) && sysOk(dnS), JSON.stringify(dnS));
await reset(); await setNotes('Baş ağrım arttı, ilacı bıraktım.');
await p.evaluate(() => VitaNotify.tick()); await sleep(700);
log('Doktor: aynı metin yeniden eşitlenince yeni bildirim çıkmaz', (await seen()).toast.length === 0 && !sysOk(await seen()));
await p.evaluate(() => document.querySelector('[data-patient-id]').click()); await sleep(900);
const dn2 = await p.evaluate(() => ({ badge: (document.querySelector('#vdpPatientList .vdp-unread') || {}).textContent || '', notes: (document.getElementById('vdpDetail') || {}).textContent || '' }));
log('Doktor: hastayı açınca "yeni not" kalkar; not ayrıntıda görünür', !/yeni not/.test(dn2.badge) && /Baş ağrım arttı/.test(dn2.notes), JSON.stringify({ badge: dn2.badge }));

const ok = rows.filter(r => r.ok).length;
console.log(`\nÖZET ${ok}/${rows.length} var · ${rows.length - ok} eksik`);
console.log('Sayfa hataları:', errs.length ? errs.slice(0, 3).join(' | ') : 'yok');
if (ok !== rows.length || errs.length) process.exitCode = 1;
await b.close();

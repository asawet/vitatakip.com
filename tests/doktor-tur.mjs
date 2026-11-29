/* İlk girişteki "kısa bir tur?" önerisi (js/app/14-spotlight-tour.js): hasta hesabına önerilir, DOKTOR hesabına önerilmez
   (hastalar için hazırlanmış tur); doktora onun yerine Doktor Rehberi kartı açılır (js/sunum-rehberi.js). Sahte bulutla.
   Çalıştırma: VT_PORT=8090 node tests/doktor-tur.mjs */
import { boot, sleep } from './lib.mjs';
import { fakeCloudPreload } from './bulut-sahte.mjs';

const { b, p, errs } = await boot({ register: false, preload: fakeCloudPreload });
await p.setViewport({ width: 390, height: 844 }); p.setDefaultTimeout(20000); p.on('dialog', d => d.accept());
await p.evaluate(() => localStorage.removeItem('vitatakip_rehber_otomatik'));
const results = []; const log = (n, ok, d) => { results.push(ok); console.log((ok ? 'OK   ' : 'FAIL ') + n + (d ? ' -> ' + d : '')); };
const fill = (id, v) => p.evaluate((id, v) => { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); }, id, v);
async function signup(acct, name, id) {
  await p.evaluate(a => { openAuthModal(); VitaAuthUI.showCloud(); VitaAuthUI.setAcct(a); VitaAuthUI.setMode('register'); }, acct);
  await fill('cloudInputFullName', name); await fill('cloudInputIdentifier', id); await fill('cloudInputPassword', 'parola123'); await fill('cloudInputPasswordConfirm', 'parola123');
  await p.evaluate(a => { if (a === 'doctor') cloudDoctorConsentCheckbox.checked = true; else cloudConsentCheckbox.checked = true; document.getElementById('cloudSubmitBtn').click(); }, acct);
  await sleep(1500);
  await p.evaluate(() => { try { if (!recoveryCodeBox.classList.contains('hidden')) { recoveryAckCheckbox.click(); recoveryContinueBtn.click(); } } catch (e) {} try { closeProfileModal(); } catch (e) {} });
}
async function login(id) {
  await p.evaluate(() => { openAuthModal(); VitaAuthUI.showCloud(); VitaAuthUI.setMode('login'); });
  await fill('cloudInputIdentifier', id); await fill('cloudInputPassword', 'parola123');
  await p.evaluate(() => document.getElementById('cloudSubmitBtn').click()); await sleep(2500);
}
const tour = () => p.evaluate(() => { const l = document.getElementById('vitaSpotlightLayer'); return !!l && !l.classList.contains('hidden'); });
const guide = () => p.evaluate(() => ({ key: window.VitaSunum && VitaSunum.current(), open: !!document.querySelector('#vitaSunumCard .vsr-title') }));

// Hasta: pencereler (kurtarma kodu, profil) kapanınca ilk-ziyaret turu önerilir (normalde profil kaydında tetiklenir)
await signup('patient', 'Ece Hasta', 'ece_hasta');
await p.evaluate(() => { try { closeProfileModal(); } catch (e) {} startVitaSpotlightIfFirstVisit(); });
await sleep(900);
const t1 = await tour();
log('Hasta hesabında ilk ziyarette "kısa bir tur?" önerilir', t1);
await p.evaluate(() => { try { finishVitaSpotlightTour(true); } catch (e) {} handleLogout(); }); await sleep(600);

// Doktor: kayıt ve sonraki ilk girişte tur önerilmez; Doktor Rehberi açılır
await signup('doctor', 'Dr. Can Demir', 'dr_can'); await sleep(900);
const t2 = await tour();
log('Doktor hesabı açılınca hastalara yönelik tur önerilmez', !t2);
await p.evaluate(() => handleLogout()); await sleep(500);
await p.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('vitatakip_spotlight_seen_') || k.startsWith('vitatakip_bulut_profil_')).forEach(k => localStorage.removeItem(k)));
await login('dr_can'); await sleep(900);
const t3 = await tour(); const g3 = await guide();
log('Doktor ilk girişte (profil cihazda yokken de) tur görmez; Doktor Rehberi açık gelir', !t3 && g3.key === 'doktor' && g3.open, JSON.stringify({ tur: t3, ...g3 }));
log('Sayfa hatası yok', errs.length === 0, errs.slice(0, 2).join(' | '));
console.log(`ÖZET ${results.filter(Boolean).length}/${results.length}`);
await b.close();

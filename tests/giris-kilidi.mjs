/* Giriş deneme kilidi (js/bulut.js signIn). Sahte bulutla.
   - aynı hesaba 5 hatalı deneme → 30 sn bekleme (doğru şifre de bu sürede denenmez), sonra iki katı …
   - son 2 denemede "X deneme hakkınız kaldı"; düğme geri sayımla kapalı
   - doğru şifre sayacı sıfırlar; cihaz genelinde 15 dk'da 20 hata → 15 dk kilit; hesap adı açık saklanmaz
   Çalıştırma: VT_PORT=8090 node tests/giris-kilidi.mjs */
import { boot, sleep } from './lib.mjs';
import { fakeCloudPreload } from './bulut-sahte.mjs';

const { b, p, errs } = await boot({ register: false, preload: fakeCloudPreload });
await p.setViewport({ width: 390, height: 844 }); p.setDefaultTimeout(20000); p.on('dialog', d => d.accept());
const results = []; const log = (n, ok, d) => { results.push(ok); console.log((ok ? 'OK   ' : 'FAIL ') + n + (d ? ' -> ' + d : '')); };
const fill = (id, v) => p.evaluate((id, v) => { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); }, id, v);

// Hesap: pelin / hasta11
await p.evaluate(() => { openAuthModal(); VitaAuthUI.showCloud(); VitaAuthUI.setAcct('patient'); VitaAuthUI.setMode('register'); });
await fill('cloudInputFullName', 'Pelin Hasta'); await fill('cloudInputIdentifier', 'pelin'); await fill('cloudInputPassword', 'hasta11'); await fill('cloudInputPasswordConfirm', 'hasta11');
await p.evaluate(() => { cloudConsentCheckbox.checked = true; document.getElementById('cloudSubmitBtn').click(); }); await sleep(1500);
await p.evaluate(() => { try { if (!recoveryCodeBox.classList.contains('hidden')) { recoveryAckCheckbox.click(); recoveryContinueBtn.click(); } } catch (e) {} }); await sleep(500);
await p.evaluate(() => { try { closeProfileModal(); } catch (e) {} try { finishVitaSpotlightTour(true); } catch (e) {} handleLogout(); }); await sleep(500);

const tryLogin = async (id, pw) => {
  await p.evaluate(() => { openAuthModal(); VitaAuthUI.showCloud(); VitaAuthUI.setMode('login'); });
  await fill('cloudInputIdentifier', id); await fill('cloudInputPassword', pw);
  await p.evaluate(() => { const b = document.getElementById('cloudSubmitBtn'); b.disabled = false; b.click(); }); await sleep(900);
  return p.evaluate(() => ({ uid: activeUserId, err: document.getElementById('cloudErrorMsg').textContent, btn: document.getElementById('cloudSubmitBtn').textContent.trim(), dis: document.getElementById('cloudSubmitBtn').disabled }));
};

/* 1) İlk 2 hata: normal ileti; 3. ve 4. hatada kalan hak uyarısı */
const r1 = await tryLogin('pelin', 'yanlis1'); const r2 = await tryLogin('pelin', 'yanlis2');
const r3 = await tryLogin('pelin', 'yanlis3'); const r4 = await tryLogin('pelin', 'yanlis4');
log('İlk hatalı denemelerde uyarı yok; 3. ve 4.\'te "deneme hakkınız kaldı"', !/hakkınız/.test(r1.err + r2.err) && /2 deneme hakkınız kaldı/.test(r3.err) && /1 deneme hakkınız kaldı/.test(r4.err), JSON.stringify([r3.err, r4.err]));

/* 2) 5. hata: kilit; düğme geri sayımla kapalı; doğru şifre de denenmez */
const r5 = await tryLogin('pelin', 'yanlis5');
log('5. hatalı denemede kilit: "30 saniye sonra", düğme kapalı ve geri sayım', /Çok fazla hatalı deneme/.test(r5.err) && /30 saniye/.test(r5.err) && r5.dis && /Tekrar denemek için \d+ sn/.test(r5.btn), JSON.stringify(r5));
const calls0 = await p.evaluate(() => (window.__signInCount || 0));
const r6 = await tryLogin('pelin', 'hasta11');
const calls1 = await p.evaluate(() => (window.__signInCount || 0));
log('Kilit süresince doğru şifreyle bile giriş yapılmaz; sunucuya istek gitmez', !r6.uid && /Çok fazla hatalı deneme/.test(r6.err) && calls0 > 0 && calls1 === calls0, JSON.stringify({ uid: r6.uid, calls0, calls1 }));

/* 3) Süre dolunca (zaman ileri alınır) yeni hata → süre iki katı (1 dakika) */
await p.evaluate(() => { const g = JSON.parse(localStorage.getItem('vita_login_guard')); Object.keys(g).forEach(k => { if (g[k].until) g[k].until = Date.now() - 1; }); localStorage.setItem('vita_login_guard', JSON.stringify(g)); });
const r7 = await tryLogin('pelin', 'yanlis6');
log('Süre dolduktan sonra yeni hata: bekleme iki katına çıkar (60 saniye)', /60 saniye/.test(r7.err), r7.err);

/* 4) Süre dolunca doğru şifre girer ve sayaç sıfırlanır */
await p.evaluate(() => { const g = JSON.parse(localStorage.getItem('vita_login_guard')); Object.keys(g).forEach(k => { if (g[k].until) g[k].until = Date.now() - 1; }); localStorage.setItem('vita_login_guard', JSON.stringify(g)); });
const r8 = await tryLogin('pelin', 'hasta11');
const g8 = await p.evaluate(() => localStorage.getItem('vita_login_guard'));
log('Süre dolunca doğru şifreyle giriş yapılır; o hesabın sayacı sıfırlanır', !!r8.uid && !/"n":/.test(JSON.stringify(JSON.parse(g8 || '{}')).replace(/"cihaz":\{[^}]*\}/, '')), g8);
log('Kilit kaydında hesap adı açık yazılmaz (yalnız özet)', !/pelin|hesap\.vitatakip/.test(g8 || ''), g8);
await p.evaluate(() => handleLogout()); await sleep(400);

/* 5) Cihaz geneli: farklı hesap adlarıyla 20 hata → 15 dk kilit (başka hesaba da) */
await p.evaluate(() => localStorage.removeItem('vita_login_guard'));
let last;
for (let i = 0; i < 20; i++) last = await p.evaluate(async i => (await VitaCloud.signIn('deneme' + i, 'yanlis')), i);
const r9 = await p.evaluate(async () => VitaCloud.signIn('pelin', 'hasta11'));
log('Cihaz genelinde 15 dk\'da 20 hatalı deneme → tüm girişler 15 dakika bekler', last.code === 'locked' && r9.code === 'locked' && /15 dakika/.test(r9.error), JSON.stringify({ last: last.code, r9: r9.error }));

/* 6) Sunucu yanıt vermezse düğme sonsuza kadar "Giriş yapılıyor…"da kalmaz (zaman aşımı; testte 600 ms) */
await p.evaluate(() => { localStorage.removeItem('vita_login_guard'); VitaCloud._setAuthTimeoutForTests(600); window.__fakeAuthHang = true; });
const r10 = await tryLogin('pelin', 'hasta11');
await p.evaluate(() => { window.__fakeAuthHang = false; VitaCloud._setAuthTimeoutForTests(20000); });
log('Sunucu yanıt vermezse giriş zaman aşımına uğrar: "Buluta ulaşılamadı", düğme yeniden kullanılabilir', !r10.uid && /Buluta ulaşılamadı/.test(r10.err) && !r10.dis && /Giriş Yap/.test(r10.btn), JSON.stringify(r10));

log('Sayfa hatası yok', errs.length === 0, errs.slice(0, 3).join(' | '));
console.log(`ÖZET ${results.filter(Boolean).length}/${results.length}`);
await b.close();

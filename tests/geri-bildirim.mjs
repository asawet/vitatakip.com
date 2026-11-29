/* Geri bildirim → VitaTakip veritabanı (feedback_submit) → Yönetici Paneli > Geri bildirimler. Sahte bulutla.
   E-posta / FormSubmit / mailto YOK (2026-11-29). Gerçek kurallar: supabase/migrations/20261129140000_geri_bildirim.sql
   (SQL davranış testi oturumda: kısa mesaj, günde 10, yetkisiz liste/silme/tablo 42501, giriş yapmadan gönderim yok; hesap silinince ad korunur + "(hesap silindi)").
   Çalıştırma: VT_PORT=8090 node tests/geri-bildirim.mjs */
import { boot, sleep } from './lib.mjs';
import { fakeCloudPreload } from './bulut-sahte.mjs';

const { b, p, errs } = await boot({ register: false, preload: fakeCloudPreload });
await p.setViewport({ width: 390, height: 844 });
p.setDefaultTimeout(20000); p.on('dialog', d => d.accept());
const results = []; const log = (n, ok, d) => { results.push(ok); console.log((ok ? 'OK   ' : 'FAIL ') + n + (d ? ' -> ' + d : '')); };
const OUT = [];
await p.setRequestInterception(true);
p.on('request', r => { const u = r.url(); if (!/^https?:\/\/localhost[:/]/.test(u) && !u.startsWith('data:') && !u.startsWith('blob:')) OUT.push(u); if (u.startsWith('mailto:')) return r.abort('aborted'); r.continue(); });
const fill = (id, v) => p.evaluate((id, v) => { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); }, id, v);
const close = () => p.evaluate(() => { try { closeProfileModal(); } catch (e) {} try { finishVitaSpotlightTour(true); } catch (e) {} });
async function signup(name, id, pass) {
  await p.evaluate(() => { openAuthModal(); VitaAuthUI.showCloud(); VitaAuthUI.setAcct('patient'); VitaAuthUI.setMode('register'); });
  await fill('cloudInputFullName', name); await fill('cloudInputIdentifier', id); await fill('cloudInputPassword', pass); await fill('cloudInputPasswordConfirm', pass);
  await p.evaluate(() => { cloudConsentCheckbox.checked = true; document.getElementById('cloudSubmitBtn').click(); });
  await sleep(1500); await close(); return p.evaluate(() => activeUserId);
}
async function login(id, pass) {
  await p.evaluate(() => { openAuthModal(); VitaAuthUI.showCloud(); VitaAuthUI.setMode('login'); });
  await fill('cloudInputIdentifier', id); await fill('cloudInputPassword', pass);
  await p.evaluate(() => document.getElementById('cloudSubmitBtn').click()); await sleep(2000); await close();
}
const logout = async () => { await p.evaluate(() => handleLogout()); await sleep(400); };
const send = async (msg, type = 'Hata', area = 'VitaAI', rating = '2') => {
  await p.evaluate(() => openVitaFeedback()); await sleep(250);
  await p.evaluate((t, a, r) => { document.getElementById('vitaFeedbackType').value = t; document.getElementById('vitaFeedbackArea').value = a; document.getElementById('vitaFeedbackRating').value = r; }, type, area, rating);
  await fill('vitaFeedbackMessage', msg);
  await p.evaluate(() => document.getElementById('vitaFeedbackForm').requestSubmit()); await sleep(700);
  return p.evaluate(() => { const s = document.getElementById('vitaFeedbackDeliveryStatus'); return { text: s.innerText.replace(/\s+/g, ' ').trim(), ok: s.classList.contains('vita-fb-ok'), msg: document.getElementById('vitaFeedbackMessage').value, retry: /Tekrar dene/.test(s.innerText), mail: /E-posta/i.test(s.innerText) }; });
};

const admin = await signup('Yonetici Kisi', 'yonetici1', 'yonetim1'); await logout();
await p.evaluate(a => { window.__admins = [a]; }, admin);
await signup('Pelin Hasta', 'pelin', 'hasta11');

/* 1) Pencere: e-posta adresi yok; "VitaTakip ekibine iletilir" */
await p.evaluate(() => openVitaFeedback()); await sleep(300);
const ui = await p.evaluate(() => ({ text: document.getElementById('feedbackModal').innerText, btn: document.getElementById('btnSubmitVitaFeedback').innerText.trim() }));
log('Pencerede e-posta adresi yok; bilgi "VitaTakip ekibine iletilir"', !/gmail|@\w|e-posta uygulama/i.test(ui.text) && /VitaTakip ekibine iletilir/.test(ui.text), (ui.text.match(/\S*@\S*/) || [''])[0]);
log('Gönder düğmesi "Direkt Gönder"', ui.btn === 'Direkt Gönder', ui.btn);
await p.evaluate(() => closeVitaFeedback());

/* 2) Başarılı gönderim → veritabanına (gönderen profilden), form sıfırlanır, geçmişe eklenir; dış istek / e-posta yok */
const r1 = await send('Ana sayfada düğme çalışmıyor.\nİkinci satır.');
const db1 = await p.evaluate(() => JSON.parse(localStorage.getItem('__fakeFeedback') || '[]'));
log('Gönderim veritabanına gider; yeşil onay "VitaTakip ekibine iletildi", form temizlenir', r1.ok && /ekibine iletildi/.test(r1.text) && r1.msg === '' && db1.length === 1, r1.text);
log('Kayıt: tür / bölüm / puan / mesaj (satır sonu korunur); gönderen adı profilden', db1[0] && db1[0].kind === 'Hata' && db1[0].area === 'VitaAI' && db1[0].rating === 2 && db1[0].message === 'Ana sayfada düğme çalışmıyor.\nİkinci satır.' && /Pelin Hasta \(@pelin\)/.test(db1[0].sender_label), JSON.stringify(db1[0]).slice(0, 220));
const hist = await p.evaluate(() => getVitaFeedbackEntries().map(e => e.delivered));
log('Bu cihazdaki geçmişe de eklenir', hist[0] === 'direct', JSON.stringify(hist));
log('Dışarıya (FormSubmit / e-posta) hiçbir istek gitmez', !OUT.some(u => /formsubmit|mailto/i.test(u)), OUT.filter(u => /formsubmit|mailto/i.test(u)).join(' '));

/* 3) Çevrimdışı: kırmızı uyarı, yazılan korunur, "Tekrar dene"; e-posta seçeneği yok */
await p.setOfflineMode(true);
const r2 = await send('Çevrimdışı deneme mesajı');
await p.setOfflineMode(false);
log('Çevrimdışı: gönderilemedi uyarısı, metin korunur, "Tekrar dene" var, e-posta seçeneği yok', !r2.ok && /İnternet bağlantısı yok/.test(r2.text) && r2.msg === 'Çevrimdışı deneme mesajı' && r2.retry && !r2.mail, r2.text);
await p.evaluate(() => closeVitaFeedback());

/* 4) Günde en fazla 10 */
await p.evaluate(async () => { const c = await VitaCloud.getClient(); for (let i = 2; i <= 10; i++) await c.rpc('feedback_submit', { p_kind: 'Öneri', p_area: 'Genel', p_rating: 5, p_message: 'Doldurma mesajı ' + i, p_app_version: '9.6.0' }); });
const r3 = await send('On birinci geri bildirim');
log('Günlük sınır (10): 11. gönderim "günde en fazla 10" der, "Tekrar dene" sunulmaz', !r3.ok && /günde en fazla 10/.test(r3.text) && !r3.retry, r3.text);
await p.evaluate(() => closeVitaFeedback());

/* 5) Çıkış yapılmışsa: giriş istenir */
await logout();
await p.evaluate(() => { try { closeAuthModal(); } catch (e) {} });
const r4 = await p.evaluate(async () => { await sendVitaFeedbackDirect({ type: 'Öneri', area: 'Genel', rating: 5, message: 'Girişsiz deneme mesajı', appVersion: '9.6.0', createdAt: new Date().toISOString() }); return document.getElementById('vitaFeedbackDeliveryStatus').innerText; });
log('Giriş yapılmamışsa "hesabınızla giriş yapın" denir (gönderilmez)', /giriş yapın/.test(r4), r4.trim());

/* 6) Yönetici: rozet, Özet'te yapılacak, liste (metin olarak), durum, filtre, iki dokunuşla silme + işlem kaydı */
await p.evaluate(() => { const f = JSON.parse(localStorage.getItem('__fakeFeedback')); f[0].message = '<img src=x onerror="window.__xss=1"> kötü niyetli'; localStorage.setItem('__fakeFeedback', JSON.stringify(f)); });
await login('yonetici1', 'yonetim1');
await p.evaluate(() => navigateToView('view-admin')); await sleep(1200);
await p.evaluate(() => VitaNotify.tick()); await sleep(500);
const a1 = await p.evaluate(() => ({ badge: document.getElementById('vadTabBadgeFeedback').textContent, todo: document.getElementById('vadTodo').textContent, nav: (document.querySelector('#drawer-nav-view-admin .vt-nav-badge') || {}).textContent || '' }));
log('Yönetici: "Geri bildirimler" sekmesinde 10 rozeti, Özet\'te "10 yeni geri bildirim", menü rozeti', a1.badge === '10' && /10 yeni geri bildirim/.test(a1.todo) && a1.nav === '9+', JSON.stringify(a1)); // menü rozeti 9'dan sonra "9+"
await p.evaluate(() => VitaAdmin.setTab('feedback')); await sleep(300);
const a2 = await p.evaluate(() => ({ n: document.querySelectorAll('#vadFeedbackList .vad-fb').length, first: document.querySelector('#vadFeedbackList .vad-fb').innerText.replace(/\s+/g, ' '), xss: window.__xss || 0, imgs: document.querySelectorAll('#vadFeedbackList img').length }));
log('Liste: gönderen, tür · bölüm, mesaj, puan görünür', a2.n === 10 && /Pelin Hasta \(@pelin\)/.test(a2.first) && /hasta/.test(a2.first), a2.first.slice(0, 180));
log('Kullanıcıdan gelen metin HTML olarak çalıştırılmaz (yalnız metin)', a2.xss === 0 && a2.imgs === 0 && (await p.evaluate(() => [...document.querySelectorAll('.vad-fb-msg')].some(x => x.textContent.includes('<img')))));
const idOf = await p.evaluate(() => document.querySelector('#vadFeedbackList [data-admin-fb$="|read"]').getAttribute('data-admin-fb').split('|')[0]);
await p.evaluate(id => document.querySelector(`[data-admin-fb="${id}|read"]`).click(), idOf); await sleep(500);
const a3 = await p.evaluate(id => ({ st: JSON.parse(localStorage.getItem('__fakeFeedback')).find(f => f.id === id).status, badge: document.getElementById('vadTabBadgeFeedback').textContent }), idOf);
log('"Okundu": durum kaydedilir, yeni sayısı düşer', a3.st === 'read' && a3.badge === '9', JSON.stringify(a3));
await p.evaluate(id => document.querySelector(`[data-admin-fb="${id}|done"]`).click(), idOf); await sleep(500);
const a4 = await p.evaluate(id => ({ open: !!document.querySelector(`[data-admin-fb^="${id}|"]`) }), idOf);
await p.evaluate(() => document.querySelector('[data-admin-fbfilter="done"]').click()); await sleep(200);
const a5 = await p.evaluate(id => ({ inDone: !!document.querySelector(`[data-admin-fb="${id}|read"]`), n: document.querySelectorAll('#vadFeedbackList .vad-fb').length }), idOf);
log('"Çözüldü": Açık listeden çıkar, "Çözüldü" filtresinde görünür ("Yeniden aç" ile)', !a4.open && a5.inDone && a5.n === 1, JSON.stringify({ a4, a5 }));
await p.evaluate(id => document.querySelector(`[data-admin-fb="${id}|delete"]`).click(), idOf); await sleep(200);
const armed = await p.evaluate(id => document.querySelector(`[data-admin-fb="${id}|delete"]`).textContent, idOf);
await p.evaluate(id => document.querySelector(`[data-admin-fb="${id}|delete"]`).click(), idOf); await sleep(900);
const a6 = await p.evaluate(id => ({ left: JSON.parse(localStorage.getItem('__fakeFeedback')).some(f => f.id === id), audit: (window.__audit || []).some(a => a.action === 'feedback_delete'), msg: document.getElementById('vadFeedbackMsg').textContent }), idOf);
log('Silme iki dokunuşla onaylanır; kayıt silinir, işlem kaydına yazılır', armed === 'Silmeyi onayla' && !a6.left && a6.audit && /işlem kaydına/.test(a6.msg), JSON.stringify({ armed, ...a6 }));
await p.evaluate(() => VitaAdmin.setTab('audit')); await sleep(200);
log('İşlem kaydında "geri bildirimi sildi"', /geri bildirimi sildi/.test(await p.evaluate(() => document.getElementById('vadTab-audit').textContent)));

/* 7) Yönetici olmayan liste / durum / silme çağıramaz */
await logout(); await login('pelin', 'hasta11');
const deny = await p.evaluate(async () => { const c = await VitaCloud.getClient(); return [(await c.rpc('admin_feedback_list', {})).error?.code, (await c.rpc('admin_feedback_delete', { p_id: 'x' })).error?.code].join(','); });
log('Yönetici olmayan: liste ve silme reddedilir (42501)', deny === '42501,42501', deny);

log('Sayfa hatası yok', errs.length === 0, errs.slice(0, 3).join(' | '));
console.log(`ÖZET ${results.filter(Boolean).length}/${results.length}`);
await b.close();

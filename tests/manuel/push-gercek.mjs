/* MANUEL — gerçek Supabase + gerçek push servisi (Chrome → FCM) ile "uygulama kapalıyken bildirim".
   Geçici "test_" hasta hesabı açar, bildirimleri açar, push aboneliğini kaydeder ve servis çalışanının gösterdiği
   bildirimleri (registration.getNotifications) denetler:
     1) Deneme bildirimi (bildirim-gonder "test")
     2) İlaç saati: şimdiki dakikaya ilaç eklenir → pg_cron turu (≤ 2 dk) sunucudan "İlaç Vakti" gönderir
     3) Olay bildirimi: betik hesap kimliğini geçici dosyaya yazar ve bekler; o sırada SQL ile
          select private.push_send(array['<kimlik>']::uuid[], 'Olay denemesi', 'Tetikleyici yolu', 'vita-olay', './#view-report');
        çalıştırılır (doktor notu / yanıt / istek tetikleyicileri bu işlevi çağırır).
   Sonda hesap uygulamadan silinir (abonelik de silinir). Çalıştırma: VT_PORT=8090 node tests/manuel/push-gercek.mjs */
import { boot, sleep, autoDeleteConfirm } from '../lib.mjs';
import fs from 'fs'; import os from 'os'; import path from 'path';
const STATE = path.join(os.tmpdir(), 'vitatakip-push-gercek.json');
try { fs.unlinkSync(STATE); } catch (_) {}
const results = []; const log = (n, ok, d) => { results.push(ok); console.log((ok ? 'OK   ' : 'FAIL ') + n + (d ? ' -> ' + d : '')); };
const { b, p, errs } = await boot({ register: false });
const origin = new URL(p.url()).origin;
await b.defaultBrowserContext().overridePermissions(origin, ['notifications']);
await p.setViewport({ width: 390, height: 844 }); p.setDefaultTimeout(90000);
p.on('dialog', d => d.accept()); await autoDeleteConfirm(p, 'SİL');
const fill = (id, v) => p.evaluate((id, v) => { document.getElementById(id).value = v; }, id, v);
const tag = String(Date.now()).slice(-5);
await p.evaluate(() => { openAuthModal(); VitaAuthUI.showCloud(); VitaAuthUI.setMode('register'); VitaAuthUI.setAcct('patient'); VitaAuthUI.setKind('username'); });
await fill('cloudInputFullName', 'Test Push'); await fill('cloudInputIdentifier', 'test_push_' + tag); await fill('cloudInputPassword', 'testpass123'); await fill('cloudInputPasswordConfirm', 'testpass123');
await p.evaluate(() => { cloudConsentCheckbox.checked = true; }); await p.click('#cloudSubmitBtn'); await sleep(7000);
if (await p.evaluate(() => !document.getElementById('recoveryCodeBox').classList.contains('hidden'))) { await p.click('#recoveryAckCheckbox'); await p.click('#recoveryContinueBtn'); await sleep(3000); }
await p.evaluate(() => { try { closeProfileModal(); } catch (e) {} try { finishVitaSpotlightTour(true); } catch (e) {} try { VitaMigrate.close(); } catch (e) {} });
const uid = await p.evaluate(() => activeUserId);
log('Bulut hesabı açıldı', await p.evaluate(() => VitaCloud.isCloudUserId(activeUserId)), uid);

const notifs = () => p.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); return r ? (await r.getNotifications()).map(n => n.title + ' | ' + n.body) : []; });
const waitFor = async (re, ms) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const n = await notifs(); const hit = n.find(x => re.test(x)); if (hit) return { hit, s: Math.round((Date.now() - t0) / 1000) }; await sleep(2000); } return null; };

// Bildirimleri aç (izin tarayıcıda verilmiş) → abonelik
await p.evaluate(() => toggleBrowserNotifications()); await sleep(3000);
const st = await p.evaluate(() => VitaPush.sync(true));
const sub = await p.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); const s = r && await r.pushManager.getSubscription(); return s ? s.endpoint.slice(0, 40) : null; });
log('Push aboneliği açıldı ve sunucuya kaydedildi', st === 'ok' && !!sub, `${st} · ${sub}`);

// 1) Deneme
const t = await p.evaluate(() => VitaPush.test());
const w1 = await waitFor(/bildirim denemesi/, 30000);
log('Sunucudan deneme bildirimi telefona (servis çalışanına) ulaşır', t.ok && t.sent >= 1 && !!w1, JSON.stringify({ t, w1 }));

// 2) İlaç saati (sunucu turu)
const hm = await p.evaluate(() => { const d = new Date(Date.now() + 60000); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; });
await p.evaluate(hm => {
  localStorage.setItem('vitatakip_notifications_enabled', 'false'); // yerel hatırlatma kapalı: gelen bildirim SUNUCUDAN olmalı
  state.medications.push(normalizeVitaMedication({ name: 'Push Deneme İlacı', frequency: 'plan', clocks: [hm], addedAt: Date.now() - 864e5 }));
  saveState(); if (window.VitaSync && VitaSync.flush) VitaSync.flush();
}, hm);
await sleep(8000);
const w2 = await waitFor(/İlaç Vakti: Push Deneme İlacı/, 210000);
log(`İlaç saati (${hm}): her dakikalık sunucu turu "İlaç Vakti" bildirimini gönderir (yerel hatırlatma kapalıyken)`, !!w2, JSON.stringify(w2));

// 3) Olay (tetikleyici yolu): SQL ile push_send çağrılır
fs.writeFileSync(STATE, JSON.stringify({ uid }));
console.log('BEKLİYOR: olay bildirimi için SQL çalıştırın (kimlik ' + uid + ')');
const w3 = await waitFor(/Olay denemesi/, 180000);
log('Veritabanı tetikleyici yolu (push_send → pg_net → fonksiyon) bildirimi ulaştırır', !!w3, JSON.stringify(w3));

await p.evaluate(() => deleteMyAccountData()); await sleep(7000);
log('Hesap silindi', await p.evaluate(() => !activeUserId));
log('Sayfa hatası yok', errs.length === 0, errs.slice(0, 3).join(' | '));
console.log(`ÖZET ${results.filter(Boolean).length}/${results.length}`);
try { fs.unlinkSync(STATE); } catch (_) {}
await b.close();

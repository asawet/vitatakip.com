/* Paylaşımlı takviye barkodları (topluluk + yapay zekâ teyidi) — sahte bulutla uçtan uca.
   Sunucu kuralları: supabase/migrations/20261129100000_paylasimli_barkod.sql; teyit: supabase/functions/barkod-paylas.
   Senaryo: A elle öğretir (tek, teyitsiz → başkasına görünmez) → B aynı adla öğretir (2 kişi → görünür) → C "yanlış" der,
   D "yanlış" der (gizlenir) → kutu fotoğrafıyla teyit (tek kişi yeter) → fotoğraftaki barkod uyuşmazsa paylaşılmaz →
   paylaşım kapalıysa gönderilmez → yönetici çelişkili öneriyi görür ve kaldırır.
   Çalıştırma: VT_PORT=8090 node tests/paylasimli-barkod.mjs */
import { boot, sleep } from './lib.mjs';
import { fakeCloudPreload } from './bulut-sahte.mjs';

const { b, p, errs } = await boot({ register: false, preload: fakeCloudPreload });
await p.setViewport({ width: 390, height: 844 });
p.setDefaultTimeout(20000);
p.on('dialog', d => d.accept());
const results = []; const log = (n, ok, d) => { results.push(ok); console.log((ok ? 'OK   ' : 'FAIL ') + n + (d ? ' -> ' + d : '')); };
const fill = (id, v) => p.evaluate((id, v) => { document.getElementById(id).value = v; }, id, v);
const close = () => p.evaluate(() => { try { closeProfileModal(); } catch (e) {} try { finishVitaSpotlightTour(true); } catch (e) {} try { VitaMigrate.close(); } catch (e) {} });
async function signup(name, user) {
  await p.evaluate(() => { openAuthModal(); VitaAuthUI.showCloud(); VitaAuthUI.setMode('register'); VitaAuthUI.setAcct('patient'); VitaAuthUI.setKind('username'); });
  await fill('cloudInputFullName', name); await fill('cloudInputIdentifier', user); await fill('cloudInputPassword', 'parola123'); await fill('cloudInputPasswordConfirm', 'parola123');
  await p.evaluate(() => { cloudConsentCheckbox.checked = true; document.getElementById('cloudSubmitBtn').click(); }); await sleep(1500); await close();
  return p.evaluate(() => activeUserId);
}
// Her kullanıcı ayrı cihazdaymış gibi: çıkışta cihazın öğrenilmiş barkod önbelleği de temizlenir (gerçekte cihaz düzeyindedir)
const logout = () => p.evaluate(() => { handleLogout(); safeLocalStorageRemoveItem('vita_custom_supplement_barcodes'); }).then(() => sleep(500));
// Geçerli EAN-13 (kontrol hanesi hesaplanır)
const ean = s12 => { const n = s12.split('').map(Number); const sum = n.reduce((a, x, i) => a + x * (i % 2 ? 3 : 1), 0); return s12 + ((10 - sum % 10) % 10); };
const X = ean('869111222333'), Y = ean('869444555666'), Z = ean('869777888999');

async function scan(code) {
  await p.evaluate(() => { navigateToView('view-add-supplement'); openAddSupplementModal(); });
  await sleep(300);
  await p.evaluate(c => handleAddSupBarcodeDecoded(c), code); await sleep(900);
  return p.evaluate(() => ({ fb: (document.getElementById('addSupBarcodeFeedbackBox') || {}).innerText || '', fallback: !document.getElementById('addSupFallbackConfirmBox').classList.contains('hidden'),
    pref: (document.getElementById('addSupShareBarcode') || {}).checked, verdict: !!document.querySelector('#addSupBarcodeFeedbackBox .vsh-verdict'), name: manualSupName.value }));
}
async function saveAs(name) {
  await p.evaluate(n => { manualSupName.value = n; manualSupName.dispatchEvent(new Event('input')); commitManualSupplement(); }, name);
  await sleep(900);
}

/* 1) A: bilinmeyen barkod → bulunamadı kutusunda paylaşım tercihi (açık) → elle kaydet → öneri gönderilir */
const A = await signup('Ayşe Deneme', 'ayse_bk');
const a1 = await scan(X);
log('Bilinmeyen barkod: "bulunamadı" kutusu ve "diğer kullanıcılara öner" tercihi (açık) görünür', a1.fallback && a1.pref === true, JSON.stringify(a1).slice(0, 160));
await saveAs('Deneme D3 1000 IU');
const s1 = await p.evaluate(() => (window.__barcodeShares || []).slice(-1)[0]);
log('Elle kaydedince barkod öneri olarak gönderilir (fotoğrafsız)', s1 && s1.barcode === X.replace(/^0+/, '') && s1.urunAdi === 'Deneme D3 1000 IU' && !s1.image, JSON.stringify(s1));
await logout();

/* 1b) A başka cihazında (cihaz belleği boş): kendi öğrettiği teyitsiz barkod hemen tanınır; "Doğru mu?" sorulmaz */
await p.evaluate(() => { openAuthModal(); VitaAuthUI.showCloud(); VitaAuthUI.setMode('login'); });
await p.evaluate(() => { document.getElementById('cloudInputIdentifier').value = 'ayse_bk'; document.getElementById('cloudInputPassword').value = 'parola123'; document.getElementById('cloudSubmitBtn').click(); }); await sleep(1800);
await p.evaluate(() => { try { closeProfileModal(); } catch (e) {} try { finishVitaSpotlightTour(true); } catch (e) {} });
const a2 = await scan(X);
const a2v = await p.evaluate(() => !!document.querySelector('.vsh-verdict'));
log('Kendi öğrettiği barkod diğer cihazında hemen tanınır ("Sizin öğrettiğiniz kayıt"); "Doğru mu?" sorulmaz', /Sizin öğrettiğiniz kayıt/.test(a2.fb) && a2.name === 'Deneme D3 1000 IU' && !a2v, a2.fb.slice(0, 120));
await logout();

/* 2) B: tek ve teyitsiz öneri başkasına görünmez; B aynı adla öğretir */
const B = await signup('Bora Deneme', 'bora_bk');
const b1 = await scan(X);
log('Tek kişinin teyitsiz önerisi başkasına gösterilmez (bulunamadı)', b1.fallback && !/Topluluk/.test(b1.fb), b1.fb.slice(0, 90));
await saveAs('Deneme D3 1000 IU');
await logout();

/* 3) C: iki kişi aynı adı girdi → görünür; "Doğru mu?" sorulur; C "yanlış" der */
const C = await signup('Cem Deneme', 'cem_bk');
const c1 = await scan(X);
log('İki kişi aynı adla girince öneri görünür ("Topluluk kaydı · 2 kullanıcı"), form dolar', /Topluluk kaydı · 2 kullanıcı/.test(c1.fb) && c1.name === 'Deneme D3 1000 IU', c1.fb.slice(0, 120));
log('Topluluk kaydında "Kutudaki ürünle aynı mı?" sorusu çıkar', c1.verdict);
await p.evaluate(() => document.querySelector('#addSupBarcodeFeedbackBox [data-vsh="wrong"]').click()); await sleep(500);
const c2 = await p.evaluate(() => ({ t: document.querySelector('#addSupBarcodeFeedbackBox .vsh-verdict').innerText, r: JSON.parse(localStorage.getItem('__fakeBarcodeReports') || '[]') }));
log('"Hayır, yanlış" bildirimi kaydedilir', /bildiriminiz kaydedildi/.test(c2.t) && c2.r.some(x => x.kind === 'wrong'), c2.t.slice(0, 60));
await logout();

/* 4) D de "yanlış" der → öneri gizlenir (yanlış 2 ≥ max(2, onay 0 + kişi 2)) */
const D = await signup('Deniz Deneme', 'deniz_bk');
const d1 = await scan(X);
await p.evaluate(() => { const b = document.querySelector('#addSupBarcodeFeedbackBox [data-vsh="wrong"]'); if (b) b.click(); }); await sleep(500);
const d2 = await scan(X);
log('İkinci "yanlış" bildiriminden sonra öneri herkesten gizlenir', /Topluluk/.test(d1.fb) && d2.fallback && !/Topluluk/.test(d2.fb), d2.fb.slice(0, 80));

/* 5) Kutu fotoğrafıyla tanıma: barkod rakamları ve ad eşleşir → yapay zekâ teyitli (tek kişi yeter) */
const photo = async (aiSeen, recognized) => p.evaluate(async (aiSeen, recognized) => {
  window.__fakeBarcodeAi = aiSeen;
  window.ensureCameraPermissionForFeature = async () => true;
  window.callGeminiWithFallback = async () => ({ text: JSON.stringify(recognized) });
  const c = document.createElement('canvas'); c.width = c.height = 32; const blob = await new Promise(r => c.toBlob(r, 'image/png'));
  const file = new File([blob], 'kutu.png', { type: 'image/png' });
  await handleAddSupAiPhotoInput({ target: { files: [file], value: '' } });
  await new Promise(r => setTimeout(r, 600));
  return { share: (window.__barcodeShares || []).slice(-1)[0], toast: document.getElementById('toastTitle').textContent };
}, aiSeen, recognized);
await scan(Y);
const ph = await photo({ urunAdi: 'Magnezyum Sitrat 200 mg', marka: 'Deneme Marka', barkod: Y, takviyeMi: true }, { urunAdi: 'Magnezyum Sitrat 200 mg', marka: 'Deneme Marka', etkenMadde: 'Magnezyum sitrat', tur: 'takviye' });
log('Fotoğrafla tanımada barkod fotoğrafla birlikte gönderilir ve teyit edilir', ph.share && ph.share.barcode === Y && ph.share.image === true && /teyit edildi/i.test(ph.toast), JSON.stringify(ph));
await logout();
const E = await signup('Ece Deneme', 'ece_bk');
const e1 = await scan(Y);
log('Yapay zekâ teyitli tek öneri başkasına görünür ("yapay zekâ ile teyitli")', /yapay zekâ ile teyitli/.test(e1.fb) && /Magnezyum Sitrat/.test(e1.name), e1.fb.slice(0, 120));

/* 6) Fotoğraftaki barkod okutulanla uyuşmazsa paylaşılmaz */
await scan(Z);
const mm = await photo({ urunAdi: 'Çinko 15 mg', marka: 'Başka', barkod: X, takviyeMi: true }, { urunAdi: 'Çinko 15 mg', marka: 'Başka', tur: 'takviye' });
const zLook = await p.evaluate(async z => (await VitaSharedBarcodes.lookup(z)), Z);
log('Fotoğraftaki barkod uyuşmazsa "paylaşılmadı" denir ve ortak listeye girmez', /paylaşılmadı/i.test(mm.toast) && !zLook, mm.toast);

/* 7) Paylaşım kapalıysa hiçbir şey gönderilmez */
const before = await p.evaluate(() => (window.__barcodeShares || []).length);
const W = ean('869123123123');
await scan(W);
await p.evaluate(() => { const c = document.getElementById('addSupShareBarcode'); c.checked = false; c.dispatchEvent(new Event('change')); });
await saveAs('Kapalı Paylaşım Ürünü');
const after = await p.evaluate(() => ({ n: (window.__barcodeShares || []).length, pref: localStorage.getItem('vita_share_barcodes') }));
log('Paylaşım kapatılınca öneri gönderilmez (tercih saklanır)', after.n === before && after.pref === 'false', JSON.stringify(after));
await p.evaluate(() => VitaSharedBarcodes.setEnabled(true));
await logout();

/* 8) Yönetici: çelişkili / "yanlış" bildirimli öneriler listelenir, kaldırılır, işlem kaydına yazılır */
const ADM = await signup('Yönetici Deneme', 'yon_bk');
await p.evaluate(id => { window.__admins = [id]; }, ADM);
await p.evaluate(async () => { await VitaCloud.myProfile(activeUserId); document.dispatchEvent(new CustomEvent('vita:cloud-profile', { detail: { userId: activeUserId } })); navigateToView('view-admin'); }); await sleep(1200);
await p.evaluate(() => VitaAdmin.setTab('barcodes')); await sleep(300);
const ad = await p.evaluate(() => ({ items: [...document.querySelectorAll('#vadBarcodeList .vad-card')].map(li => li.innerText.replace(/\s+/g, ' ')), badge: document.getElementById('vadTabBadgeBarcodes').textContent }));
log('Yönetici "Barkodlar" sekmesinde "yanlış" bildirimli öneriyi görür (rozetle)', ad.items.some(t => /Deneme D3 1000 IU/.test(t) && /yanlış/.test(t)) && Number(ad.badge) >= 1, JSON.stringify(ad).slice(0, 200));
await p.evaluate(() => { const bt = document.querySelector('#vadBarcodeList [data-admin-barcode]'); bt.click(); }); await sleep(200);
const armed = await p.evaluate(() => document.querySelector('#vadBarcodeList [data-admin-barcode]').textContent);
await p.evaluate(() => document.querySelector('#vadBarcodeList [data-admin-barcode]').click()); await sleep(1200);
const ad2 = await p.evaluate(() => ({ msg: document.getElementById('vadBarcodeMsg').textContent, left: JSON.parse(localStorage.getItem('__fakeBarcodes') || '[]').filter(x => /Deneme D3/.test(x.urun_adi)).length, audit: (window.__audit || []).some(a => a.action === 'barcode_remove') }));
log('Kaldırma iki dokunuşla onaylanır; öneri silinir ve işlem kaydına yazılır', /onayla/i.test(armed) && /kaldırıldı/.test(ad2.msg) && ad2.left === 0 && ad2.audit, JSON.stringify(ad2));

/* 9) Bulut hesabı olmayan / çevrimdışı: ortak liste sorgulanmaz */
await p.setOfflineMode(true);
const off = await p.evaluate(async y => VitaSharedBarcodes.lookup(y), Y);
await p.setOfflineMode(false);
log('Çevrimdışıyken ortak liste sorgulanmaz (sessizce atlanır)', off === null);

log('Sayfa hatası yok', errs.length === 0, errs.join(' | '));
const okc = results.filter(Boolean).length;
console.log(`ÖZET ${okc}/${results.length} geçti`);
await b.close();
process.exit(okc === results.length ? 0 : 1);

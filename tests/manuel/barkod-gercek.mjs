/* MANUEL — gerçek Supabase + gerçek Gemini ile paylaşımlı barkod teyidi (supabase/functions/barkod-paylas).
   İki geçici "test_" hesabı açar; uydurma kutu görselleri (ürün adı + barkod rakamları) çizer:
     1) eşleşen görsel → yapay zekâ teyitli; ikinci hesap ortak listede "teyitli" görür
     2) görseldeki barkod okutulandan farklı → "barcode_mismatch" (kaydedilmez)
     3) ilaç kutusu görseli → "medication" (kaydedilmez)
   Sonda iki hesap da uygulamadan silinir. Barkod satırları hesaba bağlı olmadığından SQL ile silinmelidir:
     delete from public.barcode_submissions where barcode in ('<yazdırılan barkodlar>');
   Yapay zekâ kotasından 3 istek harcar. Çalıştırma: VT_PORT=8090 node tests/manuel/barkod-gercek.mjs */
import { boot, sleep, autoDeleteConfirm } from '../lib.mjs';

const results = []; const log = (n, ok, d) => { results.push(ok); console.log((ok ? 'OK   ' : 'FAIL ') + n + (d ? ' -> ' + d : '')); };
const { b, p, errs } = await boot({ register: false });
await p.setViewport({ width: 390, height: 844 }); p.setDefaultTimeout(90000);
p.on('dialog', d => d.accept()); await autoDeleteConfirm(p, 'SİL');
const fill = (id, v) => p.evaluate((id, v) => { document.getElementById(id).value = v; }, id, v);
async function signup(name, user) {
  await p.evaluate(() => { openAuthModal(); VitaAuthUI.showCloud(); VitaAuthUI.setMode('register'); VitaAuthUI.setAcct('patient'); VitaAuthUI.setKind('username'); });
  await fill('cloudInputFullName', name); await fill('cloudInputIdentifier', user); await fill('cloudInputPassword', 'testpass123'); await fill('cloudInputPasswordConfirm', 'testpass123');
  await p.evaluate(() => { cloudConsentCheckbox.checked = true; }); await p.click('#cloudSubmitBtn'); await sleep(7000);
  if (await p.evaluate(() => !document.getElementById('recoveryCodeBox').classList.contains('hidden'))) { await p.click('#recoveryAckCheckbox'); await p.click('#recoveryContinueBtn'); await sleep(3000); }
  await p.evaluate(() => { try { closeProfileModal(); } catch (e) {} try { finishVitaSpotlightTour(true); } catch (e) {} try { VitaMigrate.close(); } catch (e) {} });
}
const ean = s12 => { const n = s12.split('').map(Number); const sum = n.reduce((a, x, i) => a + x * (i % 2 ? 3 : 1), 0); return s12 + ((10 - sum % 10) % 10); };
const tag = String(Date.now()).slice(-6);
const BC = ean('8698' + tag + '01'), OTHER = ean('8698' + tag + '02'), MED = ean('8698' + tag + '03');
console.log('Barkodlar (temizlik için):', BC, OTHER, MED);

// Uydurma kutu görseli: üstte marka/ad, ortada "gıda takviyesi" ya da "ilaç", altta barkod çizgileri ve rakamları
const box = (lines, digits) => p.evaluate((lines, digits) => {
  const c = document.createElement('canvas'); c.width = 900; c.height = 700; const x = c.getContext('2d');
  x.fillStyle = '#f8fafc'; x.fillRect(0, 0, 900, 700); x.fillStyle = '#0f766e'; x.fillRect(0, 0, 900, 120);
  x.fillStyle = '#fff'; x.font = 'bold 56px Arial'; x.fillText(lines[0], 40, 85);
  x.fillStyle = '#0f172a'; x.font = 'bold 60px Arial'; x.fillText(lines[1], 40, 230);
  x.font = '36px Arial'; x.fillText(lines[2], 40, 300); x.fillText(lines[3] || '', 40, 350);
  let px = 220; for (let i = 0; i < 95; i++) { if ((digits.charCodeAt(i % 13) + i) % 3) { x.fillRect(px, 420, i % 4 === 0 ? 5 : 3, 170); } px += 5; }
  x.font = 'bold 44px Arial'; x.fillText(digits.split('').join(' '), 200, 650);
  return { data: c.toDataURL('image/jpeg', 0.92).split(',')[1], mimeType: 'image/jpeg' };
}, lines, digits);

await signup('Test Barkod A', 'test_bka_' + tag.slice(-4));
log('A hesabı açıldı (gerçek bulut)', await p.evaluate(() => VitaCloud.isCloudUserId(activeUserId)));

const img1 = await box(['VitaDeneme', 'Magnezyum Sitrat 200 mg', 'Gıda takviyesi', '60 tablet'], BC);
const r1 = await p.evaluate(async (bc, img) => VitaSharedBarcodes.share({ barcode: bc, urunAdi: 'Magnezyum Sitrat 200 mg', marka: 'VitaDeneme', etkenMadde: 'Magnezyum sitrat', image: img }), BC, img1);
log('Eşleşen kutu görseli → yapay zekâ teyitli kaydedilir', r1 && r1.ok === true && r1.verified === true, JSON.stringify(r1));

const r2 = await p.evaluate(async (bc, img) => VitaSharedBarcodes.share({ barcode: bc, urunAdi: 'Magnezyum Sitrat 200 mg', marka: 'VitaDeneme', image: img }), OTHER, img1);
log('Görseldeki barkod okutulandan farklı → "barcode_mismatch", kaydedilmez', r2 && r2.ok === false && r2.reason === 'barcode_mismatch', JSON.stringify(r2));

const img3 = await box(['İlaç A.Ş.', 'Deneme 500 mg Tablet', 'Reçeteli ilaç — 20 film tablet', 'Etkin madde: parasetamol'], MED);
const r3 = await p.evaluate(async (bc, img) => VitaSharedBarcodes.share({ barcode: bc, urunAdi: 'Deneme 500 mg Tablet', marka: 'İlaç A.Ş.', image: img }), MED, img3);
log('İlaç kutusu → "medication", kaydedilmez', r3 && r3.ok === false && r3.reason === 'medication', JSON.stringify(r3));

await p.evaluate(() => deleteMyAccountData()); await sleep(6000);
await signup('Test Barkod B', 'test_bkb_' + tag.slice(-4));
const l1 = await p.evaluate(async bc => VitaSharedBarcodes.lookup(bc), BC);
log('B hesabı teyitli öneriyi görür', l1 && l1.urunAdi === 'Magnezyum Sitrat 200 mg' && l1._shared.verified === true, JSON.stringify(l1));
const l2 = await p.evaluate(async bc => VitaSharedBarcodes.lookup(bc), OTHER);
const l3 = await p.evaluate(async bc => VitaSharedBarcodes.lookup(bc), MED);
log('Reddedilen gönderimler ortak listede yok', !l2 && !l3);
await p.evaluate(() => deleteMyAccountData()); await sleep(6000);
log('Hesaplar silindi (oturum kapalı)', await p.evaluate(() => !activeUserId));

log('Sayfa hatası yok', errs.length === 0, errs.join(' | '));
console.log(`ÖZET ${results.filter(Boolean).length}/${results.length}`);
await b.close();

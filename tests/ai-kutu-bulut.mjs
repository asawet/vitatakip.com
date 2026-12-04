/* Kişisel Gemini anahtarı OLMAYAN bulut hesabında kutu fotoğrafıyla ilaç / takviye tanıma (QA 2026-12-04).
   Hata: (1) fotoğraf "inline_data" yazımıyla gidiyor, ai-proxy yalnız "inlineData" geçirdiği için sunucuda atılıyordu →
   yapay zekâ yalnız metni görüp "bulamıyordu"; (2) İlaç Ekle yalnız kişisel anahtar arıyordu, hiç denemiyordu.
   Sahte ai-proxy, gerçek sunucunun parça süzgecini (supabase/functions/ai-proxy/index.ts sanitize) BİREBİR uygular ve
   yalnız fotoğrafı görürse ürün adını döndürür. Gerçek Supabase / Gemini'ye bağlanmaz.
   Çalıştırma: depo kökünde `npx serve -l 8080 .`, sonra `node tests/ai-kutu-bulut.mjs` (VT_PORT ile başka kapı). */
import { boot, sleep } from './lib.mjs';
import { fakeCloudPreload } from './bulut-sahte.mjs';
import path from 'node:path';

const preload = () => {
  window.__ai = { calls: [] };
  const realFetch = window.fetch.bind(window);
  // supabase/functions/ai-proxy/index.ts sanitize() ile aynı süzgeç
  const sanitizeParts = parts => (Array.isArray(parts) ? parts : []).filter(p => p && (typeof p.text === 'string' || (p.inlineData && typeof p.inlineData.data === 'string' && /^image\//.test(String(p.inlineData.mimeType || '')))));
  window.fetch = async (url, init) => {
    if (String(url).includes('/functions/v1/ai-proxy')) {
      const body = JSON.parse(init.body).body;
      const parts = (body.contents || []).flatMap(c => sanitizeParts(c.parts));
      const sawImage = parts.some(p => p.inlineData);
      const prompt = parts.filter(p => typeof p.text === 'string').map(p => p.text).join(' ');
      window.__ai.calls.push({ sawImage, prompt: prompt.slice(0, 80) });
      const J = o => new Response(JSON.stringify(o), { status: 200, headers: { 'Content-Type': 'application/json' } });
      if (!sawImage) return J({ text: '{"urunAdi":"","emin":false}', model: 'gemini-3.5-flash-lite', used: 1, limit: 10 });
      const supp = /takviye|vitamin/i.test(prompt) && window.__ai.want === 'supplement';
      return J({ text: '```json\n' + JSON.stringify(supp
        ? { urunAdi: 'Solgar Vitamin D3 1000 IU', marka: 'Solgar', etkenMadde: 'kolekalsiferol', form: 'kapsül', tur: 'takviye' }
        : { urunAdi: 'Coraspin 100 mg', etkenMadde: 'asetilsalisilik asit', form: 'tablet', tur: 'ilac' }) + '\n```', model: 'gemini-3.5-flash-lite', used: 1, limit: 10 });
    }
    return realFetch(url, init);
  };
};
const both = new Function('(' + fakeCloudPreload.toString() + ')(); (' + preload.toString() + ')();');
const { b, p, errs } = await boot({ register: false, preload: both });
await p.setViewport({ width: 390, height: 844 });
p.setDefaultTimeout(20000);
p.on('dialog', d => d.accept()); // "fotoğraf Google Gemini'ye gönderilecek" onayı
let fail = 0;
const ok = (c, m, d) => { console.log((c ? 'OK   ' : 'FAIL ') + m + (d !== undefined ? ' -> ' + (typeof d === 'string' ? d : JSON.stringify(d)) : '')); if (!c) fail++; };
const fill = (id, v) => p.evaluate((id, v) => { document.getElementById(id).value = v; }, id, v);
const IMG = path.resolve('icons/icon-192.png');

// Bulut hasta hesabı, kişisel anahtar yok, yapay zekâ veri paylaşım onayı var
await p.evaluate(() => { VitaAuthUI.showCloud(); VitaAuthUI.setMode('register'); VitaAuthUI.setAcct('patient'); });
await fill('cloudInputFullName', 'Kutu Deneme'); await fill('cloudInputIdentifier', 'kutu_deneme'); await fill('cloudInputPassword', 'sifre1234'); await fill('cloudInputPasswordConfirm', 'sifre1234');
await p.evaluate(() => { cloudConsentCheckbox.checked = true; });
await p.click('#cloudSubmitBtn'); await sleep(1500);
await p.evaluate(() => { try { closeProfileModal(); } catch (e) {} try { finishVitaSpotlightTour(true); } catch (e) {} localStorage.setItem('vita_ai_consent_' + activeUserId, 'true'); });
const pre = await p.evaluate(() => ({ ownKey: !!getGeminiApiKey(), ai: isVitaAIAvailable(), proxy: getVitaAIKeyOrProxy() }));
ok(!pre.ownKey && pre.ai && pre.proxy === 'vita-bulut-proxy', 'Hazırlık: kişisel anahtar yok, bulut yapay zekâsı kullanılabilir', pre);

/* 1) İlaç Ekle > Kutu fotoğrafı */
await p.evaluate(() => openAddMedicationModal()); await sleep(500);
await (await p.$('#addMedPhotoInput')).uploadFile(IMG);
await p.waitForFunction(() => /Coraspin/.test(document.getElementById('addMedName').value) || /okunamadı|anahtar/i.test(document.getElementById('addMedStatus').textContent), { timeout: 15000 }).catch(() => {});
const med = await p.evaluate(() => ({ name: addMedName.value, status: addMedStatus.textContent.trim().slice(0, 120), calls: window.__ai.calls.slice() }));
ok(med.calls.length === 1 && med.calls[0].sawImage, 'İlaç: fotoğraf bulut yapay zekâsına ulaştı (sunucu süzgecinden geçti)', med.calls);
ok(/Coraspin 100 mg/.test(med.name), 'İlaç: kutu fotoğrafından ilaç adı forma yazıldı', med.name || med.status);

/* 2) İlaç Ekle > bilinmeyen barkod: barkod numarası bulut hakkından sorulmaz; "Yapay Zekâ ile Bul" önerilir, uyarı anahtar istemez */
const before = await p.evaluate(() => window.__ai.calls.length);
await p.evaluate(async () => { await lookupAddMedBarcode('8699999999994'); });
await sleep(400);
const bc = await p.evaluate(() => ({ status: addMedStatus.innerText, calls: window.__ai.calls.length }));
ok(bc.calls === before, 'Barkod: bilinmeyen barkod numarası günlük haktan sorulmaz', bc.calls - before);
ok(/Yapay Zekâ ile Bul/.test(bc.status) && !/API anahtarı gerekir/.test(bc.status), 'Barkod: "Yapay Zekâ ile Bul" önerilir, anahtar istenmez', bc.status.replace(/\s+/g, ' ').slice(0, 160));
await p.evaluate(() => closeAddMedicationModal());

/* 3) Takviye Ekle > Kutu fotoğrafı */
await p.evaluate(() => { window.__ai.want = 'supplement'; window.__ai.calls = []; openAddSupplementModal(); }); await sleep(500);
await (await p.$('#addSupAiPhotoInput')).uploadFile(IMG);
await p.waitForFunction(() => /Solgar/.test(document.body.innerText), { timeout: 15000 }).catch(() => {});
const sup = await p.evaluate(() => ({ calls: window.__ai.calls.slice(), card: (document.getElementById('addSupAiResultCard') || {}).innerText || '' }));
ok(sup.calls.length >= 1 && sup.calls.every(c => c.sawImage), 'Takviye: fotoğraf bulut yapay zekâsına ulaştı', sup.calls);
ok(/Solgar Vitamin D3/.test(sup.card), 'Takviye: kutu fotoğrafından ürün tanındı', sup.card.replace(/\s+/g, ' ').slice(0, 120));

/* 4) "Gemini gerekir" düğmeleri bulut hesabında soluk değil */
const dim = await p.evaluate(() => { updateApiKeyUI(); return [...document.querySelectorAll('[data-vita-requires-gemini]')].map(e => e.classList.contains('opacity-60')); });
ok(dim.length > 0 && dim.every(x => !x), 'Yapay zekâ düğmeleri bulut hesabında etkin görünür', dim);
ok(!errs.length, 'Sayfa hatası yok', errs.slice(0, 3));
await b.close();
console.log(fail ? `\n${fail} denetim BAŞARISIZ` : '\nTüm denetimler geçti');
process.exit(fail ? 1 : 0);

/* Listede olmayan ilaç / takviye adını "Yapay zekâya sor" (QA 2026-12-04). Kişisel anahtarı olmayan bulut hesabı;
   sahte ai-proxy (gerçek sunucunun parça süzgeci + sorulan ada göre yanıt). Gerçek Supabase / Gemini'ye bağlanmaz.
   Denetlenen: düğme yalnız yapay zekâ varken; yalnız tıklayınca sorulur (Enter sormaz); yapay zekânın adı listede varsa
   listedeki kayıt; yoksa uyarılı öneri; tanımazsa açık mesaj; ilaçta veri paylaşım onayı şart; ad isteme JSON-kaçışlı.
   Çalıştırma: depo kökünde `npx serve -l 8080 .`, sonra `node tests/ai-ad-sor.mjs` (VT_PORT ile başka kapı). */
import { boot, sleep } from './lib.mjs';
import { fakeCloudPreload } from './bulut-sahte.mjs';

const preload = () => {
  window.__ai = { calls: [] };
  const realFetch = window.fetch.bind(window);
  window.fetch = async (url, init) => {
    if (String(url).includes('/functions/v1/ai-proxy')) {
      const body = JSON.parse(init.body).body;
      const prompt = (body.contents || []).flatMap(c => c.parts || []).filter(p => typeof p.text === 'string').map(p => p.text).join(' ');
      window.__ai.calls.push(prompt);
      const J = o => new Response(JSON.stringify({ text: '```json\n' + JSON.stringify(o) + '\n```', model: 'gemini-3.5-flash-lite', used: 1, limit: 10 }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      if (/koraspn/i.test(prompt)) return J({ urunAdi: 'Coraspin 100 mg', etkenMadde: 'asetilsalisilik asit', form: 'tablet', tur: 'ilac', emin: true });
      if (/zzyx/i.test(prompt)) return J({ urunAdi: 'Zzyxatin 5 mg', etkenMadde: 'zzyxatin', form: 'film tablet', tur: 'ilac', emin: true });
      if (/solgr/i.test(prompt)) return J({ urunAdi: 'Solgar Vitamin D3 1000 IU', marka: 'Solgar', etkenMadde: 'kolekalsiferol', form: 'kapsül', tur: 'takviye', emin: true });
      return J({ urunAdi: '', emin: false });
    }
    return realFetch(url, init);
  };
};
const both = new Function('(' + fakeCloudPreload.toString() + ')(); (' + preload.toString() + ')();');
const { b, p, errs } = await boot({ register: false, preload: both });
await p.setViewport({ width: 390, height: 844 });
p.setDefaultTimeout(20000);
let fail = 0;
const ok = (c, m, d) => { console.log((c ? 'OK   ' : 'FAIL ') + m + (d !== undefined ? ' -> ' + (typeof d === 'string' ? d : JSON.stringify(d)) : '')); if (!c) fail++; };
const fill = (id, v) => p.evaluate((id, v) => { document.getElementById(id).value = v; }, id, v);
const calls = () => p.evaluate(() => window.__ai.calls.length);

await p.evaluate(() => { VitaAuthUI.showCloud(); VitaAuthUI.setMode('register'); VitaAuthUI.setAcct('patient'); });
await fill('cloudInputFullName', 'Ad Sor'); await fill('cloudInputIdentifier', 'ad_sor'); await fill('cloudInputPassword', 'sifre1234'); await fill('cloudInputPasswordConfirm', 'sifre1234');
await p.evaluate(() => { cloudConsentCheckbox.checked = true; });
await p.click('#cloudSubmitBtn'); await sleep(1500);
// Sahte bulutun kurtarma kodu otomatik onayı (60 ms'de bir tıklama) kayıttan sonra kapatılır: belgeye tıklama önerileri kapatırdı
await p.evaluate(() => { window.__autoAckRecovery = false; try { closeProfileModal(); } catch (e) {} try { finishVitaSpotlightTour(true); } catch (e) {} });

// Gerçek kullanıcı gibi yazılır (oninput → addMedSearch); öneriler 2 sn sonra da yerinde olmalı
const medSearch = async text => { await p.evaluate(() => { const s = document.getElementById('addMedSearchInput'); s.value = ''; s.focus(); }); await p.type('#addMedSearchInput', text, { delay: 20 }); await sleep(2000); };
const waitStatus = () => p.waitForFunction(() => !/soruluyor/.test(addMedStatus.textContent), { timeout: 15000 }).catch(() => {});

/* İlaç: onay yokken */
await p.evaluate(() => openAddMedicationModal()); await sleep(500);
await medSearch('koraspn');
const row = await p.evaluate(() => ({ ai: !!document.querySelector('#addMedSuggest [data-med-ai]'), own: !!document.querySelector('#addMedSuggest [data-med-own]'), text: addMedSuggest.innerText.replace(/\s+/g, ' ') }));
ok(row.ai && row.own, 'İlaç: listede olmayan adda "Yapay zekâya sor" + "Bu adla ekle"', row.text);
ok(await calls() === 0, 'İlaç: yazarken yapay zekâya hiçbir şey gönderilmez');
await p.keyboard.press('Escape');
await p.evaluate(() => { const s = document.getElementById('addMedSearchInput'); s.value = 'koraspn'; addMedSearch('koraspn'); s.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); addMedSearchKey({ key: 'Enter', preventDefault() {}, target: s }); });
await sleep(300);
ok(await calls() === 0, 'İlaç: Enter yapay zekâya sormaz (hak harcanmaz)');
await medSearch('koraspn');
await p.click('#addMedSuggest [data-med-ai]'); await waitStatus();
const noConsent = await p.evaluate(() => addMedStatus.innerText);
ok(/veri paylaşım onayı/.test(noConsent) && await calls() === 0, 'İlaç: veri paylaşım onayı yoksa sorulmaz, onay istenir', noConsent.slice(0, 100));

/* İlaç: onaylı — yanlış yazım, yapay zekâ listede olan adı verir → listedeki kayıt */
await p.evaluate(() => localStorage.setItem('vita_ai_consent_' + activeUserId, 'true'));
await medSearch('koraspn');
await p.click('#addMedSuggest [data-med-ai]'); await waitStatus();
const m1 = await p.evaluate(() => ({ name: addMedName.value, status: addMedStatus.innerText.replace(/\s+/g, ' '), tone: addMedStatus.className, prompt: window.__ai.calls[window.__ai.calls.length - 1] }));
ok(/Coraspin/i.test(m1.name) && /eşleştirdi/.test(m1.status), 'İlaç: "koraspn" → yapay zekâ "Coraspin" der, listedeki kayıt kullanılır', m1.name + ' | ' + m1.status.slice(0, 120));
ok(/"koraspn"/.test(m1.prompt) && /tahmin etme/.test(m1.prompt) && /tıbbi tavsiye yazma/.test(m1.prompt), 'İlaç: istem adı tırnak içinde (JSON) verir, tahmin ve tavsiye yasak');

/* İlaç: yapay zekânın adı listede yok → uyarılı öneri */
await medSearch('zzyxatn');
await p.click('#addMedSuggest [data-med-ai]'); await waitStatus();
const m2 = await p.evaluate(() => ({ name: addMedName.value, status: addMedStatus.innerText.replace(/\s+/g, ' '), warn: addMedStatus.className.includes('vam-warn') }));
ok(m2.name === 'Zzyxatin 5 mg' && m2.warn && /Yapay zekâ önerisi/.test(m2.status), 'İlaç: listede olmayan ürün "yapay zekâ önerisi" olarak uyarıyla gelir', m2.status.slice(0, 140));

/* İlaç: tanımadı */
await p.evaluate(() => { addMedName.value = ''; });
await medSearch('qwxbilinmez');
await p.click('#addMedSuggest [data-med-ai]'); await waitStatus();
const m3 = await p.evaluate(() => ({ name: addMedName.value, status: addMedStatus.innerText }));
ok(!m3.name && /kesin olarak tanımadı/.test(m3.status), 'İlaç: yapay zekâ tanımazsa uydurmaz, açık mesaj', m3.status.slice(0, 100));
await p.evaluate(() => closeAddMedicationModal());

/* Takviye */
await p.evaluate(() => { openAddSupplementModal(); }); await sleep(500);
const n0 = await calls();
await p.evaluate(() => { const i = document.getElementById('addSupBarcodeInput'); i.value = 'solgr d3'; i.dispatchEvent(new Event('input', { bubbles: true })); });
await sleep(400);
const srow = await p.evaluate(() => ({ ai: !!document.querySelector('#vsAddSuggest [data-ai]'), text: (document.getElementById('vsAddSuggest') || {}).innerText }));
ok(srow.ai && await calls() === n0, 'Takviye: listede olmayan adda "Yapay zekâya sor" (yazarken sorulmaz)', (srow.text || '').replace(/\s+/g, ' '));
if (srow.ai) await p.click('#vsAddSuggest [data-ai]');
await p.waitForFunction(() => /Solgar/.test((document.getElementById('addSupAiResultCard') || {}).innerText || ''), { timeout: 15000 }).catch(() => {});
const s1 = await p.evaluate(() => (document.getElementById('addSupAiResultCard') || {}).innerText || '');
ok(/Solgar Vitamin D3/.test(s1) && /Kutudaki etiketle karşılaştırın/.test(s1), 'Takviye: yapay zekânın tanıdığı ürün forma işlenir, karşılaştırma notuyla', s1.replace(/\s+/g, ' ').slice(0, 140));
await p.evaluate(() => { try { closeAddSupplementModal(); } catch (e) {} });

/* Yapay zekâ yoksa (çıkış yapmış yerel durum taklidi) düğme görünmez */
const noAi = await p.evaluate(() => { const real = window.isVitaAIAvailable; window.isVitaAIAvailable = () => false; openAddMedicationModal(); const s = document.getElementById('addMedSearchInput'); s.value = 'qwxbilinmez'; addMedSearch('qwxbilinmez'); const has = !!document.querySelector('#addMedSuggest [data-med-ai]'); window.isVitaAIAvailable = real; closeAddMedicationModal(); return has; });
ok(!noAi, 'Yapay zekâ kullanılamıyorsa "Yapay zekâya sor" görünmez');
ok(!errs.length, 'Sayfa hatası yok', errs.slice(0, 3));
await b.close();
console.log(fail ? `\n${fail} denetim BAŞARISIZ` : '\nTüm denetimler geçti');
process.exit(fail ? 1 : 0);

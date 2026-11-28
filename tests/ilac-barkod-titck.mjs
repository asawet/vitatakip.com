/* TİTCK ruhsatlı ilaç listesi (data/tr-ilac-barkod.json) + ilaç karekodu (GS1) + ATC'den ilaç sınıfı.
   Barkod → ilaç adı / etken madde / ATC; karekoddan son kullanma tarihi ve parti; listede anahtar kelimesi olmayan
   marka (Plasorin = varfarin) ATC sayesinde etkileşim kurallarına bağlanır; son kullanma göstergesi.
   Çalıştırma: VT_PORT=8090 node tests/ilac-barkod-titck.mjs */
import { boot, sleep } from './lib.mjs';

const { b, p, errs } = await boot();
const results = []; const log = (n, ok, d) => { results.push(ok); console.log((ok ? 'OK   ' : 'FAIL ') + n + (d ? ' -> ' + d : '')); };
await p.evaluate(() => { try { closeProfileModal(); } catch (e) {} try { finishVitaSpotlightTour(true); } catch (e) {} });
const PLASORIN = '8699369070247', ARVELES = '8699832090055';

/* 1) Açılışta liste inmez (yalnız ihtiyaçta) */
const pre = await p.evaluate(() => performance.getEntriesByType('resource').some(r => /tr-ilac-barkod\.json/.test(r.name)));
log('TİTCK listesi açılışta indirilmez', pre === false);

/* 2) Karekod çözümleme: ham (GS ayraçlı) ve insan okunur biçim; gün "00" = ayın son günü */
const gs = await p.evaluate(() => [
  parseVitaGs1('01086993690702472112345ABCDE\x1d17270300' + '10LOT42A'),
  parseVitaGs1('(01)08699369070247(17)261115(10)P-77'),
  parseVitaGs1(']d2010869936907024717281231\x1d10X1')
]);
log('Karekod (ham): GTIN, son kullanma 2027-03-31 (gün 00 → ayın son günü), parti', gs[0].gtin === '08699369070247' && gs[0].expiry === '2027-03-31' && gs[0].lot === 'LOT42A', JSON.stringify(gs[0]));
log('Karekod (insan okunur) ve sembol önekli biçim', gs[1].expiry === '2026-11-15' && gs[1].lot === 'P-77' && gs[2].expiry === '2028-12-31' && gs[2].lot === 'X1', JSON.stringify([gs[1], gs[2]]));

/* 3) Barkod araması: TİTCK listesinden ad, etken madde, ATC, sınıf */
const lk = await p.evaluate(async bc => { const r = await lookupVitaBarcode('medication', bc); return { found: r.found, source: r.source, label: r.sourceLabel, item: r.item && { ad: r.item.urunAdi, etken: r.item.etkenMadde, atc: r.item.atc, kat: r.item.kategori } }; }, PLASORIN);
log('Plasorin barkodu TİTCK listesinde bulunur (ad, etken madde varfarin, ATC B01AA03, "Kan sulandırıcı")', lk.found && lk.source === 'titck' && /Plasorin/.test(lk.item.ad) && /Varfarin/i.test(lk.item.etken) && lk.item.atc === 'B01AA03' && lk.item.kategori !== '' && /Kan sulandırıcı/.test(lk.item.kat) && /TİTCK/.test(lk.label), JSON.stringify(lk));
const loaded = await p.evaluate(() => performance.getEntriesByType('resource').some(r => /tr-ilac-barkod\.json/.test(r.name)));
log('Liste ilk ilaç aramasında iner', loaded);

/* 4) ATC → sınıf eşlemesi */
const cls = await p.evaluate(() => ({
  w: vitaAtcToClasses('B01AA03', 'Varfarin').map(c => c.code), ppi: vitaAtcToClasses('A02BC05', '').map(c => c.code),
  combo: vitaAtcToClasses('C09DA03', 'Valsartan, Hidroklorotiyazid').map(c => c.code), nsaid: vitaAtcToClasses('M01AE17', '').map(c => c.code),
  metf: vitaAtcToClasses('A10BD07', 'Sitagliptin, Metformin').map(c => c.code), noMetf: vitaAtcToClasses('A10BD06', 'Glimepirid, Pioglitazon').map(c => c.code)
}));
log('ATC → sınıf: varfarin, PPI, kombine tansiyon (ACE/ARB + diüretik), NSAİİ, metforminli kombinasyon', cls.w.join() === 'blood_thinner' && cls.ppi.join() === 'ppi' && cls.combo.includes('ace_arb') && cls.combo.includes('diuretic') && cls.nsaid.join() === 'nsaid' && cls.metf.join() === 'metformin' && cls.noMetf.length === 0, JSON.stringify(cls));

/* 5) İlaç Ekle akışı: karekod okutulur → ad + son kullanma + parti dolar → kaydedilince ATC/SKT/parti saklanır */
const add = await p.evaluate(async () => {
  navigateToView('view-add-medication'); await new Promise(r => setTimeout(r, 300));
  const raw = '01086993690702472199XY\x1d17270300' + '10LOT42A';
  const key = vitaAcceptScannedCode(raw);
  await lookupAddMedBarcode(key);
  const f = { key, name: document.getElementById('addMedName').value, exp: document.getElementById('addMedExpiry').value, lot: document.getElementById('addMedLot').value, status: document.getElementById('addMedStatus').textContent };
  const med = commitAddMedication();
  return { f, med: med && { atc: med.atc, skt: med.skt, lot: med.lot, kat: med.kategori } };
});
log('Karekod okutulunca ad, son kullanma ve parti forma dolar; durum notu gösterilir', /Plasorin/.test(add.f.name) && add.f.exp === '2027-03-31' && add.f.lot === 'LOT42A' && /Karekoddan okundu/.test(add.f.status), JSON.stringify(add.f).slice(0, 220));
log('Kaydedilen ilaçta ATC, son kullanma ve parti saklanır', add.med && add.med.atc === 'B01AA03' && add.med.skt === '2027-03-31' && add.med.lot === 'LOT42A', JSON.stringify(add.med));

/* 6) Anahtar kelime listesinde olmayan marka ATC sayesinde kurallara bağlanır: Plasorin (varfarin) + Ginkgo */
const ix = await p.evaluate(() => {
  state.user.chronic = []; state.user.medications = state.medications.map(m => m.name);
  state.supplements = [{ id: 'g1', name: 'Ginkgo Biloba', timing: 'Sabah' }];
  const codes = getActiveUserMedicationCodesAndLabels();
  const list = evaluateClinicalDrugNutrientInteractions(null).interactions.map(x => x.ruleId);
  return { codes: codes.activeCodes, label: codes.matchedLabelsByCode.blood_thinner, list };
});
log('Plasorin (anahtar kelimede yok) ATC ile "kan sulandırıcı" sayılır; Ginkgo ile kanama uyarısı çıkar', ix.codes.includes('blood_thinner') && /Plasorin/.test(ix.label || '') && ix.list.includes('DN_BLOOD_THINNER_GINKGO'), JSON.stringify(ix));

/* 7) NSAİİ (Arveles, M01AE17) + yüksek kreatinin → böbrek uyarısı */
const kid = await p.evaluate(async bc => {
  const r = await lookupVitaBarcode('medication', bc);
  addVitaMedication({ name: r.item.urunAdi, barcode: bc, atc: r.item.atc, etkenMadde: r.item.etkenMadde, frequency: 'gunde1' });
  state.user.gender = 'E'; state.user.age = 60;
  return JSON.stringify(parseKidneyFunctionAndCompareMedications({ creatinine: 2.4 }, { renderUI: false }) || {}).includes('NSAİİ');
}, ARVELES);
log('Arveles (NSAİİ, ATC M01AE17) + kreatinin 2,4 → böbrek uyarısı', kid);

/* 8) Ad aramasında TİTCK ürünleri önerilir */
const sg = await p.evaluate(async () => {
  const inp = document.getElementById('addMedSearchInput'); inp.value = 'plasorin'; addMedSearch('plasorin'); await new Promise(r => setTimeout(r, 300));
  return [...document.querySelectorAll('#addMedSuggest [data-med-pick] b')].map(x => x.textContent);
});
log('"plasorin" yazınca TİTCK listesinden öneriler gelir', sg.length > 0 && sg.every(t => /Plasorin/.test(t)), JSON.stringify(sg.slice(0, 3)));

/* 9) Son kullanma göstergesi: geçmiş tarih kırmızı, 30 gün içi sarı; not satırında da listelenir */
const exp = await p.evaluate(() => {
  const d = n => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
  state.medications.forEach((m, i) => { m.skt = i === 0 ? d(-3) : d(12); });
  renderTodayMedications();
  return { expired: document.querySelectorAll('#todayMedsList .vtm-skt.is-expired').length, soon: document.querySelectorAll('#todayMedsList .vtm-skt.is-soon').length, note: document.getElementById('todayMedsNote').textContent, info: vitaMedExpiryInfo({ skt: d(100) }).state };
});
log('Son kullanma: geçmiş tarih "geçti", 12 gün "yaklaşıyor"; uzak tarih "uygun"; uyarı not satırında', exp.expired >= 1 && exp.soon >= 1 && /Son kullanma/.test(exp.note) && exp.info === 'ok', JSON.stringify(exp));

log('Sayfa hatası yok', errs.length === 0, errs.join(' | '));
const okc = results.filter(Boolean).length;
console.log(`ÖZET ${okc}/${results.length} geçti`);
await b.close();
process.exit(okc === results.length ? 0 : 1);

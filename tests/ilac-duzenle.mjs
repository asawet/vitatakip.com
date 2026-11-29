/* İlaç düzenleme (TestSprite TC036 bulgusu: ilaçta "Düzenle" yoktu).
   - Bugünkü doz kartında kalem düğmesi → İlaç Ekle sayfası dolu açılır ("İlacı Düzenle", şerit, arama gizli)
   - Kaydet: aynı kayıt güncellenir (kimlik / eklenme zamanı korunur), saati değişen dozun "Aldım" işareti silinir
   - "Gerektiğinde" ilaç not satırından düzenlenir; yeni ilaç eklemede düzenleme modu kalmaz
   Çalıştırma: VT_PORT=8090 node tests/ilac-duzenle.mjs */
import { boot, sleep } from './lib.mjs';
const { b, p, errs } = await boot();
await p.setViewport({ width: 390, height: 844 }); p.setDefaultTimeout(20000); p.on('dialog', d => d.accept());
const results = []; const log = (n, ok, d) => { results.push(ok); console.log((ok ? 'OK   ' : 'FAIL ') + n + (d ? ' -> ' + d : '')); };
await p.evaluate(() => { try { closeProfileModal(); } catch (e) {} try { finishVitaSpotlightTour(true); } catch (e) {} navigateToView('view-home'); });
await sleep(400);

// Hazırlık: her gün 09:00 Parol (1 tablet) — bugünkü doz "Aldım"; gerektiğinde Arveles
const prep = await p.evaluate(() => {
  state.medications = [];
  const m = addVitaMedication({ name: 'Parol', frequency: 'gunde1', clocks: ['09:00'], dose: 1, unit: 'tablet', form: 'Tablet', aclikDurumu: 'Tok karnına' });
  addVitaMedication({ name: 'Arveles', frequency: 'gerektiginde', clocks: [] });
  setVitaMedicationDoseTaken(m.id, '09:00', true);
  renderTodayMedications();
  return { id: m.id, addedAt: m.addedAt, edit: !!document.querySelector(`#todayMedsList .vsc-edit[onclick*="${m.id}"]`) };
});
log('Bugünkü doz kartında "Düzenle" (kalem) düğmesi var', prep.edit);

await p.evaluate(id => document.querySelector(`#todayMedsList .vsc-edit[onclick*="${id}"]`).click(), prep.id); await sleep(400);
const s1 = await p.evaluate(() => ({
  tab: state.activeTab, title: vamTitle.textContent, banner: (document.getElementById('addMedEditBanner') || {}).textContent || '',
  findHidden: document.getElementById('addMedFindSection').classList.contains('hidden'), btn: document.querySelector('#btnCommitAddMedication span').textContent,
  name: addMedName.value, dose: addMedDose.value, unit: addMedUnit.value, hunger: addMedHunger.value, form: addMedForm.value, plan: JSON.stringify(VitaMedPage.getPlan().vakits)
}));
log('Düzenleme sayfası dolu açılır: başlık, şerit, arama gizli, "Değişiklikleri kaydet"', s1.tab === 'view-add-medication' && s1.title === 'İlacı Düzenle' && /Parol düzenleniyor/.test(s1.banner) && s1.findHidden && s1.btn === 'Değişiklikleri kaydet', JSON.stringify(s1));
log('Mevcut değerler forma gelir (ad, doz, birim, aç/tok, form, saat)', s1.name === 'Parol' && s1.dose === '1' && s1.unit === 'tablet' && s1.hunger === 'Tok karnına' && s1.form === 'Tablet' && /09:00/.test(s1.plan), JSON.stringify(s1));

// 21:00'e al, doz 2
await p.evaluate(() => { VitaMedPage.setPlan({ freq: 'daily', vakits: ['Akşam'] }); VitaMedPage.setClocks(['21:00']); addMedDose.value = '2'; commitAddMedication(); });
await sleep(500);
const s2 = await p.evaluate(id => { const m = state.medications.filter(x => x.name === 'Parol'); const t = readVitaMedTaken().doses[id] || {}; return { n: m.length, id: m[0] && m[0].id, addedAt: m[0] && m[0].addedAt, clocks: m[0] && m[0].clocks, dose: m[0] && m[0].dose, taken09: Boolean(t['09:00']), tab: state.activeTab, list: document.getElementById('todayMedsList').innerText.replace(/\s+/g, ' ') }; }, prep.id);
log('Kaydedince aynı kayıt güncellenir (kimlik ve eklenme zamanı aynı, kopya yok)', s2.n === 1 && s2.id === prep.id && s2.addedAt === prep.addedAt, JSON.stringify({ n: s2.n, id: s2.id === prep.id }));
log('Yeni saat (21:00) ve doz (2) kaydedilir; listede görünür', JSON.stringify(s2.clocks) === '["21:00"]' && s2.dose === 2 && /21:00/.test(s2.list) && !/09:00/.test(s2.list), JSON.stringify({ clocks: s2.clocks, dose: s2.dose }));
log('Saati değişen dozun eski "Aldım" işareti silinir; Ana Sayfa\'ya dönülür', !s2.taken09 && s2.tab === 'view-home', JSON.stringify({ taken09: s2.taken09, tab: s2.tab }));

// Gerektiğinde ilaç: not satırından düzenleme, ad değişikliği
const s3 = await p.evaluate(() => { const b = [...document.querySelectorAll('#todayMedsNote .vtm-note-edit')].find(x => /Arveles/.test(x.textContent)); if (!b) return { btn: false }; b.click(); return { btn: true }; });
await sleep(300);
const s3b = await p.evaluate(() => ({ title: vamTitle.textContent, prn: VitaMedPage.getPlan().freq }));
await p.evaluate(() => { addMedName.value = 'Arveles 25 mg'; commitAddMedication(); }); await sleep(400);
const s3c = await p.evaluate(() => state.medications.map(m => m.name + ':' + m.frequency));
log('"Gerektiğinde" ilaç not satırındaki adından düzenlenir; ad değişikliği kaydedilir', s3.btn && s3b.title === 'İlacı Düzenle' && s3b.prn === 'prn' && s3c.includes('Arveles 25 mg:gerektiginde') && !s3c.includes('Arveles:gerektiginde'), JSON.stringify({ s3b, s3c }));

// Yeni ilaç eklemede düzenleme modu kalmaz
await p.evaluate(() => openAddMedicationModal()); await sleep(300);
const s4 = await p.evaluate(() => ({ title: vamTitle.textContent, banner: !document.getElementById('addMedEditBanner') || document.getElementById('addMedEditBanner').classList.contains('hidden'), find: !document.getElementById('addMedFindSection').classList.contains('hidden'), btn: document.querySelector('#btnCommitAddMedication span').textContent, name: addMedName.value }));
log('"İlaç Ekle" yeniden açılınca normal mod (boş form, arama görünür)', s4.title === 'İlaç Ekle' && s4.banner && s4.find && s4.btn === 'Ben bu ilacı kullanıyorum' && s4.name === '', JSON.stringify(s4));
await p.evaluate(() => closeAddMedicationModal());

log('Sayfa hatası yok', errs.length === 0, errs.slice(0, 3).join(' | '));
console.log(`ÖZET ${results.filter(Boolean).length}/${results.length}`);
await b.close();

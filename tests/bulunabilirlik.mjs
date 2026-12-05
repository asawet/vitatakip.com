/* TestSprite bulunabilirlik bulguları (TC042, TC069, TC071). Sahte bulutla.
   - Kontrol ölçümü hatırlatıcısı Tahliller ekranının üstünde de görünür (düşük değer kaydedilince); metin güncel
     (hesapta saklanır, push); iki kart aynı anda sayfadayken seçim tıklanan kartın içinden okunur
   - "Doktoruma notlarım": rapordaki alan yeni adıyla; Rapor > Doktorum'da aynı kayda yazan kart (iki yön eşit)
   - Yan menü "Doktorum" kısayolu: hasta hesabında görünür, Doktorum sekmesini açar; doktor hesabında gizli
   Çalıştırma: VT_PORT=8090 node tests/bulunabilirlik.mjs */
import { boot, sleep } from './lib.mjs';
import { fakeCloudPreload } from './bulut-sahte.mjs';

const { b, p, errs } = await boot({ register: false, preload: fakeCloudPreload });
await p.setViewport({ width: 390, height: 844 }); p.setDefaultTimeout(20000); p.on('dialog', d => d.accept());
const results = []; const log = (n, ok, d) => { results.push(ok); console.log((ok ? 'OK   ' : 'FAIL ') + n + (d ? ' -> ' + d : '')); };
const fill = (id, v) => p.evaluate((id, v) => { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); }, id, v);
async function signup(acct, name, id) {
  await p.evaluate(a => { openAuthModal(); VitaAuthUI.showCloud(); VitaAuthUI.setAcct(a); VitaAuthUI.setMode('register'); }, acct);
  await fill('cloudInputFullName', name); await fill('cloudInputIdentifier', id); await fill('cloudInputPassword', 'parola123'); await fill('cloudInputPasswordConfirm', 'parola123');
  await p.evaluate(a => { if (a === 'doctor') cloudDoctorConsentCheckbox.checked = true; else cloudConsentCheckbox.checked = true; document.getElementById('cloudSubmitBtn').click(); }, acct);
  await sleep(1500);
  await p.evaluate(() => { try { if (!recoveryCodeBox.classList.contains('hidden')) { recoveryAckCheckbox.click(); recoveryContinueBtn.click(); } } catch (e) {} });
  await sleep(500); await p.evaluate(() => { try { closeProfileModal(); } catch (e) {} try { finishVitaSpotlightTour(true); } catch (e) {} });
}

await signup('patient', 'Pelin Hasta', 'pelin');

/* 1) Kontrol hatırlatıcısı Tahliller ekranında */
await p.evaluate(() => { navigateToView('view-labs'); const i = document.getElementById('inputLabD3'); i.value = '12'; i.dispatchEvent(new Event('input', { bubbles: true })); saveCurrentLabRecordWithDate(); });
await sleep(1200);
const r1 = await p.evaluate(() => { const c = document.getElementById('vitaRecheckCardLabs'); return { card: !!c, inLabs: !!(c && c.closest('#view-labs')), text: c ? c.innerText.replace(/\s+/g, ' ') : '' }; });
log('Düşük D vitamini kaydedilince Tahliller ekranında kontrol hatırlatıcısı kartı çıkar', r1.card && r1.inLabs && /Hatırlatıcı kur/.test(r1.text) && /Vitamin D/i.test(r1.text), r1.text.slice(0, 140));
log('Kart metni güncel: "hesabınızda saklanır", uygulama kapalıyken de hatırlatılır ("yalnızca bu cihazda" yok)', /hesabınızda saklanır/.test(r1.text) && /kapalıyken/.test(r1.text) && !/yalnızca bu cihazda/.test(r1.text));
// Sonuç sayfası kartı da DOM'a gelsin (iki kart aynı anda): Tahliller kartında 8 hafta seç
await p.evaluate(() => { try { renderVitaSimple(); } catch (e) {} navigateToView('view-labs'); });
await sleep(500);
const both = await p.evaluate(() => ({ clinical: !!document.getElementById('vitaRecheckCard'), labs: !!document.getElementById('vitaRecheckCardLabs') }));
await p.evaluate(() => { const c = document.getElementById('vitaRecheckCardLabs'); c.querySelector('[data-vrc="weeks"]').value = '8'; c.querySelector('[data-vrc="set"]').click(); });
await sleep(600);
const r2 = await p.evaluate(() => { const l = VitaRecheck.load(); const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + 56); const iso = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); /* yerel tarih: toISOString UTC'dir, gece 00-03 arası bir gün geri kayardı */ return { n: l.length, due: l[0] && l[0].due, want: iso, card: document.getElementById('vitaRecheckCardLabs')?.innerText.replace(/\s+/g, ' ') || '' }; });
log('İki kart aynı anda sayfadayken seçim tıklanan karttan okunur (8 hafta)', both.labs && r2.n === 1 && r2.due === r2.want, JSON.stringify({ both, due: r2.due, want: r2.want }));
log('Kurulunca kart "Hatırlatıcı kuruldu" + takvime ekle / kaldır gösterir', /Hatırlatıcı kuruldu/.test(r2.card) && /Takvime/.test(r2.card) && /kaldır/.test(r2.card), r2.card.slice(0, 140));

/* 2) "Doktoruma notlarım" */
const lbl = await p.evaluate(() => document.querySelector('label[for="doctorNotesInput"]').textContent.trim());
log('Rapordaki alanın adı "Doktoruma notlarım"', lbl === 'Doktoruma notlarım:', lbl);
await p.evaluate(() => VitaDoctors.open()); await sleep(800);
const m1 = await p.evaluate(() => ({ box: !!document.getElementById('doctorNotesMirror') && document.getElementById('doctorNotesMirror').getClientRects().length > 0 }));
await p.evaluate(() => { const m = document.getElementById('doctorNotesMirror'); m.value = 'Baş ağrım arttı'; m.dispatchEvent(new Event('input', { bubbles: true })); });
await sleep(300);
const m2 = await p.evaluate(() => ({ report: document.getElementById('doctorNotesInput').value, stored: localStorage.getItem('vitatakip_notes_' + activeUserId) }));
log('Doktorum sekmesinde "Doktoruma notlarım" kartı görünür; yazılan not rapordaki alana ve kayda gider', m1.box && m2.report === 'Baş ağrım arttı' && m2.stored === 'Baş ağrım arttı', JSON.stringify(m2));
await p.evaluate(() => { VitaDoctors.setReportTab('report'); const r = document.getElementById('doctorNotesInput'); r.value = 'Baş ağrım geçti'; r.dispatchEvent(new Event('input', { bubbles: true })); VitaDoctors.setReportTab('doctors'); });
await sleep(300);
log('Rapordaki alanda değiştirilen not Doktorum kartına yansır', (await p.evaluate(() => document.getElementById('doctorNotesMirror').value)) === 'Baş ağrım geçti');

/* 3) Yan menü kısayolu */
await p.evaluate(() => navigateToView('view-home')); await sleep(300);
const d1 = await p.evaluate(() => !document.getElementById('drawer-nav-doktorum').classList.contains('hidden'));
await p.evaluate(() => document.getElementById('drawer-nav-doktorum').click()); await sleep(600);
const d2 = await p.evaluate(() => ({ tab: state.activeTab, doctorsTab: !document.getElementById('reportTab-doctors').classList.contains('hidden') }));
log('Hasta hesabında yan menüde "Doktorum" var; dokununca Rapor > Doktorum açılır', d1 && d2.tab === 'view-report' && d2.doctorsTab, JSON.stringify({ d1, ...d2 }));
await p.evaluate(() => handleLogout()); await sleep(500);
await signup('doctor', 'Dr. Ayşe Kaya', 'dr_ayse'); await sleep(500);
log('Doktor hesabında yan menüde "Doktorum" gizli', await p.evaluate(() => document.getElementById('drawer-nav-doktorum').classList.contains('hidden')));

log('Sayfa hatası yok', errs.length === 0, errs.slice(0, 3).join(' | '));
console.log(`ÖZET ${results.filter(Boolean).length}/${results.length}`);
await b.close();

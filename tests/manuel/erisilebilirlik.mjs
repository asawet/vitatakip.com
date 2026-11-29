/* ERİŞİLEBİLİRLİK DENETİMİ (axe-core, WCAG 2.0/2.1/2.2 A–AA): 19 ekran (yasal onay, giriş, hastanın bütün ekranları,
   ekleme sayfaları, profil, rehber kartı, günlük özet, tıbbi çekmece, doktor paneli ve hasta ayrıntısı, tanıtım sayfası).
   Demo hesaplarla (tests/manuel/.demo-hesaplar.json) yalnız gezinir, veri değiştirmez. Tema: light | dark.
   AXE_JS=<axe-core/axe.min.js> VT_PORT=8090 node tests/manuel/erisilebilirlik.mjs [light|dark]
   2026-11-29: iki temada da 19 ekran temiz (düzeltilenler: düğme adları ↔ görünen yazı, karşıtlık, koyu temada doktor
   paneli satırları, günlük özet sekme yapısı). */
import fs from 'fs';
import { boot, sleep } from '../lib.mjs';
if (!process.env.AXE_JS) { console.log('AXE_JS=<axe-core/axe.min.js yolu> gerekli (npm i axe-core)'); process.exit(1); }
const AXE = fs.readFileSync(process.env.AXE_JS, 'utf8');
const acc = JSON.parse(fs.readFileSync(new URL('./.demo-hesaplar.json', import.meta.url), 'utf8'));
const theme = process.argv[2] || 'light';
const seen = new Set();
async function scan(p, name) {
  await p.evaluate(AXE);
  const r = await p.evaluate(async () => (await axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] }, resultTypes: ['violations'] })).violations.map(v => ({ id: v.id, nodes: v.nodes.map(x => x.target.join(' ') + ' :: ' + (x.failureSummary || '').replace(/\s+/g, ' ').replace('Fix any of the following: ', '').slice(0, 150)) })));
  let line = '## ' + name + ' ' + (r.length ? r.map(v => v.id + '(' + v.nodes.length + ')').join(', ') : 'temiz'); console.log(line);
  r.forEach(v => v.nodes.forEach(n => { const k = v.id + n.split(' :: ')[0]; if (!seen.has(k)) { seen.add(k); console.log('     ', v.id, n); } }));
}
const fill = (p, id, v) => p.evaluate((id, v) => { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); }, id, v);
const { b, p, errs } = await boot({ register: false }); p.on('dialog', d => d.accept());
await p.setViewport({ width: 390, height: 844 });
await p.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: theme }]);
await p.evaluate(t => { localStorage.setItem('vitatakip_theme', t); localStorage.removeItem('vitatakip_legal_accepted'); }, theme); await p.reload({ waitUntil: 'networkidle2' }); await sleep(1500);
await scan(p, 'yasal-onay');
await p.evaluate(() => { localStorage.setItem('vitatakip_legal_accepted', 'true'); }); await p.reload({ waitUntil: 'networkidle2' }); await sleep(1500);
await scan(p, 'giris-penceresi');
for (const k of ['ayse', 'zeynep']) {
  const a = acc[k];
  await p.evaluate(() => { openAuthModal(); VitaAuthUI.showCloud(); VitaAuthUI.setMode('login'); });
  await fill(p, 'cloudInputIdentifier', a.username); await fill(p, 'cloudInputPassword', a.password);
  await p.evaluate(() => document.getElementById('cloudSubmitBtn').click()); await sleep(7000);
  await p.evaluate(() => { try { closeProfileModal(); } catch (e) {} try { finishVitaSpotlightTour(true); } catch (e) {} });
  const views = k === 'ayse' ? [['ana-sayfa', "navigateToView('view-home')"], ['ilaclarim', "navigateToView('view-home'); VitaHomeTabs.show(1)"], ['tahliller', "navigateToView('view-labs')"], ['neyimvar', "navigateToView('view-neyim')"], ['klinik-analiz', "navigateToView('view-clinical-results')"], ['rapor', "navigateToView('view-report'); VitaDoctors.setReportTab('report')"], ['doktorum', "VitaDoctors.open()"], ['ayarlar', "navigateToView('view-settings')"], ['takviye-ekle', "openAddSupplementModal()"], ['ilac-ekle', "closeAddSupplementModal(); openAddMedicationModal()"], ['profil', "closeAddMedicationModal(); openProfileModal(true)"], ['rehber-karti', "closeProfileModal(); VitaSunum.open()"], ['gunluk-ozet', "toggleDailySummaryPanel(true)"], ['tibbi-cekmece', "toggleDailySummaryPanel(false); document.getElementById('vitaMedicalStrip').click()"]]
    : [['doktor-paneli', "navigateToView('view-doctor')"], ['doktor-hasta', "[...document.querySelectorAll('#vdpPatientList .vdp-patient')][0].click()"]];
  for (const [n, js] of views) { await p.evaluate(js); await sleep(1500); await scan(p, n); }
  await p.evaluate(() => { try { closeMedicalDrawer(); } catch (e) {} handleLogout(); }); await sleep(1500);
}
await p.goto('http://localhost:' + (process.env.VT_PORT || 8080) + '/tanitim/', { waitUntil: 'networkidle2' }); await scan(p, 'tanitim');
console.log('sayfa hataları:', errs.filter(e => !/Failed to load/.test(e)).slice(0, 3).join(' | ') || 'yok');
await b.close();

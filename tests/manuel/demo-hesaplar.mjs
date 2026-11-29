/* SUNUM DEMO HESAPLARI (gerçek sunucu): 2 hasta + 1 onaylı doktor, gerçekçi örnek verilerle.
   Aşamalar:
     node tests/manuel/demo-hesaplar.mjs ac     → hesapları açar (kayıt bilgisinde demo_rehber), şifreleri
                                                 tests/manuel/.demo-hesaplar.json'a yazar (git'e gitmez)
     (SQL: doktoru onayla — betik çıktısındaki komut)
     VT_PORT=8090 node tests/manuel/demo-hesaplar.mjs doldur → uygulama üzerinden giriş yapıp verileri girer,
                                                 hastalar doktora kodla izin verir, doktor not yazar, hasta yanıtlar
   Rehberler: js/sunum-rehberi.js — vaka rehberi hasta1 = Ayşe, hasta2 = Mehmet (demo_rehber); Dr. Zeynep her doktor
   gibi Doktor Rehberi'ni görür (account_type). Kişiler kurgusaldır. */
import fs from 'fs';
const URL_ = 'https://lwcdtfwtecomsvucmipp.supabase.co';
const KEY = 'sb_publishable_uEuZcSl_XxSXxhy3rHSvmQ_LvrX4lMo'; // herkese açık anahtar (js/bulut.js)
const FILE = new URL('./.demo-hesaplar.json', import.meta.url);
const ACCOUNTS = [
  { k: 'ayse', username: 'demo_ayse', full_name: 'Ayşe Yılmaz', guide: 'hasta1', type: 'patient' },
  { k: 'mehmet', username: 'demo_mehmet', full_name: 'Mehmet Kaya', guide: 'hasta2', type: 'patient' },
  { k: 'zeynep', username: 'demo_drzeynep', full_name: 'Dr. Zeynep Arslan', guide: 'doktor', type: 'doctor' }
];
const mode = process.argv[2];

if (mode === 'ac') {
  const pw = () => { const a = 'abcdefghjkmnpqrstuvwxyz', d = '23456789'; let s = 'Sunum-'; for (let i = 0; i < 4; i++) s += a[Math.floor(Math.random() * a.length)]; for (let i = 0; i < 4; i++) s += d[Math.floor(Math.random() * d.length)]; return s; };
  const out = {};
  for (const a of ACCOUNTS) {
    const password = pw();
    const data = { full_name: a.full_name, username: a.username, demo_rehber: a.guide }; if (a.type === 'doctor') data.account_type = 'doctor';
    const r = await fetch(URL_ + '/auth/v1/signup', { method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: `${a.username}@hesap.vitatakip.com.tr`, password, data }) });
    const j = await r.json();
    if (!j.access_token) { console.log('AÇILMADI', a.username, r.status, JSON.stringify(j).slice(0, 160)); continue; }
    out[a.k] = { username: a.username, password, id: j.user.id };
    console.log('açıldı', a.username);
  }
  fs.writeFileSync(FILE, JSON.stringify(out, null, 2));
  if (out.zeynep) console.log(`\nSQL: update public.profiles set doctor_verified = true where id = '${out.zeynep.id}';`);
  process.exit(0);
}
if (mode !== 'doldur') { console.log('kullanım: ac | doldur'); process.exit(1); }

const { boot, sleep } = await import('../lib.mjs');
const acc = JSON.parse(fs.readFileSync(FILE, 'utf8'));
const { b, p, errs } = await boot({ register: false });
await p.setViewport({ width: 390, height: 844 }); p.setDefaultTimeout(30000); p.on('dialog', d => d.accept());
const fill = (id, v) => p.evaluate((id, v) => { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); }, id, v);
const close = () => p.evaluate(() => { try { if (!recoveryCodeBox.classList.contains('hidden')) { recoveryAckCheckbox.click(); recoveryContinueBtn.click(); } } catch (e) {} try { closeProfileModal(); } catch (e) {} try { finishVitaSpotlightTour(true); } catch (e) {} });
async function login(a) {
  await p.evaluate(() => { openAuthModal(); VitaAuthUI.showCloud(); VitaAuthUI.setMode('login'); });
  await fill('cloudInputIdentifier', a.username); await fill('cloudInputPassword', a.password);
  await p.evaluate(() => document.getElementById('cloudSubmitBtn').click());
  for (let i = 0; i < 40; i++) { await sleep(500); if (await p.evaluate(id => activeUserId === id, a.id)) break; }
  await sleep(2500); await close(); await sleep(500);
  const ok = await p.evaluate(id => activeUserId === id, a.id); if (!ok) throw new Error('giriş olmadı: ' + a.username);
}
const logout = async () => { await p.evaluate(() => VitaSync.flush()); await sleep(1500); await p.evaluate(() => handleLogout()); await sleep(1200); };
const rpc = (fn, args) => p.evaluate(async (fn, args) => { const c = await VitaCloud.getClient(); const r = await c.rpc(fn, args); return { e: r.error && r.error.message, d: r.data }; }, fn, args);
const ins = (table, row) => p.evaluate(async (t, row) => { const c = await VitaCloud.getClient(); const r = await c.from(t).insert(row).select(); return { e: r.error && r.error.message, d: r.data }; }, table, row);

/* Ortak veri girişi: profil, takviye, ilaç, iki tarihli tahlil, belirtiler, doktora not */
async function seed(spec) {
  await p.evaluate(async (S) => {
    state.user = { ...state.user, ...S.user };
    try { recalculateUserBmi(); } catch (e) {}
    const stamp = Date.now();
    state.supplements = S.sups.map((s, i) => ({
      id: `sup_demo_${stamp}_${i}`, groupId: `grp_demo_${stamp}_${i}`, name: s.name, barcode: '', markaEtken: null, formKey: null, sablonKey: null,
      selectedForm: s.form || 'Tablet', timing: s.timing, scheduleTime: s.time, doseText: s.dose, dozBirimi: 'tablet', aclikDurumu: s.hunger || null,
      toplamKutuAdedi: s.box, kalanAdet: s.left, gunlukDoz: 1, subText: 'Hekim Tavsiyeli Tanımlama', instruction: '', addedDate: stamp - 20 * 864e5,
      taken: false, skippedOn: null, scheduleDays: [0, 1, 2, 3, 4, 5, 6]
    }));
    state.medications = [];
    (S.meds || []).forEach(m => addVitaMedication(m));
    try { syncVitaProfileFromMedications(); } catch (e) {}
    if (!(state.selectedSymptoms instanceof Set)) state.selectedSymptoms = new Set();
    state.selectedSymptoms.clear(); S.symptoms.forEach(k => state.selectedSymptoms.add(k));
    try { saveDoctorNotes(S.notes); } catch (e) {}
    saveState();
  }, spec);
  for (const [date, vals] of spec.labs) {
    await p.evaluate((date, vals) => {
      navigateToView('view-labs');
      document.querySelectorAll('#view-labs input[id^="inputLab"]').forEach(i => { if (i.id !== 'inputLabDate') i.value = ''; });
      const d = document.getElementById('inputLabDate'); d.value = date; d.dispatchEvent(new Event('input', { bubbles: true }));
      Object.entries(vals).forEach(([id, v]) => { const e = document.getElementById(id); if (e) { e.value = String(v); e.dispatchEvent(new Event('input', { bubbles: true })); } });
      saveCurrentLabRecordWithDate();
    }, date, vals);
    await sleep(900);
  }
  await p.evaluate(() => { try { renderAllAppViews(); } catch (e) {} navigateToView('view-home'); });
  await p.evaluate(() => VitaSync.flush()); await sleep(2500);
}

const today = new Date(); const iso = d => d.toISOString().slice(0, 10);
const daysAgo = n => { const d = new Date(today); d.setDate(d.getDate() - n); return iso(d); };

const AYSE = {
  user: { name: 'Ayşe Yılmaz', age: 29, gender: 'K', height: 165, weight: 58, chronic: [] },
  sups: [
    { name: 'D3 Vitamini 1000 IU', timing: 'Sabah', time: '09:00', dose: '1 tablet', box: 60, left: 41 },
    { name: 'B12 Vitamini 1000 mcg', timing: 'Sabah', time: '09:00', dose: '1 tablet', box: 30, left: 18 },
    { name: 'Demir (Ferro) 80 mg', timing: 'Sabah', time: '09:00', dose: '1 tablet', box: 30, left: 4, hunger: 'Aç karnına' },
    { name: 'Kalsiyum 600 mg', timing: 'Sabah', time: '09:00', dose: '1 tablet', box: 60, left: 35 }
  ],
  symptoms: ['morning_fatigue', 'hair_loss', 'cold_extremities', 'brittle_nails'],
  notes: 'Son 2 aydır sabahları çok yorgun kalkıyorum, saç dökülmem arttı. Demiri kalsiyumla aynı anda içmem sorun olur mu?',
  labs: [
    [daysAgo(95), { inputLabD3: 14, inputLabB12: 180, inputLabFerritin: 9, inputLabHb: 11.4, inputLabMcv: 78 }],
    [daysAgo(9), { inputLabD3: 19, inputLabB12: 240, inputLabFerritin: 14, inputLabHb: 11.9, inputLabMcv: 80, inputLabFolate: 7.5, inputLabCalcium: 9.4, inputLabMg: 2.0 }]
  ]
};
const MEHMET = {
  user: { name: 'Mehmet Kaya', age: 64, gender: 'E', height: 176, weight: 84, chronic: ['blood_thinner', 'metformin', 'levothyroxine', 'diabetes', 'hypertension'] },
  sups: [
    { name: 'Omega-3 Balık Yağı 1000 mg', timing: 'Sabah', time: '09:00', dose: '1 kapsül', box: 60, left: 50, form: 'Kapsül' },
    { name: 'Kalsiyum + D3 Vitamini', timing: 'Sabah', time: '08:00', dose: '1 tablet', box: 30, left: 22 },
    { name: 'Magnezyum Sitrat', timing: 'Akşam', time: '21:00', dose: '1 tablet', box: 30, left: 12 }
  ],
  meds: [
    { name: 'Levotiron 100 mcg', frequency: 'gunde1', clocks: ['07:00'], dose: 1, unit: 'tablet', form: 'Tablet', aclikDurumu: 'Aç karnına', etkenMadde: 'Levotiroksin sodyum' },
    { name: 'Coumadin 5 mg', frequency: 'gunde1', clocks: ['20:00'], dose: 1, unit: 'tablet', form: 'Tablet', etkenMadde: 'Varfarin sodyum' },
    { name: 'Glifor 1000 mg', frequency: 'gunde2', clocks: ['08:30', '20:00'], dose: 1, unit: 'tablet', form: 'Tablet', aclikDurumu: 'Tok karnına', etkenMadde: 'Metformin hidroklorür' }
  ],
  symptoms: ['numbness', 'brain_fog', 'balance_difficulty'],
  notes: 'Akşamları ayaklarımda uyuşma oluyor. Balık yağını Coumadin ile kullanmamda sakınca var mı?',
  labs: [
    [daysAgo(120), { inputLabB12: 245, inputLabD3: 18, inputLabCreatinine: 1.1, inputLabHb: 14.1, inputLabCalcium: 9.3 }],
    [daysAgo(12), { inputLabB12: 190, inputLabD3: 24, inputLabCreatinine: 1.2, inputLabHb: 13.8, inputLabCalcium: 9.5, inputLabMg: 1.9, inputLabFolate: 6.8 }]
  ]
};

// Doktor kodu
await login(acc.zeynep);
const code = await p.evaluate(() => (VitaCloud.cachedProfile(activeUserId) || {}).doctor_code);
const verified = await p.evaluate(() => (VitaCloud.cachedProfile(activeUserId) || {}).doctor_verified);
console.log('doktor kodu', code, 'onaylı', verified);
await logout();

for (const [a, spec] of [[acc.ayse, AYSE], [acc.mehmet, MEHMET]]) {
  await login(a);
  await seed(spec);
  const g = await rpc('grant_doctor_access', { p_code: code });
  console.log(a.username, 'veri girildi; doktora izin:', JSON.stringify(g).slice(0, 120));
  await logout();
}

// Doktor notları
await login(acc.zeynep);
const n1 = await ins('doctor_notes', { doctor_id: acc.zeynep.id, patient_id: acc.mehmet.id, body: 'Mehmet Bey, B12 değeriniz düşmüş (190). Metformin uzun süre kullanımda B12 emilimini azaltabilir; kontrolde konuşalım. Omega-3 ile Coumadin birlikte kanama eğilimini artırabilir: dozu değiştirmeden önce INR ölçtürelim.' });
const n2 = await ins('doctor_notes', { doctor_id: acc.zeynep.id, patient_id: acc.ayse.id, body: 'Ayşe Hanım, ferritin hâlâ düşük. Demiri kalsiyumdan en az 2 saat ayrı, mümkünse C vitamini içeren bir içecekle alın. 8 hafta sonra ferritin ve hemogram tekrarı önerilir.' });
console.log('doktor notları', n1.e || 'ok', n2.e || 'ok');
await logout();

// Mehmet doktorun notuna yanıt verir
await login(acc.mehmet);
const noteId = n1.d && n1.d[0] && n1.d[0].id;
if (noteId) { const r = await ins('note_replies', { note_id: noteId, author_id: acc.mehmet.id, author_role: 'patient', body: 'Teşekkürler hocam, perşembe INR için hastaneye gideceğim. Balık yağını o zamana kadar bıraktım.' }); console.log('yanıt', r.e || 'ok'); }
await logout();

console.log('sayfa hataları:', errs.filter(e => !/Failed to load resource/.test(e)).slice(0, 5).join(' | ') || 'yok');
await b.close();

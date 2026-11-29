/* Bulut eşitleme: üç yönlü birleştirme (TestSprite TC028: iki cihaz aynı anda takviye ekleyince biri kayboluyordu).
   1) Kurallar (VitaSyncMerge.mergeRaw): iki tarafta ekleme, tek tarafta silme, alan bazında değişiklik, aynı alan
      çakışması (bu cihaz), tabansız (eski sürüm) birleşim, düz metin (birleştirilmez), iç içe nesneler
   2) Akış (sahte bulut): "öbür cihaz" buluta yazdıktan sonra bu cihaz gönderirken de çekerken de iki tarafın değişikliği korunur
   Çalıştırma: VT_PORT=8090 node tests/esitleme-birlestirme.mjs */
import { boot, sleep } from './lib.mjs';
import { fakeCloudPreload } from './bulut-sahte.mjs';

const { b, p, errs } = await boot({ register: false, preload: fakeCloudPreload });
await p.setViewport({ width: 390, height: 844 }); p.setDefaultTimeout(20000); p.on('dialog', d => d.accept());
const results = []; const log = (n, ok, d) => { results.push(ok); console.log((ok ? 'OK   ' : 'FAIL ') + n + (d ? ' -> ' + d : '')); };

/* 1) Kurallar */
const R = await p.evaluate(() => {
  const M = (b, l, r) => { const out = VitaSyncMerge.mergeRaw(b === null ? null : JSON.stringify(b), JSON.stringify(l), JSON.stringify(r)); return out === null ? null : JSON.parse(out); };
  const a = { id: 'a', name: 'D3', dose: 1 }, bb = { id: 'b', name: 'B12', dose: 1 }, c = { id: 'c', name: 'Magnezyum', dose: 1 };
  return {
    union: M([a], [a, bb], [a, c]).map(x => x.id).sort().join(','),
    del: M([a, bb], [a], [a, bb]).map(x => x.id).join(','),
    delVsEdit: M([a, bb], [a], [a, { ...bb, dose: 2 }]).map(x => x.id + x.dose).join(','),
    fieldMerge: M([a], [{ ...a, dose: 2 }], [{ ...a, name: 'D3 1000' }])[0],
    sameField: M([a], [{ ...a, dose: 2 }], [{ ...a, dose: 3 }])[0].dose,
    sameFieldRemoteNewer: JSON.parse(VitaSyncMerge.mergeRaw(JSON.stringify([a]), JSON.stringify([{ ...a, dose: 2 }, bb]), JSON.stringify([{ ...a, dose: 3 }, c]), false)),
    noBase: M(null, [a], [bb]).map(x => x.id).sort().join(','),
    text: VitaSyncMerge.mergeRaw('eski not', 'bu cihaz notu', 'öbür cihaz notu'),
    nested: M({ date: 'd', doses: {} }, { date: 'd', doses: { m1: { '09:00': 1 } } }, { date: 'd', doses: { m2: { '20:00': 2 } } }),
    noId: M([{ x: 1 }], [{ x: 1 }, { x: 2 }], [{ x: 1 }, { x: 3 }]),
  };
});
log('İki cihazda eklenen farklı kayıtlar korunur', R.union === 'a,b,c', R.union);
log('Bir cihazda silinen (öbüründe dokunulmayan) kayıt silinir; geri gelmez', R.del === 'a', R.del);
log('Bir cihazda silinen ama öbüründe değiştirilen kayıt korunur (veri kaybı yok)', R.delVsEdit === 'a1,b2', R.delVsEdit);
log('Aynı kayıtta farklı alanlar değiştiyse ikisi de alınır', R.fieldMerge.dose === 2 && R.fieldMerge.name === 'D3 1000', JSON.stringify(R.fieldMerge));
log('Aynı alan iki cihazda değiştiyse daha yeni olan geçerli (bu cihaz daha yeni → 2)', R.sameField === 2, String(R.sameField));
log('Bulut daha yeniyse aynı alanda bulut geçerli (3); farklı eklemeler yine korunur', R.sameFieldRemoteNewer[0].dose === 3 && R.sameFieldRemoteNewer.map(x => x.id).sort().join(',') === 'a,b,c', JSON.stringify(R.sameFieldRemoteNewer))
log('Taban yoksa (eski sürümden kalan) iki taraf birleşir', R.noBase === 'a,b', R.noBase);
log('Düz metin (ör. notlar) birleştirilmez → eski kural (en son kazanır)', R.text === null, String(R.text));
log('İç içe nesneler (ör. "aldım" işaretleri) alan alan birleşir', R.nested && R.nested.doses.m1 && R.nested.doses.m2, JSON.stringify(R.nested));
log('Kimliksiz nesne listesi birleştirilmez → eski kural', R.noId === null, JSON.stringify(R.noId));

/* 2) Akış: sahte bulut, tek sayfa = "bu cihaz"; "öbür cihaz" buluttaki satırı doğrudan yazar */
const fill = (id, v) => p.evaluate((id, v) => { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); }, id, v);
await p.evaluate(() => { openAuthModal(); VitaAuthUI.showCloud(); VitaAuthUI.setAcct('patient'); VitaAuthUI.setMode('register'); });
await fill('cloudInputFullName', 'Pelin Hasta'); await fill('cloudInputIdentifier', 'pelin'); await fill('cloudInputPassword', 'parola123'); await fill('cloudInputPasswordConfirm', 'parola123');
await p.evaluate(() => { cloudConsentCheckbox.checked = true; document.getElementById('cloudSubmitBtn').click(); }); await sleep(1500);
await p.evaluate(() => { try { if (!recoveryCodeBox.classList.contains('hidden')) { recoveryAckCheckbox.click(); recoveryContinueBtn.click(); } } catch (e) {} try { closeProfileModal(); } catch (e) {} try { finishVitaSpotlightTour(true); } catch (e) {} });
await sleep(800);
const sup = (id, name) => ({ id, name, timing: 'Sabah', scheduleTime: '08:00', toplamKutuAdedi: 30, kalanAdet: 30, gunlukDoz: 1, taken: false, addedDate: Date.now() });
// Ortak başlangıç: D3 eşitlenmiş
await p.evaluate(async s => { state.supplements = [s]; saveState(); await VitaSync.flush(); }, sup('s_d3', 'D3'));
await sleep(400);
// Öbür cihaz: buluta "Çinko" ekler (bu cihazın haberi yok)
const other = (extra) => p.evaluate(extra => { const db = window.__db(); const r = db.find(x => x.user_id === activeUserId && x.store === 'supplements'); r.data = { v: r.data.v.concat([extra]) }; r.updated_at = new Date(Date.now() + 5000).toISOString(); window.__dbSave(db); }, extra);
await other(sup('s_zn', 'Çinko TC028'));
// Bu cihaz: "Magnezyum" ekler ve gönderir
await p.evaluate(async s => { state.supplements.push(s); saveState(); await VitaSync.flush(); }, sup('s_mg', 'Magnezyum'));
await sleep(800);
const f1 = await p.evaluate(() => ({ cloud: window.__db().find(x => x.user_id === activeUserId && x.store === 'supplements').data.v.map(x => x.name).sort((a, b) => a.localeCompare(b, 'tr')).join(','), local: (state.supplements || []).map(x => x.name).sort((a, b) => a.localeCompare(b, 'tr')).join(',') }));
log('Gönderirken: öbür cihazın eklediği (Çinko) ve bu cihazın eklediği (Magnezyum) bulutta birlikte', f1.cloud === 'Çinko TC028,D3,Magnezyum', f1.cloud);
log('Gönderirken: birleşik liste bu cihaza da uygulanır', f1.local === 'Çinko TC028,D3,Magnezyum', f1.local);

// Çekme yolu: bu cihazda bekleyen değişiklik varken öbür cihaz yazar, sonra çekme
await other(sup('s_fe', 'Demir'));
await p.evaluate(async s => {
  const k = 'vitatakip_supplements_' + activeUserId;
  const cur = JSON.parse(localStorage.getItem(k)); cur.push(s); safeLocalStorageSetItem(k, JSON.stringify(cur)); // bekleyen yerel değişiklik
  await VitaSync.pull({ force: true });
}, sup('s_om', 'Omega 3'));
await sleep(500);
const f2 = await p.evaluate(() => ({ local: JSON.parse(localStorage.getItem('vitatakip_supplements_' + activeUserId)).map(x => x.name).sort((a, b) => a.localeCompare(b, 'tr')).join(','), pending: VitaSync.pendingCount() }));
log('Çekerken: iki tarafta değişiklik varsa birleşir (Demir + Omega 3) (bu cihazın bekleyen eklemesi kaybolmaz)', f2.local === 'Çinko TC028,D3,Demir,Magnezyum,Omega 3', JSON.stringify(f2));
await p.evaluate(() => VitaSync.flush()); await sleep(800);
const f3 = await p.evaluate(() => window.__db().find(x => x.user_id === activeUserId && x.store === 'supplements').data.v.map(x => x.name).sort((a, b) => a.localeCompare(b, 'tr')).join(','));
log('Ardından gönderilen birleşik liste bulutta', f3 === 'Çinko TC028,D3,Demir,Magnezyum,Omega 3', f3);

// Silme: bu cihaz Omega 3'ü siler; öbür cihaz o sırada başka bir şeye dokunmamış → silinmiş kalır
await p.evaluate(async () => { state.supplements = state.supplements.filter(x => x.name !== 'Omega 3'); saveState(); await VitaSync.flush(); });
await sleep(600);
const f4 = await p.evaluate(() => window.__db().find(x => x.user_id === activeUserId && x.store === 'supplements').data.v.map(x => x.name).sort((a, b) => a.localeCompare(b, 'tr')).join(','));
log('Bu cihazda silinen kayıt bulutta da silinir (geri gelmez)', f4 === 'Çinko TC028,D3,Demir,Magnezyum', f4);

const real = errs.filter(e => !/Failed to load resource/.test(e));
log('Sayfa hatası yok', real.length === 0, real.slice(0, 3).join(' | '));
console.log(`ÖZET ${results.filter(Boolean).length}/${results.length}`);
await b.close();

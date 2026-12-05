/* Canlı kamera okuma kalitesi: sahte kamera (canvas captureStream) içinde GERÇEK EAN-13 çizilir; ilaç ve takviye
   kamerasının okuyup okumadığı ve süresi ölçülür. html5-qrcode bilerek kapatılır: birincil okuyucu VitaLiveScan
   (kameranın tam çözünürlüğünde okur) ölçülür. 2026-11-29 öncesi html5-qrcode okuma alanını ekran boyutuna
   küçülttüğü için barkod görüntünün %30'unu kaplarken bile okunmuyordu. Yerel okuyucu yokken ZXing kullanılır (iPhone yolu). */
import { boot, sleep } from './lib.mjs';
const results = []; const log = (n, ok, d) => { results.push(ok); console.log((ok ? 'OK   ' : 'FAIL ') + n + (d ? ' -> ' + d : '')); };
const { b, p, errs } = await boot();
await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
const CODE = '8699514010050';
const scenarios = [
  // [kare genişliği, yükseklik, barkodun karedeki genişlik oranı, bulanıklık px, kip]
  [1920, 1080, 0.20, 1, 'med'], [1920, 1080, 0.30, 0, 'med'], [1920, 1080, 0.30, 2, 'med'], [1920, 1080, 0.45, 2, 'med'], [1920, 1080, 0.60, 3, 'med'],
  [1280, 720, 0.45, 2, 'med'], [640, 480, 0.45, 1, 'med'], [1920, 1080, 0.45, 2, 'sup'], [1920, 1080, 0.25, 2, 'sup'], [1920, 1080, 0.30, 2, 'medlow'],
];
for (const [W, H, frac, blur, mode] of scenarios) {
  const r = await p.evaluate(async (W, H, frac, blur, mode, CODE) => {
    const L = ['0001101','0011001','0010011','0111101','0100011','0110001','0101111','0111011','0110111','0001011'];
    const G = L.map(s => s.split('').map(c => c === '0' ? '1' : '0').reverse().join(''));
    const R = L.map(s => s.split('').map(c => c === '0' ? '1' : '0').join(''));
    const PAR = ['LLLLLL','LLGLGG','LLGGLG','LLGGGL','LGLLGG','LGGLLG','LGGGLL','LGLGLG','LGLGGL','LGGLGL'];
    const d = CODE.split('').map(Number); let bits = '101';
    for (let i = 1; i <= 6; i++) bits += (PAR[d[0]][i - 1] === 'L' ? L : G)[d[i]];
    bits += '01010'; for (let i = 7; i <= 12; i++) bits += R[d[i]]; bits += '101';
    const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d');
    const draw = (t) => {
      x.filter = 'none'; x.fillStyle = '#c9c2b5'; x.fillRect(0, 0, W, H); // kutu zemini
      const bw = W * frac, mod = bw / (bits.length + 18), bh = bw * 0.45, ox = (W - bw) / 2 + Math.sin(t / 300) * 4, oy = (H - bh) / 2;
      x.fillStyle = '#fff'; x.fillRect(ox, oy - 10, bw, bh + 40);
      x.filter = blur ? `blur(${blur}px)` : 'none'; x.fillStyle = mode === 'medlow' ? '#6b6b6b' : '#111';
      for (let i = 0; i < bits.length; i++) if (bits[i] === '1') x.fillRect(ox + (9 + i) * mod, oy, mod + 0.2, bh);
      x.filter = 'none';
    };
    let raf; const loop = t => { draw(t || 0); raf = requestAnimationFrame(loop); }; loop();
    // Her açılışta yeni akış (lens seçimi akışı kapatıp yeniden açabilir); tek arka kamera
    const streams = []; const stream = { getTracks: () => streams.flatMap(s => s.getTracks()) };
    navigator.mediaDevices.getUserMedia = async () => { const s = c.captureStream(30); streams.push(s); return s; };
    navigator.mediaDevices.enumerateDevices = async () => [];
    window.ensureCameraPermissionForFeature = async () => true; window.Html5Qrcode = class { constructor() { throw new Error('html5 kapalı'); } }; window.loadHtml5QrCodeLibrary = async () => window.Html5Qrcode;
    window.vitaMedCamEngine = () => (document.getElementById('addMedCameraVideo').classList.contains('hidden') ? 'html5' : 'tam çözünürlük'); window.__hit = null; const t0 = performance.now();
    if (mode === 'med' || mode === 'medlow') {
      openAddMedicationModal();
      const orig = window.lookupAddMedBarcode; window.lookupAddMedBarcode = async k => { window.__hit = { k, ms: Math.round(performance.now() - t0) }; };
      await startVitaMedCamera();
      for (let i = 0; i < 100 && !window.__hit; i++) await new Promise(r => setTimeout(r, 100));
      const eng0 = vitaMedCamEngine(); const st = document.getElementById('addMedCameraStatus')?.textContent;
      try { stopVitaMedCamera(); } catch (_) {} window.lookupAddMedBarcode = orig;
      cancelAnimationFrame(raf); stream.getTracks().forEach(t => t.stop());
      return { hit: window.__hit, status: st, eng: eng0 };
    } else {
      openAddSupplementModal();
      const orig = window.handleAddSupBarcodeDecoded; window.handleAddSupBarcodeDecoded = async k => { window.__hit = { k, ms: Math.round(performance.now() - t0) }; };
      await startAddSupModalScanner();
      for (let i = 0; i < 100 && !window.__hit; i++) await new Promise(r => setTimeout(r, 100));
      try { stopScanner(); } catch (_) {} window.handleAddSupBarcodeDecoded = orig;
      cancelAnimationFrame(raf); stream.getTracks().forEach(t => t.stop());
      return { hit: window.__hit };
    }
  }, W, H, frac, blur, mode, CODE);
  const name = `${mode === 'sup' ? 'Takviye' : 'İlaç'} kamerası ${W}×${H}: barkod görüntünün %${Math.round(frac * 100)}'i, bulanık ${blur}px${mode === 'medlow' ? ', düşük kontrast' : ''} → 3 sn içinde okunur`;
  log(name, !!(r.hit && r.hit.k && r.hit.ms < 3000), r.hit ? `${r.hit.ms} ms` : 'okunmadı (10 sn)');
  await sleep(500);
}
/* Lens seçimi: Samsung benzeri 4 kamera; "arka kamera" isteği feneri olmayan geniş açılıyı verir → fenerli ana kamera
   ("camera2 0") seçilir ve hatırlanır; ikinci açılışta doğrudan o açılır */
const sel = await p.evaluate(async () => {
  safeLocalStorageRemoveItem('vita_scan_camera_id');
  const c = document.createElement('canvas'); c.width = 64; c.height = 48;
  const opened = [];
  navigator.mediaDevices.getUserMedia = async cons => {
    const id = (cons.video && cons.video.deviceId && cons.video.deviceId.exact) || 'wide'; opened.push(id);
    const s = c.captureStream(5); const t = s.getVideoTracks()[0];
    t.getCapabilities = () => (id === 'main' ? { torch: true, zoom: { min: 1, max: 8 } } : { zoom: { min: 1, max: 4 } });
    t.getSettings = () => ({ deviceId: id }); return s;
  };
  navigator.mediaDevices.enumerateDevices = async () => [
    { kind: 'videoinput', deviceId: 'wide', label: 'camera2 2, facing back' }, { kind: 'videoinput', deviceId: 'front', label: 'camera2 1, facing front' },
    { kind: 'videoinput', deviceId: 'tele', label: 'camera2 3, facing back' }, { kind: 'videoinput', deviceId: 'main', label: 'camera2 0, facing back' }];
  const s1 = await vitaOpenScanCamera(); const id1 = s1.getVideoTracks()[0].getSettings().deviceId; s1.getTracks().forEach(t => t.stop());
  const n = opened.length;
  const s2 = await vitaOpenScanCamera(); const id2 = s2.getVideoTracks()[0].getSettings().deviceId; s2.getTracks().forEach(t => t.stop());
  return { id1, id2, first: opened.slice(0, n), second: opened.slice(n) };
});
log('Feneri olmayan lens açılırsa fenerli ana arka kamera ("camera2 0") seçilir; ön kamera denenmez', sel.id1 === 'main' && sel.first.join(',') === 'wide,main', JSON.stringify(sel));
log('Seçilen kamera hatırlanır: sonraki açılışta arama yapılmadan doğrudan o açılır', sel.id2 === 'main' && sel.second.join(',') === 'main', JSON.stringify(sel.second));

/* Tek karede görülen (yanlış) çizgili barkod kabul edilmez; art arda aynı okunan kabul edilir. Karekod tek okumada geçer. */
const dbl = await p.evaluate(async () => {
  const c = document.createElement('canvas'); c.width = 320; c.height = 240; const x = c.getContext('2d'); let n = 0;
  const iv = setInterval(() => { x.fillStyle = n++ % 2 ? '#222' : '#232323'; x.fillRect(0, 0, 320, 240); }, 40);
  const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.srcObject = c.captureStream(25); document.body.appendChild(v); await v.play().catch(() => {});
  const run = async seq => {
    let i = 0; const got = [];
    window.BarcodeDetector = class { static async getSupportedFormats() { return ['ean_13', 'data_matrix']; } async detect() { const r = seq[Math.min(i++, seq.length - 1)]; return r ? [{ rawValue: r }] : []; } };
    const ctl = await VitaLiveScan.start(v, t => got.push(t));
    await new Promise(r => setTimeout(r, 1500)); ctl.stop(); return got;
  };
  const a = await run(['4006381333931', '', '8699569350040', '8699569350040', '']);
  const b = await run(['\u001d0108699569350040172801311021A5', '']);
  delete window.BarcodeDetector; clearInterval(iv); v.srcObject.getTracks().forEach(t => t.stop()); v.remove();
  return { a, b };
});
log('Tek karede görülen çizgili barkod (yanlış okuma) elenir; iki karede aynı okunan kabul edilir', dbl.a.length >= 1 && dbl.a.every(t => t === '8699569350040'), JSON.stringify(dbl.a));
log('Karekod (DataMatrix) tek okumada kabul edilir', dbl.b.length >= 1, JSON.stringify(dbl.b).slice(0, 80));

/* 2. cihaz videosundan (2026-11-29): önek metni, ürün barkodu olmayan karekod, krem formu */
const v2 = await p.evaluate(async () => {
  // Katalogda OLMAYAN 868 öneki (8683735224013 artık eczane listesindeki Erbatab D3K2 — o önekte üretici tahmini "Erbatab" olur)
  const g = guessVitaManufacturer('supplement', '8689990224016');
  const url = vitaNotProductCodeHint('https://www.ornekmarka.com.tr/urun'), gs1 = vitaNotProductCodeHint('0108699569350040172801311021A5'), ean = vitaNotProductCodeHint('8699569350041');
  openAddMedicationModal(); await lookupAddMedBarcode('8699569350040'); await new Promise(r => setTimeout(r, 400));
  return { g: g && g.text, url, gs1, ean, name: addMedName.value, form: document.getElementById('addMedForm').value, unit: document.getElementById('addMedUnit').value, chip: !!document.querySelector('#vamForms [data-medform="Krem"].is-on') };
});
log('868 önekli barkodda metin "868 ile başlıyor" der (869 sabit değil)', /^Barkod 868 ile başlıyor/.test(v2.g || ''), v2.g);
log('Web adresi karekodu okunursa "ürün barkodu değil" denir; ilaç karekodu ve EAN için bu uyarı çıkmaz', /web adresi/.test(v2.url) && !v2.gs1 && !v2.ean, JSON.stringify({ url: v2.url, gs1: v2.gs1, ean: v2.ean }));
log('Travazol krem barkodla tanınınca form "Krem", birim "uygulama" olur', /Travazol/.test(v2.name) && v2.form === 'Krem' && v2.unit === 'uygulama' && v2.chip, JSON.stringify(v2).slice(0, 200));

log('Sayfa hatası yok', errs.length === 0, errs.slice(0, 3).join(' | '));
console.log(`ÖZET ${results.filter(Boolean).length}/${results.length}`);
await b.close();

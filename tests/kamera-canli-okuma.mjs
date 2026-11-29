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
    const stream = c.captureStream(30);
    navigator.mediaDevices.getUserMedia = async () => stream;
    if (navigator.mediaDevices.enumerateDevices) navigator.mediaDevices.enumerateDevices = async () => [{ kind: 'videoinput', deviceId: 'fake', label: 'back camera', groupId: 'g' }];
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
log('Sayfa hatası yok', errs.length === 0, errs.slice(0, 3).join(' | '));
console.log(`ÖZET ${results.filter(Boolean).length}/${results.length}`);
await b.close();

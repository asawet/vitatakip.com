import puppeteer from 'puppeteer-core';
/* opts.preload: sayfa betiklerinden önce çalışacak işlev (ör. bulut emülatör yapılandırması)
   opts.register: false ise kayıt/giriş yapılmaz (giriş ekranında kalır)
   opts.ua: tarayıcı kimliği (ör. iPhone), opts.hash: adrese eklenecek #bölüm */
export async function boot(opts = {}) {
  const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--no-sandbox'] });
  const p = await b.newPage();
  await p.setViewport({ width: 400, height: 850 });
  const errs = [];
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message));
  // Güvenlik kuralının (CSP, index.html) engellediği her şey hata sayılır: kural uygulamada bir şeyi bozarsa testler yakalar
  p.on('console', m => { if (/Content Security Policy/i.test(m.text())) errs.push('CSP ' + m.text().slice(0, 200)); });
  // Hesaba özel rehber kartı ilk girişte kendiliğinden açılmasın (testlerin tıklamalarını örtmesin); tests/sunum-rehberi.mjs geri açar
  await p.evaluateOnNewDocument(() => { localStorage.setItem('vitatakip_legal_accepted', 'true'); localStorage.setItem('vitatakip_rehber_otomatik', 'kapali'); });
  // Varsayılan tema "Sistem": testler işletim sisteminin koyu/açık ayarından bağımsız olsun (açık)
  await p.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }]);
  if (opts.preload) await p.evaluateOnNewDocument(opts.preload, opts.preloadArg);
  if (opts.ua) await p.setUserAgent(opts.ua);
  await p.goto('http://localhost:' + (process.env.VT_PORT || 8080) + '/index.html' + (opts.hash || ''), { waitUntil: 'networkidle2' });
  await new Promise(r => setTimeout(r, 1500));
  if (opts.register === false) return { b, p, errs };
  // kayıt ol — yeni cihazda giriş ekranı bulut paneliyle açılır; testler yerel hesap paneline geçer (js/bulut-giris.js)
  await p.evaluate(() => { if (window.VitaAuthUI) window.VitaAuthUI.showLocal(); document.getElementById('authTabRegisterBtn').click(); });
  await p.type('#authInputFullName', 'Test Kullanici');
  await p.type('#authInputPassword', 'testpass123');
  await p.evaluate(() => { document.getElementById('authInputPasswordConfirm').value = 'testpass123'; });
  await p.evaluate(() => { document.getElementById('authSubmitBtn').click(); });
  await new Promise(r => setTimeout(r, 2500));
  return { b, p, errs };
}
export const sleep = ms => new Promise(r => setTimeout(r, ms));

/* Hesap silmenin sayfa içi onay penceresini (js/silme-onay.js) gerçek arayüz üzerinden yanıtlar: pencere açılınca
   metni window.__vdcLog'a yazar, window.__vdcAnswer'ı (varsayılan "SİL") kutuya yazar; düğme etkinse "Kalıcı olarak sil",
   değilse "Vazgeç" tıklanır. Eskiden tarayıcının confirm/prompt pencerelerine p.on('dialog') ile verilen yanıtın karşılığı. */
export async function autoDeleteConfirm(p, answer = 'SİL') {
  const install = a => {
    window.__vdcAnswer = a; window.__vdcLog = window.__vdcLog || [];
    if (window.__vdcObs) return;
    const run = () => {
      const m = document.getElementById('vitaDeleteConfirm');
      if (!m || m.hidden || m.dataset.autoAnswered === '1') { if (m && m.hidden) m.dataset.autoAnswered = ''; return; }
      m.dataset.autoAnswered = '1';
      window.__vdcLog.push(m.querySelector('[data-vdc-msg]').textContent);
      setTimeout(() => {
        const i = m.querySelector('#vdcInput'); i.value = window.__vdcAnswer; i.dispatchEvent(new Event('input', { bubbles: true }));
        const ok = m.querySelector('[data-vdc-ok]');
        (ok.disabled ? m.querySelector('.vdc-cancel') : ok).click();
      }, 30);
    };
    const start = () => { window.__vdcObs = new MutationObserver(run); window.__vdcObs.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] }); };
    if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
  };
  await p.evaluateOnNewDocument(install, answer);
  await p.evaluate(install, answer);
}

/* Tanıtım sayfası videoları (tanitim/index.html #videolar; üretim: tests/manuel/video-uret.mjs):
   - Telefonda yalnız telefon (dikey), bilgisayarda yalnız bilgisayar (yatay) videosu görünür; görünmeyen İNDİRİLMEZ
     (preload="none": oynat'a basılmadan video verisi istenmez)
   - Video dosyaları, kapakları ve alt yazıları var; video oynar (süre ilerler, ses izi var); Türkçe alt yazı yüklenir
   - Güvenlik kuralı (CSP) hiçbir şeyi engellemez; "Videoyu izle" bağlantısı bölüme gider
   Çalıştırma: VT_PORT=8090 node tests/tanitim-video.mjs */
import fs from 'fs';
import puppeteer from 'puppeteer-core';
const PORT = process.env.VT_PORT || 8080;
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--autoplay-policy=no-user-gesture-required'] });
const results = []; const log = (n, ok, d) => { results.push(ok); console.log((ok ? 'OK   ' : 'FAIL ') + n + (d ? ' -> ' + d : '')); };
const root = new URL('../', import.meta.url);
const files = ['hasta', 'doktor'].flatMap(k => ['tel', 'masa'].flatMap(d => ['mp4', 'jpg', 'vtt'].map(x => `video/tanitim-${k}-${d}.${x}`)));
const missing = files.filter(f => !fs.existsSync(new URL(f, root)));
log('12 dosya var (2 video × telefon/bilgisayar × mp4, kapak, alt yazı)', missing.length === 0, missing.join(', '));
const big = files.filter(f => f.endsWith('.mp4') && fs.existsSync(new URL(f, root)) && fs.statSync(new URL(f, root)).size > 12 * 1048576);
log('Her video 12 MB altında (GitHub Pages ve mobil veri için)', big.length === 0, big.join(', '));

for (const [name, vp, want] of [['telefon', { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true }, 'v-tel'], ['bilgisayar', { width: 1366, height: 800 }, 'v-masa']]) {
  const p = await b.newPage(); await p.setViewport(vp);
  const errs = [], media = [];
  p.on('pageerror', e => errs.push(e.message));
  p.on('console', m => { if (/Content Security Policy|Refused/i.test(m.text())) errs.push('CSP ' + m.text().slice(0, 150)); });
  p.on('request', r => { if (/\.mp4/.test(r.url())) media.push(r.url().split('/').pop()); });
  await p.goto(`http://localhost:${PORT}/tanitim/`, { waitUntil: 'networkidle2' });
  const vis = await p.evaluate(() => [...document.querySelectorAll('#videolar video')].filter(v => v.getClientRects().length > 0).map(v => v.className + ':' + v.querySelector('source').getAttribute('src').split('/').pop()));
  log(`${name}: yalnız ${want} videoları görünür (2 adet)`, vis.length === 2 && vis.every(v => v.startsWith(want)), vis.join(' | '));
  log(`${name}: oynat'a basılmadan video indirilmez`, media.length === 0, media.join(','));
  await p.evaluate(() => document.querySelector('a[href="#videolar"]').click()); await new Promise(r => setTimeout(r, 900));
  const inView = await p.evaluate(() => { const r = document.getElementById('videolar').getBoundingClientRect(); return r.top < innerHeight && r.bottom > 0; });
  log(`${name}: "Videoyu izle" bölüme götürür`, inView);
  const play = await p.evaluate(async cls => {
    const v = [...document.querySelectorAll('#videolar video.' + cls)][0];
    v.muted = true; await v.play(); await new Promise(r => setTimeout(r, 2500));
    const t = v.textTracks[0]; if (t) t.mode = 'showing'; await new Promise(r => setTimeout(r, 600));
    const out = { t: v.currentTime, dur: v.duration, w: v.videoWidth, h: v.videoHeight, cues: t && t.cues ? t.cues.length : 0, lang: t && t.language };
    v.pause(); return out;
  }, want);
  log(`${name}: video oynar (süre ilerler) ve doğru boyutta`, play.t > 1 && play.dur > 60 && (want === 'v-tel' ? play.h > play.w : play.w > play.h), JSON.stringify(play));
  log(`${name}: Türkçe alt yazı yüklenir`, play.cues >= 6 && play.lang === 'tr', String(play.cues));
  log(`${name}: sayfa hatası / CSP engeli yok`, errs.length === 0, errs.slice(0, 2).join(' | '));
  await p.close();
}
console.log(`ÖZET ${results.filter(Boolean).length}/${results.length}`);
await b.close();

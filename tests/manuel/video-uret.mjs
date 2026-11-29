/* TANITIM VİDEOLARI (tanitim/ sayfası): gerçek uygulamanın ekran kaydı + Türkçe seslendirme + alt yazı.
   4 video: hasta ve doktor × telefon (dikey 780×1688) ve bilgisayar (yatay 1920×1080). Seslendirme iki sürümde aynıdır.
   Demo hesaplar (tests/manuel/.demo-hesaplar.json) yerel sunucuda (VT_PORT) açılır; kayıt sırasında veri DEĞİŞTİRİLMEZ
   (yalnız gezinme, açma, kaydırma; "Aldım" gibi kayıt yazan dokunuşlar yapılmaz).
   Gereken araçlar (projeye eklenmez): ses → edge-tts (Microsoft Türkçe sinir ağı sesleri; yalnız seslendirme metni
   gönderilir), birleştirme → ffmpeg.
     EDGE_PY=<edge-tts kurulu python> FFMPEG=<ffmpeg.exe> VT_PORT=8090 node tests/manuel/video-uret.mjs [hasta|doktor] [tel|masa]
   Çıktı: video/tanitim-<hasta|doktor>-<tel|masa>.mp4, .jpg (kapak), .vtt (alt yazı). */
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { boot, sleep } from '../lib.mjs';

const ROOT = path.resolve(new URL('../../', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
const OUT = path.join(ROOT, 'video');
const WORK = process.env.VT_WORK || path.join(process.env.TEMP || '/tmp', 'vita-video');
const FF = process.env.FFMPEG, PY = process.env.EDGE_PY;
if (!FF || !PY) { console.log('FFMPEG ve EDGE_PY gerekli'); process.exit(1); }
const acc = JSON.parse(fs.readFileSync(new URL('./.demo-hesaplar.json', import.meta.url), 'utf8'));
fs.mkdirSync(OUT, { recursive: true }); fs.mkdirSync(WORK, { recursive: true });

/* ---------- Sahne yardımcıları (sayfa içinde) ---------- */
const DECOR = () => {
  const st = document.createElement('style');
  st.textContent = `#vitaSunumCard,#toastNotification,.vsr{display:none!important}
  .vv-tap{position:fixed;z-index:99999;width:46px;height:46px;margin:-23px 0 0 -23px;border-radius:50%;background:rgba(245,158,11,.35);border:3px solid #f59e0b;pointer-events:none;animation:vvTap .9s ease-out forwards}
  @keyframes vvTap{0%{transform:scale(.4);opacity:1}100%{transform:scale(1.6);opacity:0}}
  .vv-hl{outline:4px solid #f59e0b!important;outline-offset:4px;border-radius:14px;transition:outline-color .3s}
  html{scroll-behavior:smooth}`;
  document.head.appendChild(st);
  const q = s => { try { return document.querySelector(s); } catch (_) { return null; } };
  window.__vv = {
    tap(sel) { const e = typeof sel === 'string' ? q(sel) : sel; if (!e) return false; const r = e.getBoundingClientRect(); const d = document.createElement('div'); d.className = 'vv-tap'; d.style.left = (r.left + r.width / 2) + 'px'; d.style.top = (r.top + r.height / 2) + 'px'; document.body.appendChild(d); setTimeout(() => d.remove(), 1000); return true; },
    hl(...sels) { document.querySelectorAll('.vv-hl').forEach(e => e.classList.remove('vv-hl')); sels.forEach(s => { const e = q(s); if (e && e.getClientRects().length) e.classList.add('vv-hl'); }); },
    unhl() { document.querySelectorAll('.vv-hl').forEach(e => e.classList.remove('vv-hl')); },
    see(sel, block = 'center') { const e = q(sel); if (e) e.scrollIntoView({ behavior: 'smooth', block }); return !!e; },
    scrollBy(y) { window.scrollBy({ top: y, behavior: 'smooth' }); },
    top() { window.scrollTo({ top: 0, behavior: 'smooth' }); },
    tab(text) { const t = [...document.querySelectorAll('#vitaSimpleHost .vs-tabs button, #vitaSimpleHost [role=tab]')].find(b => b.textContent.trim().indexOf(text) === 0); if (t) { this.tap(t); t.click(); } },
    open(sel, starts) { document.querySelectorAll(sel).forEach(d => { const s = d.querySelector('summary'); if (!starts || (s && s.textContent.trim().indexOf(starts) === 0)) d.open = true; }); },
    async type(sel, text, ms = 110) { const e = q(sel); if (!e) return; e.focus(); for (const ch of text) { e.value += ch; e.dispatchEvent(new Event('input', { bubbles: true })); await new Promise(r => setTimeout(r, ms)); } },
    closeAll() {
      try { const c = q('.vita-visual-overlay:not([hidden]) .vita-visual-close'); if (c) c.click(); } catch (_) {}
      try { const v = document.getElementById('view-add-supplement'); if (v && !v.classList.contains('hidden')) closeAddSupplementModal(); } catch (_) {}
      this.unhl();
    }
  };
};

/* ---------- Senaryolar: metin (seslendirme + alt yazı), hesap, zamanlı eylemler (ms) ---------- */
const nav = v => `navigateToView('${v}')`;
const SCRIPTS = {
  hasta: { voice: 'tr-TR-EmelNeural', scenes: [
    { acc: 'ayse', text: "VitaTakip; takviyelerinizi, ilaçlarınızı, tahlil sonuçlarınızı ve belirtilerinizi tek yerde takip etmenizi sağlayan ücretsiz bir uygulamadır. Telefonunuza yüklenir, internet olmadan da çalışır.",
      act: [[0, `${nav('view-home')}; __vv.top()`], [6500, `__vv.scrollBy(260)`]] },
    { acc: 'ayse', text: "Ana sayfada bugün alacağınız takviyeler saat sırasıyla görünür. Aldığınızı işaretlersiniz; kutu bitmek üzereyken uygulama sizi önceden uyarır.",
      act: [[0, `__vv.see('#guideDailyProtocolTarget','start')`], [1200, `__vv.hl('#guideDailyProtocolTarget')`], [4500, `__vv.scrollBy(320)`]] },
    { acc: 'ayse', text: "Bir takviye başka biriyle çakışırsa Emniyet Kalkanı devreye girer. Örneğin demir ile kalsiyum aynı saatte alınırsa demirin emilimi azalır; uygulama nedenini açıklar ve ikisini ayırmanızı önerir.",
      act: [[0, `__vv.see('#conflictShieldAlertBanner','start')`], [1500, `__vv.tap('#conflictShieldAlertBanner summary'); document.querySelector('#conflictShieldAlertBanner details').open = true`], [2200, `__vv.hl('#conflictShieldAlertBanner details')`], [7000, `__vv.scrollBy(220)`]] },
    { acc: 'ayse', text: "Yeni bir takviye eklemek için kutunun barkodunu okutmanız ya da adını yazmanız yeterli. Ürün listede yoksa kutu fotoğrafından yapay zekâ yardımıyla tanınır.",
      act: [[0, `__vv.unhl(); openAddSupplementModal()`], [1500, `__vv.hl('#addSupBarcodeInput')`], [2600, `__vv.type('#addSupBarcodeInput', 'Magnez')`]] },
    { acc: 'mehmet', text: "Reçeteli ilaçlarınızı da ekleyebilirsiniz. Her doz saatinde, uygulama kapalıyken bile telefonunuza hatırlatma gelir; tiroit ilacı ile kalsiyum ya da kan sulandırıcı ile balık yağı gibi riskli birliktelikler için uyarılırsınız.",
      act: [[0, `__vv.closeAll(); ${nav('view-home')}; VitaHomeTabs.show(1); __vv.top()`], [800, `__vv.see('#todayMedsCard','start')`], [1800, `__vv.hl('#todayMedsCard')`], [7000, `__vv.unhl(); VitaHomeTabs.show(0); __vv.see('#conflictShieldAlertBanner','start')`], [8200, `document.querySelector('#conflictShieldAlertBanner details').open = true; __vv.hl('#conflictShieldAlertBanner details')`]] },
    { acc: 'ayse', text: "Tahlil sonuçlarınızı e-Nabız'dan indirdiğiniz PDF ile yükleyebilir ya da elle girebilirsiniz. Uygulama yeni sonuçları öncekilerle karşılaştırır ve gidişatı gösterir.",
      act: [[0, `__vv.closeAll(); ${nav('view-labs')}; __vv.top()`], [1200, `__vv.hl('#labAddChoices')`], [5200, `__vv.hl('#labSummaryHero')`], [8000, `__vv.unhl(); __vv.scrollBy(380)`]] },
    { acc: 'ayse', text: "NeyimVar bölümünde şikâyetlerinizi kısa adımlarla seçersiniz. Emin olamadığınız belirtilerde örnek fotoğraflar size yardımcı olur.",
      act: [[0, `${nav('view-neyim')}; __vv.top()`], [1200, `__vv.hl('#guideNeyimTarget')`], [4800, `__vv.unhl(); showVitaVisualReference('tongue')`]] },
    { acc: 'ayse', text: "Klinik Analiz; tahlillerinizi, belirtilerinizi ve kullandığınız takviyeleri birlikte değerlendirir. Hangi değerin dikkat istediğini, hangi testlerin neden konuşulabileceğini gösterir ve doktorunuza sorabileceğiniz soruları hazırlar.",
      act: [[0, `__vv.closeAll(); ${nav('view-clinical-results')}; __vv.top()`], [1200, `__vv.hl('#vsHero')`], [5000, `__vv.unhl(); __vv.tab('Testler')`], [5800, `__vv.open('#vsTests details','Belirtilerinize'); __vv.see('#vsTests','start')`], [6800, `__vv.hl('#vsTests')`], [11000, `__vv.scrollBy(300)`]] },
    { acc: 'ayse', text: "Doktorunuza götürmek için tek sayfalık raporu yazdırabilir ya da PDF olarak kaydedebilirsiniz. Doktorunuza kodla izin verirseniz kayıtlarınızı görür ve size not yazar; izni istediğiniz an geri alırsınız.",
      act: [[0, `__vv.unhl(); ${nav('view-report')}; VitaDoctors.setReportTab('report'); __vv.top()`], [1200, `__vv.hl('#reportTab-report')`], [4500, `__vv.unhl(); __vv.scrollBy(500)`], [6500, `__vv.top(); __vv.tap('#reportTabBtnDoctors'); VitaDoctors.setReportTab('doctors')`], [7800, `__vv.see('#doctorNotesList','center'); __vv.hl('#doctorNotesList')`]] },
    { acc: 'ayse', text: "VitaTakip tanı koymaz; kararı her zaman hekiminize bırakır. Kayıtlarınız hesabınızda, Avrupa Birliği'ndeki sunucularda saklanır; yalnızca siz ve izin verdiğiniz doktor görebilir. Hemen ücretsiz başlayın.",
      act: [[0, `__vv.unhl(); ${nav('view-home')}; VitaHomeTabs.show(0); __vv.top()`]] }
  ] },
  doktor: { voice: 'tr-TR-AhmetNeural', scenes: [
    { acc: 'zeynep', text: "VitaTakip'in doktor hesabıyla, hastalarınızın sizinle paylaştığı takviye, ilaç, tahlil ve belirti kayıtlarını tek ekranda görürsünüz.",
      act: [[0, `${nav('view-doctor')}; __vv.top()`], [1500, `__vv.hl('#vdpTitle')`]] },
    { acc: 'zeynep', text: "Doktor hesabı, kimliğiniz doğrulandıktan sonra onaylanır. Hastanız size doktor kodunuzla ya da onaylı doktorlar listesinden adınızı seçerek izin verir; siz de hastanızı takma adıyla davet edebilirsiniz.",
      act: [[0, `__vv.hl('#vdpVerifiedBadge')`], [3500, `__vv.hl('#vdpDoctorCode','#vdpCopyCode')`], [7500, `__vv.see('#vdpInviteBox','center'); __vv.hl('#vdpInviteBox')`]] },
    { acc: 'zeynep', text: "İzin veren hastalarınız listede görünür; yeni notlar ve yanıtlar rozetle belirtilir.",
      act: [[0, `__vv.unhl(); __vv.see('#vdpPatientList','center')`], [800, `__vv.hl('#vdpPatientList')`]] },
    { acc: 'zeynep', text: "Bir hastayı seçtiğinizde profilini, kullandığı takviye ve ilaçları saatleriyle, belirtilerini ve tahlillerini önceki değerlerle karşılaştırmalı olarak görürsünüz.",
      act: [[0, `(() => { const b = [...document.querySelectorAll('#vdpPatientList .vdp-patient')].find(x => x.textContent.includes('Mehmet')); __vv.tap(b); b && b.click(); })()`], [1500, `__vv.unhl(); __vv.see('#vdpDetail','start')`], [3500, `__vv.scrollBy(420)`], [6500, `__vv.scrollBy(420)`], [9500, `__vv.scrollBy(420)`]] },
    { acc: 'zeynep', text: "Hastanın size yazdığı notları okur, ona not yazarsınız. Hasta yanıtladığında bildirim alırsınız.",
      act: [[0, `__vv.see('#vdpNoteForm','center')`], [1200, `__vv.hl('#vdpNoteForm','#vdpNoteList')`], [2600, `__vv.type('#vdpNoteInput', 'Kontrolde B12 ve INR sonuçlarına birlikte bakalım.', 55)`]] },
    { acc: 'zeynep', text: "Kayıtlar salt okunurdur ve yalnızca izin süresince görünür. Hasta izni geri aldığında erişiminiz hemen biter. Tanı ve tedavi kararı her zaman sizindir.",
      act: [[0, `__vv.unhl(); document.getElementById('vdpNoteInput').value = ''; __vv.top()`], [900, `(() => { const b = document.getElementById('vdpBackBtn'); if (b && b.getClientRects().length) { __vv.tap(b); b.click(); } })()`], [2200, `__vv.top(); __vv.hl('#vdpTitle')`]] }
  ] }
};

/* ---------- Ses ---------- */
function probeDur(file) { let out = ''; try { execFileSync(FF, ['-i', file], { stdio: ['ignore', 'pipe', 'pipe'] }); } catch (e) { out = String(e.stderr || ''); } const m = out.match(/Duration: (\d+):(\d+):([\d.]+)/); return m ? (+m[1]) * 3600 + (+m[2]) * 60 + parseFloat(m[3]) : 0; }
function tts(voice, text, file) { if (!fs.existsSync(file)) execFileSync(PY, ['-m', 'edge_tts', '--voice', voice, '--rate=-4%', '--text', text, '--write-media', file], { stdio: 'ignore' }); return probeDur(file); }
const vttTime = s => { const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = (s % 60).toFixed(3).padStart(6, '0'); return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${x}`; };

/* ---------- Kayıt ---------- */
async function login(p, a) {
  await p.evaluate(() => { try { handleLogout(); } catch (_) {} }); await sleep(1200);
  const fill = (id, v) => p.evaluate((id, v) => { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); }, id, v);
  await p.evaluate(() => { openAuthModal(); VitaAuthUI.showCloud(); VitaAuthUI.setMode('login'); });
  await fill('cloudInputIdentifier', a.username); await fill('cloudInputPassword', a.password);
  await p.evaluate(() => document.getElementById('cloudSubmitBtn').click());
  for (let i = 0; i < 40; i++) { await sleep(500); if (await p.evaluate(id => activeUserId === id, a.id)) break; }
  await sleep(4500);
  await p.evaluate(() => { try { closeProfileModal(); } catch (_) {} try { finishVitaSpotlightTour(true); } catch (_) {} });
  await sleep(800);
}

async function make(kind, dev) {
  const S = SCRIPTS[kind];
  const W = dev === 'tel' ? { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true } : { width: 1280, height: 720, deviceScaleFactor: 1.5 };
  const PX = dev === 'tel' ? [780, 1688] : [1920, 1080];
  const dir = path.join(WORK, `${kind}-${dev}`); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  // Ses (iki cihaz için ortak)
  const audioDir = path.join(WORK, `ses-${kind}`); fs.mkdirSync(audioDir, { recursive: true });
  const scenes = S.scenes.map((sc, i) => { const f = path.join(audioDir, `s${i}.mp3`); return { ...sc, audio: f, dur: tts(S.voice, sc.text, f) }; });
  const { b, p, errs } = await boot({ register: false });
  await p.setViewport(W);
  if (dev === 'tel') await p.setUserAgent('Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36');
  p.on('dialog', d => d.accept()); p.setDefaultTimeout(30000);
  await p.reload({ waitUntil: 'networkidle2' }); await sleep(1500);
  const cdp = await p.createCDPSession();
  let frames = [], recording = false;
  cdp.on('Page.screencastFrame', async f => { if (recording) frames.push({ t: f.metadata.timestamp, data: f.data }); try { await cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }); } catch (_) {} });
  let cur = null, list = [], vtt = ['WEBVTT', ''], tAll = 0, n = 0;
  for (let i = 0; i < scenes.length; i++) {
    const sc = scenes[i];
    if (cur !== sc.acc) { await login(p, acc[sc.acc]); await p.evaluate(DECOR); cur = sc.acc; }
    const lead = 0.5, tail = 0.9, total = lead + sc.dur + tail;
    frames = []; recording = true;
    await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 88, maxWidth: PX[0], maxHeight: PX[1], everyNthFrame: 1 });
    const t0 = Date.now() / 1000;
    const timers = sc.act.map(([ms, code]) => sleep(lead * 1000 + ms).then(() => p.evaluate(c => { try { return (0, eval)(c); } catch (e) { return String(e); } }, code)));
    await sleep(total * 1000); await Promise.allSettled(timers);
    recording = false; await cdp.send('Page.stopScreencast');
    if (!frames.length) { const shot = await p.screenshot({ type: 'jpeg', quality: 88, encoding: 'base64' }); frames.push({ t: t0, data: shot }); }
    // Kareler → süreli liste (sahne tam "total" saniye)
    frames.sort((a, b) => a.t - b.t);
    for (let k = 0; k < frames.length; k++) {
      const start = Math.max(t0, frames[k].t) - t0, end = k + 1 < frames.length ? Math.max(t0, frames[k + 1].t) - t0 : total;
      const d = Math.max(0.001, Math.min(total, end) - Math.min(total, start)); if (k > 0 && start >= total) break;
      const fp = path.join(dir, `f${String(n++).padStart(6, '0')}.jpg`); fs.writeFileSync(fp, Buffer.from(frames[k].data, 'base64'));
      list.push(`file '${fp.replace(/\\/g, '/')}'`, `duration ${(k === 0 ? d + start : d).toFixed(4)}`);
    }
    // Alt yazı: cümle cümle, ses süresine orantılı
    const sents = sc.text.match(/[^.;!?]+[.;!?]?/g).map(s => s.trim()).filter(Boolean);
    const chars = sents.reduce((s, x) => s + x.length, 0); let ts = tAll + lead;
    sents.forEach(s => { const d = sc.dur * s.length / chars; vtt.push(`${vttTime(ts)} --> ${vttTime(ts + d)}`, s, ''); ts += d; });
    sc.start = tAll; sc.total = total; tAll += total;
    console.log(`${kind}-${dev} sahne ${i + 1}/${scenes.length}: ${sc.dur.toFixed(1)} sn ses, ${frames.length} kare`);
  }
  list.push(list[list.length - 2]); // concat: son kare tekrar (süre uygulansın)
  fs.writeFileSync(path.join(dir, 'liste.txt'), list.join('\n'));
  // Ses: her sahne başında 'lead' sessizlik, sonunda tamamlayıcı sessizlik
  const inputs = [], filt = [];
  scenes.forEach((sc, i) => { inputs.push('-i', sc.audio); filt.push(`[${i}:a]adelay=${Math.round(500)}|${Math.round(500)},apad=whole_dur=${sc.total.toFixed(3)},atrim=0:${sc.total.toFixed(3)}[a${i}]`); });
  const audio = path.join(dir, 'ses.m4a');
  execFileSync(FF, ['-y', ...inputs, '-filter_complex', filt.join(';') + ';' + scenes.map((_, i) => `[a${i}]`).join('') + `concat=n=${scenes.length}:v=0:a=1[a]`, '-map', '[a]', '-ac', '1', '-c:a', 'aac', '-b:a', '64k', audio], { stdio: 'ignore' });
  const base = path.join(OUT, `tanitim-${kind}-${dev}`);
  execFileSync(FF, ['-y', '-f', 'concat', '-safe', '0', '-i', path.join(dir, 'liste.txt'), '-i', audio,
    '-vf', `scale=${PX[0]}:${PX[1]}:force_original_aspect_ratio=decrease,pad=${PX[0]}:${PX[1]}:(ow-iw)/2:(oh-ih)/2:color=0x0f172a,fps=30,format=yuv420p`,
    '-c:v', 'libx264', '-preset', 'slow', '-crf', dev === 'tel' ? '30' : '28', '-profile:v', 'high', '-movflags', '+faststart', '-c:a', 'copy', '-shortest', base + '.mp4'], { stdio: 'ignore' });
  execFileSync(FF, ['-y', '-ss', '2.5', '-i', base + '.mp4', '-frames:v', '1', '-q:v', '4', base + '.jpg'], { stdio: 'ignore' });
  fs.writeFileSync(base + '.vtt', vtt.join('\n'));
  await p.evaluate(() => { try { handleLogout(); } catch (_) {} }); await sleep(800);
  await b.close();
  const real = errs.filter(e => !/Failed to load resource/.test(e));
  console.log(`${path.basename(base)}.mp4 ${(fs.statSync(base + '.mp4').size / 1048576).toFixed(1)} MB, ${tAll.toFixed(1)} sn; sayfa hatası: ${real.length ? real.slice(0, 2).join(' | ') : 'yok'}`);
}

const kinds = process.argv[2] ? [process.argv[2]] : ['hasta', 'doktor'];
const devs = process.argv[3] ? [process.argv[3]] : ['tel', 'masa'];
for (const k of kinds) for (const d of devs) await make(k, d);

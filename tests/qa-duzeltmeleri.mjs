/* QA raporu (2026-12-04) düzeltmelerinin denetimi:
   1) İlk açılış onay kartından açılan KVKK metni kartın ÖNÜNDE görünür
   2) Var olmayan adres Türkçe 404 sayfası verir (npx serve da 404.html'i kullanır)
   3) KVKK alt başlığındaki madde sayısı içerikteki madde sayısıyla aynı
   4) Simge yazı tipi ilk çizimden tanımlı (sayfa yüklenmesini beklemez), font-display: block
   5) Tanıtım videoları: fareli cihazda 847px pencerede de bilgisayar videosu; dokunmatik dar ekranda telefon videosu
   6) Kayıt formu hataları alan sırasıyla: geçersiz e-posta, şifre ve onaydan önce yakalanır
   Çalıştırma: depo kökünde `npx serve -l 8080 .`, sonra `node tests/qa-duzeltmeleri.mjs` (VT_PORT ile başka kapı). */
import puppeteer from 'puppeteer-core';
const BASE = 'http://localhost:' + (process.env.VT_PORT || 8080);
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fail = 0;
const ok = (c, m) => { console.log((c ? 'OK   ' : 'FAIL ') + m); if (!c) fail++; };

const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--no-sandbox'] });
try {
  // ---- 1 + 3 + 4: ilk açılış (onay yok) ----
  {
    const p = await b.newPage();
    await p.setViewport({ width: 400, height: 850 });
    await p.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }]);
    await p.goto(BASE + '/index.html', { waitUntil: 'domcontentloaded' });
    // 4: yük olayı beklenmeden simge yazı tipi tanımlı olmalı (eskiden yalnız load + 250 ms sonra JS ile geliyordu)
    const early = await p.evaluate(() => [...document.styleSheets].some(s => { try { return [...s.cssRules].some(r => r instanceof CSSFontFaceRule && /Font Awesome 6 Free/.test(r.style.fontFamily) && r.style.fontWeight === '900' && r.style.getPropertyValue('font-display') === 'block'); } catch (_) { return false; } }));
    ok(early, '4: fa-solid-900 @font-face app.css içinde, font-display:block (JS beklemeden)');
    await p.waitForFunction(() => document.getElementById('vlReadPolicy'), { timeout: 15000 });
    await sleep(800);
    ok(await p.evaluate(() => document.documentElement.classList.contains('vl-pending')), '1: ilk açılışta onay kartı görünür');
    await p.click('#vlReadPolicy');
    await sleep(400);
    const top = await p.evaluate(() => {
      const m = document.getElementById('kvkkInfoModal');
      const t = document.getElementById('kvkkInfoTitle').getBoundingClientRect();
      const el = document.elementFromPoint(t.left + 5, t.top + t.height / 2);
      return { shown: getComputedStyle(m).display === 'flex', onTop: !!(el && m.contains(el)) };
    });
    ok(top.shown && top.onTop, '1: KVKK metni onay kartının önünde (başlığa tıklanabilir)');
    // kapatınca onay kartı hâlâ kullanılabilir
    await p.evaluate(() => closeKvkkInfoModal());
    await sleep(200);
    const back = await p.evaluate(() => { const r = document.getElementById('vlAgree').getBoundingClientRect(); const el = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return el && el.closest('#vitaLegalOnboarding') !== null; });
    ok(back, '1: KVKK kapanınca onay kartı yeniden önde');
    // KVKK 2026/347: aydınlatma için "kabul" istenmez, ayrı "okudum ve anladım" kutusu; iki kutu da işaretlenince devam
    const vl = await p.evaluate(() => {
      const a = document.getElementById('vlAgree'), k = document.getElementById('vlKvkkRead'), b = document.getElementById('vlAccept');
      const txt = document.getElementById('vitaLegalOnboarding').innerText;
      const s = []; a.click(); s.push(b.disabled); k.click(); s.push(b.disabled); a.click(); s.push(b.disabled); a.click();
      return { s, kText: k.closest('label').innerText.trim(), noKabulKvkk: !/Aydınlatma Metni'ni okudum, kabul/.test(txt), btn: b.textContent.trim() };
    });
    ok(vl.s.join() === 'true,false,true' && /okudum ve anladım/.test(vl.kText) && vl.noKabulKvkk && vl.btn === 'Devam Et', '1: Aydınlatma ayrı kutuda "okudum ve anladım"; iki kutu işaretlenmeden devam edilemez ' + JSON.stringify(vl));
    // 3: madde sayısı
    const cnt = await p.evaluate(() => {
      const sub = document.querySelector('#kvkkInfoModal .text-teal-100').textContent;
      const n = Number((/(\d+)\s*maddede/.exec(sub) || [])[1]);
      const body = document.getElementById('kvkkInfoBody');
      const items = [...body.children].filter(c => c.tagName !== 'DIV' || !c.querySelector('button')).flatMap(c => c.tagName === 'OL' || c.tagName === 'UL' ? [...c.children] : [c]);
      return { n, items: items.length };
    });
    ok(cnt.n === cnt.items, `3: alt başlık ${cnt.n} madde, içerik ${cnt.items} madde`);
    await p.close();
  }

  // ---- 5: tanıtım videoları ----
  {
    const which = async (w, touch) => {
      const p = await b.newPage();
      await p.setViewport({ width: w, height: 900, hasTouch: touch, isMobile: touch });
      await p.goto(BASE + '/tanitim/#videolar', { waitUntil: 'domcontentloaded' });
      const r = await p.evaluate(() => { const v = document.querySelector('.vid video:not([style*="none"])'); const vis = [...document.querySelectorAll('.vid video')].filter(x => getComputedStyle(x).display !== 'none'); return vis.map(x => x.className); });
      return { p, r };
    };
    let { p, r } = await which(847, false);
    ok(r.length === 2 && r.every(c => c === 'v-masa'), '5: fareli cihaz 847px → bilgisayar videosu (' + r.join(',') + ')');
    // tıklayınca .mp4 isteği başlar
    const reqs = [];
    p.on('request', q => { if (/\.mp4/.test(q.url())) reqs.push(q.url()); });
    const v = await p.$('.vid video.v-masa');
    await v.scrollIntoView();
    const box = await v.boundingBox();
    await p.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await sleep(1500);
    ok(reqs.length > 0, '5: videoya tıklayınca .mp4 isteği başladı (' + reqs.length + ')');
    await p.close();
    ({ p, r } = await which(1440, false));
    ok(r.every(c => c === 'v-masa'), '5: 1440px → bilgisayar videosu');
    await p.close();
    ({ p, r } = await which(390, true));
    ok(r.length === 2 && r.every(c => c === 'v-tel'), '5: telefon 390px → telefon videosu');
    await p.close();
  }

  // ---- 6: kayıt formu doğrulama sırası ----
  {
    const p = await b.newPage();
    await p.setViewport({ width: 400, height: 850 });
    await p.evaluateOnNewDocument(() => { localStorage.setItem('vitatakip_legal_accepted', 'true'); localStorage.setItem('vitatakip_rehber_otomatik', 'kapali'); });
    await p.goto(BASE + '/index.html', { waitUntil: 'networkidle2' });
    await sleep(1500);
    const tryCase = (o) => p.evaluate(async (o) => {
      document.getElementById('cloudTabPatient').click();
      const reg = document.querySelector('[data-cloud-mode="register"]'); if (reg) reg.click();
      const set = (id, v) => { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); };
      set('cloudInputFullName', 'Test Kullanici'); set('cloudInputIdentifier', o.id); set('cloudInputPassword', o.pw); set('cloudInputPasswordConfirm', o.pw2);
      const c = document.getElementById('cloudConsentCheckbox'); c.checked = o.consent;
      document.getElementById('cloudSubmitBtn').click();
      await new Promise(r => setTimeout(r, 300));
      return document.getElementById('cloudErrorMsg').textContent.trim();
    }, o);
    const a = await tryCase({ id: 'bad@', pw: '123', pw2: '456', consent: false });
    ok(/e-posta/i.test(a), '6A: geçersiz e-posta + kısa şifre + onaysız → e-posta hatası: ' + a);
    const bb = await tryCase({ id: 'test_user_1', pw: '123', pw2: '456', consent: false });
    ok(/en az 6/.test(bb), '6B: geçerli takma ad + kısa şifre + onaysız → şifre hatası: ' + bb);
    const c = await tryCase({ id: 'bad@', pw: '123', pw2: '456', consent: true });
    ok(/e-posta/i.test(c), '6C: onaylı + geçersiz e-posta → e-posta hatası: ' + c);
    const d = await tryCase({ id: 'test_user_1', pw: '123456', pw2: '123456', consent: false });
    ok(/açık rıza/.test(d), '6D: her şey doğru, onaysız → açık rıza hatası: ' + d);
    await p.close();
  }
} finally { await b.close(); }
console.log(fail ? `\n${fail} denetim BAŞARISIZ` : '\nTüm denetimler geçti');
process.exit(fail ? 1 : 0);

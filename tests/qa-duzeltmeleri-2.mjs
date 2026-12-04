/* QA raporu 2 (2026-12-04) düzeltmelerinin denetimi:
   1) İlk girişteki profil sihirbazı: aria-hidden yok, role=dialog + aria-modal, odak içeride, Tab dışarı kaçmaz, zorunluyken Escape kapatmaz
   2) e-Nabız penceresi: diyalog rolü, adlı kapatma düğmesi, Escape kapatır, koyu temada bırakma alanı okunur; VitaAI paneli: rol + adlı düğmeler
   3) VitaAI düğmesi Rapor > Doktorum "İzin ver" düğmesini hiçbir kaydırma konumunda örtmez (375 / 847 / 1440)
   4) Ana sayfa yatay sekmeleri: köşe/gölge kırpılmaz, dinlenmede komşu sekme görünmez
   5) VitaAI boş soru uyarı verir; yerel modda "Uygulama Yardımı" kullanım rehberi döner (Laboratuvar özeti değil)
   6) İlaç örneği yer tutucusu sığar; NeyimVar? son adım metni konumdan bağımsız; ALT kaynağı var; kurtarma kodu şablonu gizli
   Çalıştırma: depo kökünde `npx serve -l 8080 .`, sonra `node tests/qa-duzeltmeleri-2.mjs` (VT_PORT ile başka kapı). */
import { boot, sleep } from './lib.mjs';
import { fakeCloudPreload } from './bulut-sahte.mjs';
let fail = 0;
const ok = (c, m, d) => { console.log((c ? 'OK   ' : 'FAIL ') + m + (d !== undefined ? ' -> ' + (typeof d === 'string' ? d : JSON.stringify(d)) : '')); if (!c) fail++; };
const contrast = (fg, bg) => { const rgb = s => s.match(/[\d.]+/g).slice(0, 3).map(Number); const lum = c => { const a = c.map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2]; }; const L1 = lum(rgb(fg)), L2 = lum(rgb(bg)); return (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05); };

/* ---------- Bulut hasta (sahte bulut): 1, 3 ---------- */
{
  const { b, p, errs } = await boot({ register: false, preload: fakeCloudPreload });
  await p.setViewport({ width: 390, height: 844 });
  const fill = (id, v) => p.evaluate((id, v) => { document.getElementById(id).value = v; }, id, v);
  await p.evaluate(() => { VitaAuthUI.showCloud(); VitaAuthUI.setMode('register'); VitaAuthUI.setAcct('patient'); });
  await fill('cloudInputFullName', 'Hasta Pelin'); await fill('cloudInputIdentifier', 'pelin'); await fill('cloudInputPassword', 'hasta1234'); await fill('cloudInputPasswordConfirm', 'hasta1234');
  await p.evaluate(() => { cloudConsentCheckbox.checked = true; });
  await p.click('#cloudSubmitBtn'); await sleep(1800);

  const pm = await p.evaluate(() => { const m = profileModal; return { shown: getComputedStyle(m).display === 'flex', ah: m.getAttribute('aria-hidden'), role: m.getAttribute('role'), modal: m.getAttribute('aria-modal'), lbl: m.getAttribute('aria-labelledby'), active: document.activeElement.id, inside: m.contains(document.activeElement) }; });
  ok(pm.shown && pm.ah !== 'true' && pm.role === 'dialog' && pm.modal === 'true' && pm.lbl === 'profileModalTitle', '1: sihirbaz açık, aria-hidden yok, role=dialog, aria-modal, başlıkla etiketli', pm);
  ok(pm.inside && pm.active === 'modalInputName', '1: odak sihirbazın ilk alanında (Ad)', pm.active);
  for (let i = 0; i < 25; i++) await p.keyboard.press('Tab');
  ok(await p.evaluate(() => profileModal.contains(document.activeElement)), '1: 25 kez Tab sonrası odak hâlâ sihirbazda');
  await p.keyboard.press('Escape'); await sleep(200);
  ok(await p.evaluate(() => getComputedStyle(profileModal).display === 'flex'), '1: ilk girişte (zorunlu) Escape sihirbazı kapatmaz');
  ok(await p.evaluate(() => { const n = btnProfileStepNext, s = btnProfileSave; return !n.closest('[aria-hidden="true"]') && !s.closest('[aria-hidden="true"]'); }), '1: Devam Et / Kaydet düğmeleri erişilebilirlik ağacında');
  await p.evaluate(() => { closeProfileModal(); try { finishVitaSpotlightTour(true); } catch (e) {} });
  await p.evaluate(() => openProfileModal(true)); await sleep(200);
  await p.keyboard.press('Escape'); await sleep(200);
  ok(await p.evaluate(() => getComputedStyle(profileModal).display === 'none' && profileModal.getAttribute('aria-hidden') === 'true'), '1: düzenleme modunda Escape kapatır, aria-hidden geri gelir');

  for (const vp of [{ width: 1440, height: 900 }, { width: 847, height: 700 }, { width: 375, height: 812, isMobile: true, hasTouch: true }]) {
    await p.setViewport(vp); await p.evaluate(() => VitaDoctors.open()); await sleep(600);
    const r = await p.evaluate(async () => {
      const hits = [], max = document.scrollingElement.scrollHeight - innerHeight; let shown = 0;
      for (let y = 0; y <= max; y += 20) {
        scrollTo(0, y); await new Promise(r => setTimeout(r, 30));
        document.documentElement.classList.remove('vt-scrolling'); VitaFab.check();
        if (vitaAiFab.classList.contains('vita-fab-hidden')) continue;
        shown++;
        const a = doctorAddBtn.getBoundingClientRect(), f = vitaAiFab.getBoundingClientRect();
        if (a.width && !(a.right <= f.left || a.left >= f.right || a.bottom <= f.top || a.top >= f.bottom)) hits.push(y);
      }
      return { hits, shown };
    });
    ok(r.hits.length === 0 && r.shown > 0, `3: ${vp.width}px — VitaAI düğmesi "İzin ver"i örtmez (görünür kaldığı konum: ${r.shown})`, r.hits);
  }
  ok(!errs.length, '1/3: sayfa hatası yok', errs.slice(0, 3));
  await b.close();
}

/* ---------- Yerel test hesabı: 2, 4, 5, 6 ---------- */
{
  const { b, p, errs } = await boot({});
  await p.setViewport({ width: 390, height: 844 });
  await p.evaluate(() => { try { closeProfileModal(); } catch (e) {} try { finishVitaSpotlightTour(true); } catch (e) {} });

  // 2) e-Nabız
  await p.evaluate(() => { navigateToView('view-labs'); openENabizModal(); }); await sleep(300);
  const en = await p.evaluate(() => { const m = eNabizModal, x = m.querySelector('button[onclick*="closeENabizModal"]'); return { role: m.getAttribute('role'), modal: m.getAttribute('aria-modal'), lbl: document.getElementById(m.getAttribute('aria-labelledby'))?.textContent, x: x && x.getAttribute('aria-label'), inside: m.contains(document.activeElement) }; });
  ok(en.role === 'dialog' && en.modal === 'true' && /e-Nabız/.test(en.lbl || '') && !!en.x && en.inside, '2: e-Nabız penceresi diyalog, başlıkla etiketli, X adlı, odak içeride', en);
  await p.keyboard.press('Escape'); await sleep(200);
  ok(await p.evaluate(() => getComputedStyle(eNabizModal).display === 'none'), '2: Escape e-Nabız penceresini kapatır');
  await p.evaluate(() => { document.documentElement.setAttribute('data-theme', 'dark'); openENabizModal(); }); await sleep(300);
  const dz = await p.evaluate(() => { const lab = document.querySelector('#pdfUploadDropzoneArea label'); const card = eNabizModal.firstElementChild; const sub = lab.querySelector('.text-slate-500'), title = lab.querySelector('.text-navy-900'); return { lab: getComputedStyle(lab).backgroundColor, card: getComputedStyle(card).backgroundColor, sub: getComputedStyle(sub).color, title: getComputedStyle(title).color }; });
  // bırakma alanı zemini yarı saydam: kart rengiyle karıştırılarak hesaplanır
  const mix = (top, under) => { const t = top.match(/[\d.]+/g).map(Number), u = under.match(/[\d.]+/g).map(Number); const a = t[3] === undefined ? 1 : t[3]; return `rgb(${[0, 1, 2].map(i => Math.round(t[i] * a + u[i] * (1 - a))).join(',')})`; };
  const bgEff = mix(dz.lab, dz.card);
  const c1 = contrast(dz.sub, bgEff), c2 = contrast(dz.title, bgEff);
  ok(c1 >= 4.5 && c2 >= 4.5, `2: koyu temada bırakma alanı yazıları okunur (açıklama ${c1.toFixed(1)}:1, başlık ${c2.toFixed(1)}:1)`, { ...dz, bgEff });
  await p.evaluate(() => { closeENabizModal(); document.documentElement.setAttribute('data-theme', 'light'); });
  const ai = await p.evaluate(() => { const box = document.getElementById('vita-ai-chatbox'); const btns = [...box.querySelectorAll('button')].filter(x => !x.textContent.trim()); return { role: box.getAttribute('role'), label: box.getAttribute('aria-label'), unnamed: btns.filter(x => !x.getAttribute('aria-label')).map(x => x.outerHTML.slice(0, 80)) }; });
  ok(ai.role === 'dialog' && !!ai.label && ai.unnamed.length === 0, '2: VitaAI paneli role=dialog + adlı; yazısız tüm düğmelerin erişilebilir adı var', ai);

  // 4) Ana sayfa sekmeleri
  await p.setViewport({ width: 1440, height: 900 });
  await p.evaluate(() => navigateToView('view-home')); await sleep(400);
  for (const tab of ['1', '0']) { await p.click(`[data-home-tab="${tab}"]`); await sleep(600); }
  const rail = await p.evaluate(() => { const v = document.querySelector('.vhs-viewport'), cs = getComputedStyle(v); const panes = [...document.querySelectorAll('.vhs-pane')]; return { radius: cs.borderRadius, clip: cs.overflowX, margin: cs.getPropertyValue('overflow-clip-margin'), hiddenNeighbor: panes.filter(x => !x.classList.contains('is-active')).every(x => getComputedStyle(x).opacity === '0' && x.innerText.trim().length > 0), activeVisible: getComputedStyle(document.querySelector('.vhs-pane.is-active')).opacity === '1' }; });
  ok(rail.radius === '0px' && rail.clip === 'clip' && rail.hiddenNeighbor && rail.activeVisible, '4: kart köşesi/gölgesi kırpılmaz, dinlenmede komşu sekme görünmez (metni okunabilir kalır)', rail);

  const strip = await p.evaluate(() => { const f = vitaAiFab.getBoundingClientRect(), s = document.getElementById('vitaMedicalStrip'); const r = s && s.getBoundingClientRect(); return { fabBottom: Math.round(f.bottom), stripTop: r ? Math.round(r.top) : null }; });
  ok(strip.stripTop === null || strip.fabBottom <= strip.stripTop, '3: 1440px — VitaAI düğmesi "Tanı koymaz" şeridine binmez', strip);
  ok(await p.evaluate(() => { VitaFab.check(); return !vitaAiFab.classList.contains('vita-fab-hidden'); }), '3: 1440px ana sayfada VitaAI düğmesi görünür (gereksiz gizlenmez)');
  // 5) VitaAI
  await p.setViewport({ width: 390, height: 844 });
  await p.evaluate(() => { navigateToView('view-home'); VitaAIChat.toggle(true); }); await sleep(300);
  const n0 = await p.evaluate(() => document.getElementById('ai-chat-messages').children.length);
  await p.evaluate(() => { document.getElementById('ai-user-input').value = '  '; document.querySelector('#vita-ai-chatbox form').requestSubmit(); }); await sleep(300);
  const empty = await p.evaluate(() => ({ invalid: document.getElementById('ai-user-input').getAttribute('aria-invalid'), toast: document.body.innerText.includes('Soru boş') }));
  ok(empty.invalid === 'true' && empty.toast && n0 === await p.evaluate(() => document.getElementById('ai-chat-messages').children.length), '5: boş soru gönderilmez, "Soru boş" uyarısı + alan işaretli', empty);
  await p.evaluate(() => VitaAIChat.sendPreset('uygulama')); await sleep(3000);
  const help = await p.evaluate(() => document.getElementById('ai-chat-messages').lastElementChild.innerText);
  ok(/Uygulama Yardımı/.test(help) && /Değerleri elle gir/.test(help) && /Takviye Ekle/.test(help) && !/Laboratuvar özeti/.test(help), '5: "Uygulama Yardımı" yerel modda kullanım rehberi döner', help.replace(/\s+/g, ' ').slice(0, 140));
  await p.evaluate(() => VitaAIChat.toggle(false));

  // 6) metinler
  const ph = await p.evaluate(() => { openProfileModal(true); VitaProfileSteps.go(2); const i = modalCustomMedications, cs = getComputedStyle(i); const c = document.createElement('canvas').getContext('2d'); c.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`; const w = c.measureText(i.placeholder).width; const avail = i.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight); closeProfileModal(); return { text: i.placeholder, w: Math.round(w), avail: Math.round(avail) }; });
  ok(ph.w <= ph.avail, `6: ilaç örneği yer tutucusu 390px'te sığar (${ph.w} ≤ ${ph.avail} px)`, ph.text);
  const hint = await p.evaluate(async () => { navigateToView('view-neyim'); await new Promise(r => setTimeout(r, 300)); for (let i = 0; i < 8; i++) { const n = document.getElementById('anamnesisStepNext'); if (n && !n.hidden) n.click(); await new Promise(r => setTimeout(r, 150)); } return document.getElementById('anamnesisStepHint').textContent; });
  ok(/Sonuçları Gör/.test(hint) && !/Aşağıdaki/.test(hint), '6: NeyimVar? son adım metni konumdan bağımsız', hint);
  const alt = await p.evaluate(() => { navigateToView('view-settings'); const it = document.querySelector('.vkb-set-item[data-src-key="alt"] small'); return it ? it.textContent : (window.VitaKaynak ? 'yok' : 'liste bulunamadı'); });
  ok(/^[1-9]\d* kaynak/.test(alt), '6: Ayarlar > Kaynaklar\'da ALT en az 1 kaynak', alt);
  const rc = await p.evaluate(() => { const bx = document.getElementById('settingsRecoveryCodeBox'); return { cls: bx.classList.contains('hidden'), display: getComputedStyle(bx).display }; });
  ok(rc.cls && rc.display === 'none', '6: kurtarma kodu şablonu "Yeni kod oluştur"dan önce gizli (display:none)', rc);
  ok(!errs.length, '2/4/5/6: sayfa hatası yok', errs.slice(0, 3));
  await b.close();
}
console.log(fail ? `\n${fail} denetim BAŞARISIZ` : '\nTüm denetimler geçti');
process.exit(fail ? 1 : 0);

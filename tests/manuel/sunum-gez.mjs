/* Demo hesaplarda sunum rehberini baştan sona oynatır (gerçek sunucu; şifreler tests/manuel/.demo-hesaplar.json).
   Çalıştırma: VT_PORT=8090 [VT_SHOTS=<klasör>] node tests/manuel/sunum-gez.mjs */
import fs from 'fs';
import { boot, sleep } from '../lib.mjs';
const acc = JSON.parse(fs.readFileSync(new URL('./.demo-hesaplar.json', import.meta.url), 'utf8'));
const OUT = process.env.VT_SHOTS || ''; // ekran görüntüsü klasörü (isteğe bağlı)
const { b, p, errs } = await boot({ register: false });
await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 1 }); p.setDefaultTimeout(30000); p.on('dialog', d => d.accept());
const fill = (id, v) => p.evaluate((id, v) => { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); }, id, v);
const close = () => p.evaluate(() => { try { closeProfileModal(); } catch (e) {} try { finishVitaSpotlightTour(true); } catch (e) {} });
for (const k of (process.env.VT_ACC || 'ayse,mehmet,zeynep').split(',')) {
  const a = acc[k];
  await p.evaluate(() => { openAuthModal(); VitaAuthUI.showCloud(); VitaAuthUI.setMode('login'); });
  await fill('cloudInputIdentifier', a.username); await fill('cloudInputPassword', a.password);
  await p.evaluate(() => document.getElementById('cloudSubmitBtn').click());
  for (let i = 0; i < 40; i++) { await sleep(500); if (await p.evaluate(id => activeUserId === id, a.id)) break; }
  await sleep(4000); await close(); await sleep(800);
  const info = await p.evaluate(() => ({ key: VitaSunum.current(), pill: !!document.querySelector('#vitaSunumCard .vsr-pill'), drawer: !document.getElementById('drawer-nav-sunum').classList.contains('hidden') }));
  console.log(a.username, JSON.stringify(info));
  if (!info.key) continue;
  console.log('  KALKAN:', JSON.stringify(await p.evaluate(() => { try { return evaluateClinicalDrugNutrientInteractions(null).interactions.map(c => c.severity[0] + ':' + c.title); } catch (e) { return String(e); } })));
  const n = await p.evaluate(() => VitaSunum.guides[VitaSunum.current()].steps.length);
  for (let i = 0; i < n; i++) {
    await p.evaluate(i => VitaSunum.go(i), i); await sleep(2200);
    const r = await p.evaluate(() => ({ hl: document.querySelectorAll('.vsr-hl').length, view: state.activeTab, title: document.querySelector('.vsr-title')?.textContent }));
    console.log('  ', r.title, '| görünüm', r.view, '| vurgu', r.hl);
    if (OUT) await p.screenshot({ path: OUT + '/' + k + '-' + (i + 1) + '.png' });
  }
  await p.evaluate(() => { try { closeAddSupplementModal(); } catch (e) {} try { closeOnboardingModal(); } catch (e) {} handleLogout(); }); await sleep(1500);
}
console.log('hatalar:', errs.filter(e => !/Failed to load resource/.test(e)).slice(0, 5).join(' | ') || 'yok');
await b.close();

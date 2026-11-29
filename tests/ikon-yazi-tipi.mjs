/* Simge yazı tipi alt kümesi (tools/ikon-alt-kume.py): css/fontawesome.css'teki HER simge, sayfanın yüklediği
   fa-solid-900.woff2'de gerçekten var mı? Yoksa simge kutucuk/boş görünür.
   Yöntem: simge "Font Awesome 6 Free, serif" ile ve yalnız "serif" ile tuvale çizilir; yazı tipinde yoksa tarayıcı
   ikisinde de aynı yedek yazı tipini kullanır → iki çizim aynı çıkar (= eksik).
   Ayrıca: yazı tipi küçük (≤ 40 KB) ve sayfada simgeler görünüyor.
   Çalıştırma: VT_PORT=8090 node tests/ikon-yazi-tipi.mjs */
import fs from 'fs';
import { boot, sleep } from './lib.mjs';

const results = []; const log = (n, ok, d) => { results.push(ok); console.log((ok ? 'OK   ' : 'FAIL ') + n + (d ? ' -> ' + d : '')); };
const css = fs.readFileSync(new URL('../css/fontawesome.css', import.meta.url), 'utf8');
const byClass = [...css.matchAll(/\.fa-([a-z0-9-]+)\{--fa:"\\([0-9a-f]{4,5})"/g)].map(m => ({ name: m[1], cp: parseInt(m[2], 16) })).filter(x => x.cp >= 0xe000 && x.cp <= 0xf8ff);
const size = fs.statSync(new URL('../vendor/fontawesome/webfonts/fa-solid-900.woff2', import.meta.url)).size;
log('Solid simge yazı tipi küçük (alt küme ≤ 40 KB)', size <= 40 * 1024, Math.round(size / 1024) + ' KB');
log('css/fontawesome.css içinde simge sınıfları okundu', byClass.length >= 100, String(byClass.length));

const { b, p, errs } = await boot({ register: false });
await p.evaluate(() => new Promise(r => { if (document.getElementById('vitatakip-icon-font-faces')) r(); else window.addEventListener('load', () => setTimeout(r, 400)); setTimeout(r, 3000); }));
await p.evaluate(() => document.fonts.load('900 32px "Font Awesome 6 Free"', '\uf00c'));
await sleep(300);
// Yazı tipinde OLMAYAN özel karakterlerde tarayıcı yedek yazı tipine geçmez, Font Awesome'ın "bulunamadı" (.notdef)
// kutucuğunu çizer. Bu yüzden her simge, kesinlikle olmayan U+E000'ın çizimiyle karşılaştırılır: aynıysa eksiktir.
const check = list => {
  const cv = document.createElement('canvas'); cv.width = 48; cv.height = 48; const g = cv.getContext('2d', { willReadFrequently: true });
  const draw = cp => { g.clearRect(0, 0, 48, 48); g.font = '900 32px "Font Awesome 6 Free"'; g.fillStyle = '#000'; g.textBaseline = 'top'; g.fillText(String.fromCodePoint(cp), 4, 4); return Array.from(g.getImageData(0, 0, 48, 48).data).join(','); };
  const notdef = draw(0xe000);
  return list.filter(x => draw(x.cp) === notdef).map(x => x.name + ' (' + x.cp.toString(16) + ')');
};
const missing = await p.evaluate(check, byClass);
log(`CSS'teki ${byClass.length} simgenin hepsi yazı tipinde var (eksik yok)`, missing.length === 0, missing.slice(0, 10).join(', '));
// Denetimin kendisi: tam yazı tipinde olup alt kümede OLMAYAN U+F001 eksik, alt kümedeki U+F00C (onay) var sayılmalı
const probe = await p.evaluate(check, [{ name: 'alt-kumede-yok', cp: 0xf001 }, { name: 'onay', cp: 0xf00c }]);
log('Denetim yöntemi çalışır: alt kümede olmayan simge "eksik", olan "var" sayılır', probe.length === 1 && /alt-kumede-yok/.test(probe[0]), JSON.stringify(probe));
await p.evaluate(() => { const h = document.querySelector('#mobile-nav-view-home i, .fa-solid'); return h; });
const shown = await p.evaluate(() => { const i = document.querySelector('#vitaLegalOnboarding .fa-solid, .fa-solid'); if (!i) return null; const cs = getComputedStyle(i, '::before'); return { family: cs.fontFamily, content: cs.content }; });
log('Sayfadaki simgeler Font Awesome yazı tipini kullanır', !!shown && /Font Awesome/.test(shown.family), JSON.stringify(shown));
log('Sayfa hatası yok', errs.length === 0, errs.slice(0, 2).join(' | '));
console.log(`ÖZET ${results.filter(Boolean).length}/${results.length}`);
await b.close();

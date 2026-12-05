/* Eczane takviye barkod listesi (tools/takviye-barkod.mjs → data/tr-supplements.json, "_eczane": 1 kayıtlar).
   Denetlenen: katalog yüklenir; EAN-13 ve başında 0 olan UPC-A barkodlar bulunur (0'lı / 0'sız); bulunan ürün Takviye Ekle
   formuna "undefined" yazmadan işlenir (etken madde / doz boş, kutu adedi addan); adla arama yeni ürünleri getirir;
   kozmetik ve geçersiz barkodlar katalogda yoktur; çakışan eski barkod artık yanlış ürünü göstermez; ilaç modülüne karışmaz.
   Çalıştırma: depo kökünde `npx serve -l 8080 .`, sonra `node tests/takviye-barkod-listesi.mjs` (VT_PORT ile başka kapı). */
import { boot, sleep } from './lib.mjs';
const { b, p, errs } = await boot({});
await p.setViewport({ width: 390, height: 844 });
let fail = 0;
const ok = (c, m, d) => { console.log((c ? 'OK   ' : 'FAIL ') + m + (d !== undefined ? ' -> ' + (typeof d === 'string' ? d : JSON.stringify(d)) : '')); if (!c) fail++; };
await p.evaluate(() => { try { closeProfileModal(); } catch (e) {} try { finishVitaSpotlightTour(true); } catch (e) {} });

const cat = await p.evaluate(async () => { const c = await loadVitaCatalog('supplement'); return { n: c.length, eczane: c.filter(i => i._eczane).length }; });
ok(cat.n > 1000 && cat.eczane > 1000, 'Katalog yüklendi (eczane listesiyle)', cat);

const look = code => p.evaluate(async c => { const r = await lookupVitaBarcode('supplement', c, { shared: false }); return { found: r.found, source: r.source, name: r.item && r.item.urunAdi, form: r.item && r.item.form, adet: r.item && r.item.kutuAdedi }; }, code);
const ean = await look('8697595873786');
ok(ean.found && ean.source === 'catalog' && /Microfer/.test(ean.name) && ean.form === 'Kapsül' && ean.adet === 60, 'EAN-13: Orzax Ocean Microfer bulunur (form + kutu adedi)', ean);
const upc = await look('033984017603'), upc0 = await look('0033984017603'), upcNo0 = await look('33984017603');
ok(upc.found && /Fish Oil/.test(upc.name) && upc0.found && upc0.name === upc.name, 'UPC-A (başında 0): Solgar Fish Oil 12 ve 13 haneli okumada bulunur', [upc.name, upc0.name]);
ok(!/Methylcobalamin/.test(upc.name || ''), 'Çakışan eski barkod artık "Methylcobalamin" göstermez', upc.name);
// Başındaki 0 atılmış anahtar (uygulama içi çağıranlar böyle verir) da bulunur — eskiden başı 0 olan tüm UPC-A barkodlar
// Takviye Ekle'de okutulunca "bulunamadı" diyordu (video incelemesi 2026-12-05)
ok(upcNo0.found && upcNo0.name === upc.name, 'Başındaki 0 atılmış kod (33984017603) de aynı ürünü bulur', upcNo0.name);
const shortJunk = await look('12345');
ok(!shortJunk.found, 'Çok kısa rakam dizisi barkod sayılmaz', shortJunk);
const nb = await look('074312169809');
ok(nb.found && /Ester-C/.test(nb.name), "Nature's Bounty (UPC-A 0743…) bulunur", nb.name);
const cosm = await look('8697595874196'), serum = await look('8680131758258'), internal = await look('9900000093485');
ok(!cosm.found && !serum.found && !internal.found, 'Kozmetik (el kremi, serum) ve eczane iç kodu (99…) katalogda yok', [cosm.found, serum.found, internal.found]);
const biotin = await look('033984017740');
ok(biotin.found && /Biotin/.test(biotin.name), 'Sitede "Saç Bakımı"na konmuş Solgar Biotin kapsül takviye olarak var', biotin.name);
// Kontrol hanesi düzeltilerek eklenenler (tools/takviye-barkod.mjs CHECKDIGIT_FIX, "_barkodTahmini": 1); hatalı hâlleri eşleşmez
const fixed = await Promise.all(['8684674069307', '8681734108099', '8681734108075', '8683735224884'].map(look));
ok(fixed.every(f => f.found) && /MagnaPro/.test(fixed[0].name) && /Reishi/.test(fixed[1].name) && /Spirulina/.test(fixed[2].name) && /5-HTP/.test(fixed[3].name), 'Kontrol hanesi düzeltilen 4 ürün bulunur (Voonka, Reishi, Spirulina, 5-HTP)', fixed.map(f => f.name));
const d3k2 = await look('8681734108259');
ok(d3k2.found && /D3 & K2/.test(d3k2.name), 'Dr. Ümit Aktaş D3 & K2 Damla mevcut barkoduyla bulunur', d3k2.name);
const asMed = await p.evaluate(async () => (await lookupVitaBarcode('medication', '8697595873786')).found);
ok(!asMed, 'Takviye barkodu ilaç modülünde ilaç olarak çıkmaz');

const hits = await p.evaluate(() => searchVitaProducts('supplement', 'microfer', 6).map(h => h.urunAdi));
ok(hits.some(h => /Microfer/.test(h)), 'Adla arama: "microfer" yeni ürünü getirir', hits);
const hits2 = await p.evaluate(() => searchVitaProducts('supplement', 'd vitamini', 6).length);
ok(hits2 >= 3, 'Kategoriyle arama: "d vitamini" sonuç verir', hits2);

// Takviye Ekle: barkod okutma akışı → form
await p.evaluate(() => openAddSupplementModal()); await sleep(500);
await p.evaluate(() => handleAddSupBarcodeDecoded('8697595873786')); await sleep(1200);
const form = await p.evaluate(() => { const v = id => (document.getElementById(id) || {}).value; return { name: v('manualSupName'), brand: v('manualSupBrandActive'), form: v('manualSupFormText'), dose: v('manualSupDose'), box: v('manualSupBoxCount'), all: [...document.querySelectorAll('#addSupplementModal input, #addSupplementModal textarea')].map(i => i.value).join(' ') }; });
ok(/Microfer/.test(form.name) && /^Orzax — .*Demir/.test(form.brand) && form.form === 'Kapsül' && form.box === '60' && /mg/.test(form.dose), 'Takviye Ekle: okutulan barkod formu doldurur (ad, marka — etken, form, miktar, kutu adedi)', form);
ok(!/undefined|null|NaN/.test(form.all), 'Formda "undefined/null/NaN" yok (etken madde / doz boş kalır)');

/* Ürün sayfası verisiyle zenginleştirme (2026-12-05): marka + etken, form, etiketteki miktar, stok, günlük doz */
const fillOf = async code => { await p.evaluate(() => openAddSupplementModal()); await sleep(250); await p.evaluate(c => handleAddSupBarcodeDecoded(c), code); await sleep(1300);
  return p.evaluate(() => { const v = id => (document.getElementById(id) || {}).value; return { marka: v('manualSupBrandActive'), form: v('manualSupFormText'), miktar: v('manualSupDose'), stok: v('manualSupBoxCount'), gunluk: v('manualSupDailyDose'), birim: v('manualSupDoseUnit') }; }); };
const f1 = await fillOf('8697595872765');
ok(f1.marka === 'Orzax — Biotin' && f1.form === 'Kapsül' && f1.miktar === '5000 mcg' && f1.stok === '60' && f1.birim === 'kapsül', 'Orzax Biotin: marka — etken, form, miktar, stok otomatik', f1);
const f2 = await fillOf('8681734108211');
ok(/EPA, DHA/.test(f2.marka) && /^2 kapsülde: EPA 330 mg/.test(f2.miktar) && f2.gunluk === '2', 'Omega 3 (2 kapsülde): miktar ölçüsüyle yazılır, günde 2', f2);
const f3 = await fillOf('8683735224013');
ok(f3.form === 'Damla' && f3.stok === '400' && f3.birim === 'damla', 'Damla ürününde stok bilgisi yoksa 400 damla (eskiden 30)', f3);
const f4 = await fillOf('8681734108310');
ok(f4.form === 'Kapsül' && /Demir/.test(f4.marka), 'Dr. Ümit Aktaş Demir: form Kapsül ve etken Demir otomatik (videodaki ürün)', f4);
const preg = await p.evaluate(async () => { const r = await lookupVitaBarcode('supplement', '5021265248322', { shared: false }); return r.item; });
ok(!/B12[^,+]*6(,00)? mg/.test(JSON.stringify(preg)), 'Kaynakta "B12 6 mg" yazım hatası katalogda mcg olarak düzeltilmiş', preg && preg.dozaj);
const cov = await p.evaluate(async () => { const c = (await loadVitaCatalog('supplement')).filter(i => i._eczane); const n = f => c.filter(f).length / c.length; return { form: n(i => i.form), stok: n(i => i.kutuAdedi), etken: n(i => i.etkenMadde), miktar: n(i => i.dozaj) }; });
ok(cov.form > 0.98 && cov.stok > 0.85 && cov.etken > 0.94 && cov.miktar > 0.84, 'Eczane kayıtlarında kapsama: form, stok, etken, miktar', cov);

/* Video incelemesi (2026-12-05) düzeltmeleri */
// Doz addan: Solgar Biotin 5000 mcg → Etiketteki miktar
await p.evaluate(() => handleAddSupBarcodeDecoded('033984017740')); await sleep(1200);
const bio = await p.evaluate(() => ({ dose: manualSupDose.value, per: (document.getElementById('vspStrengthPer') || {}).textContent }));
ok(bio.dose === '5000 mcg' && bio.per === '(1 adette)', 'Etiketteki miktar addan gelir (5000 mcg), etiket "(1 adette)"', bio);
// Uzun ad kesilmez: ürün adı kutusu satır kaydırır, Enter yeni satır açmaz
await p.evaluate(() => handleAddSupBarcodeDecoded('8681734108259')); await sleep(800);
const longName = 'Erbatab D3K2 Vitamin Damla 20 ml D3 ve K2 Vitaminleri İçeren Sıvı Formül';
await p.evaluate(n => { const t = manualSupName; t.value = n; t.dispatchEvent(new Event('input', { bubbles: true })); }, longName);
await p.focus('#manualSupName'); await p.keyboard.press('Enter'); await sleep(100);
const nm = await p.evaluate(() => { const t = manualSupName; return { tag: t.tagName, fits: t.scrollHeight <= t.clientHeight + 2, nl: /\n/.test(t.value), rows: Math.round(t.clientHeight / parseFloat(getComputedStyle(t).lineHeight)) }; });
ok(nm.tag === 'TEXTAREA' && nm.fits && !nm.nl, 'Uzun ürün adı kutuda tamamen görünür (satır kaydırır), Enter yeni satır açmaz', nm);
// Birime göre "(1 damlada)" / "(1 püskürtmede)"
const per = await p.evaluate(() => { const out = {}; for (const f of ['Damla', 'Sprey', 'Saşe']) { const b = [...document.querySelectorAll('#vspForms [data-form]')].find(x => x.dataset.form === f); if (b) { b.click(); out[f] = vspStrengthPer.textContent; } } return out; });
ok(per.Damla === '(1 damlada)' && (!per.Sprey || per.Sprey === '(1 püskürtmede)'), 'Etiketteki miktar birimi forma göre değişir', per);
// Yeşil bant görünürken alttaki büyük bildirim çıkmaz
await p.evaluate(() => { document.querySelectorAll('.toast, [id*=toast] > *').forEach(t => t.remove()); window.__toasts = []; const o = window.showToast; window.showToast = function (...a) { window.__toasts.push(a[0]); return o.apply(this, a); }; addSupBarcodeFeedbackBox.scrollIntoView({ block: 'center' }); });
await p.evaluate(() => handleAddSupBarcodeDecoded('8697595873786')); await sleep(900);
const tst = await p.evaluate(() => window.__toasts.filter(t => /Ürün tanındı/.test(t)).length);
ok(tst === 0, 'Yeşil bant ekrandayken "Ürün tanındı" bildirimi tekrar gösterilmez', tst);
// Rehber düğmesi ekleme sayfasında gizli (yönetici hesabı taklidi: düğme elle eklenir)
const pill = await p.evaluate(() => { const h = document.createElement('div'); h.className = 'vsr is-min'; h.id = '__vsrTest'; h.innerHTML = '<button class="vsr-pill">Uygulama Tanıtımı 1/13</button>'; document.body.appendChild(h); const onAdd = getComputedStyle(h).display; navigateToView('view-home'); const onHome = getComputedStyle(h).display; h.remove(); return { onAdd, onHome }; });
ok(pill.onAdd === 'none' && pill.onHome !== 'none', 'Küçük rehber düğmesi Takviye Ekle sayfasında gizli, Ana Sayfa\'da görünür', pill);
ok(!errs.length, 'Sayfa hatası yok', errs.slice(0, 3));
await b.close();
console.log(fail ? `\n${fail} denetim BAŞARISIZ` : '\nTüm denetimler geçti');
process.exit(fail ? 1 : 0);

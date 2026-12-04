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
ok(!upcNo0.found, '11 haneli eksik okuma (geçersiz uzunluk) eşleşmez', upcNo0);
const nb = await look('074312169809');
ok(nb.found && /Ester-C/.test(nb.name), "Nature's Bounty (UPC-A 0743…) bulunur", nb.name);
const cosm = await look('8697595874196'), serum = await look('8680131758258'), internal = await look('9900000093485');
ok(!cosm.found && !serum.found && !internal.found, 'Kozmetik (el kremi, serum) ve eczane iç kodu (99…) katalogda yok', [cosm.found, serum.found, internal.found]);
const biotin = await look('033984017740');
ok(biotin.found && /Biotin/.test(biotin.name), 'Sitede "Saç Bakımı"na konmuş Solgar Biotin kapsül takviye olarak var', biotin.name);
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
ok(/Microfer/.test(form.name) && form.brand === 'Orzax' && form.form === 'Kapsül' && form.box === '60', 'Takviye Ekle: okutulan barkod formu doldurur (ad, marka, form, kutu adedi)', form);
ok(!/undefined|null|NaN/.test(form.all), 'Formda "undefined/null/NaN" yok (etken madde / doz boş kalır)');
ok(!errs.length, 'Sayfa hatası yok', errs.slice(0, 3));
await b.close();
console.log(fail ? `\n${fail} denetim BAŞARISIZ` : '\nTüm denetimler geçti');
process.exit(fail ? 1 : 0);

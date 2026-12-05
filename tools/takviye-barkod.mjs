/* Takviye barkod listesini (eczane sitelerinden toplanmış marka / barkod / ürün adı) data/tr-supplements.json'a ekler.
   Kullanım:  node tools/takviye-barkod.mjs <all_barcodes.json> [--yaz]
     --yaz olmadan yalnız rapor üretir (hiçbir dosya değişmez). Rapor: tools/takviye-barkod-rapor.txt
   Girdi biçimi: { brands: [ { brand, products: [ { brand, barcode, format, product_name, category, url } ] } ] }

   Kurallar (uygulamaya uygunluk):
   - Barkod GS1 kontrol hanesiyle doğrulanır; 11 haneli kayıtta başa 0 eklenip (UPC-A) yeniden denenir.
     "990000…" gibi eczane iç stok kodları ve geçersiz barkodlar alınmaz.
   - Takviye olmayan ürünler alınmaz: saç / cilt / güneş bakımı, makyaj kategorileri; şampuan, krem, serum, losyon,
     güneş, masaj jeli gibi adlar (ama "60 Tablet + Şampuan Hediyeli" gibi takviye kutusu kalır).
   - TİTCK ruhsatlı ilaç listesinde (data/tr-ilac-barkod.json) olan barkod takviyeye eklenmez.
   - Katalogdaki mevcut zengin kayıtlar (etken madde, doz, zaman) korunur. Aynı barkod mevcut kayıtta FARKLI bir ürün
     adıyla varsa: mevcut katalogdaki barkodlar "doğrulanmamış olabilir" notuyla aktarılmıştı; eczane verisi esas alınır,
     eski kaydın barkodu kaldırılır (rapora yazılır).
   - Ad temizliği yalnız kampanya ifadeleri: "2.si %50 İndirim", "%30 Daha Fazla", "| İkincisi Hediye", "Takviye Edici Gıda".
   - Formu ve kutu adedi addan çıkarılır (Kapsül / Tablet / Yumuşak Kapsül / Damla …); etken madde / doz / zaman UYDURULMAZ,
     kullanıcı kutudan doldurur. Kategori (ör. "D Vitamini") aramada kullanılır. */
import fs from 'node:fs';
import path from 'node:path';
import { enrich } from './takviye-zenginlestir.mjs';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const [src, ...flags] = process.argv.slice(2);
if (!src) { console.error('Kullanım: node tools/takviye-barkod.mjs <all_barcodes.json> [--yaz] [--eski <önceki_all_barcodes.json>]'); process.exit(1); }
const WRITE = flags.includes('--yaz');
// --eski: yeni listede ADI BOŞ gelen ürünlerin adı önceki listeden tamamlanır (başka alan alınmaz)
const OLD = flags.includes('--eski') ? flags[flags.indexOf('--eski') + 1] : '';

const digitsOf = s => String(s ?? '').replace(/\D/g, '');
function gs1Valid(code) {
  if (![8, 12, 13, 14].includes(code.length)) return false;
  const d = [...code].map(Number), cd = d.pop();
  const sum = d.reverse().reduce((s, v, i) => s + v * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === cd;
}
const key = code => code.replace(/^0+/, '') || '0'; // uygulamadaki vitaBarcodeKey ile aynı

const NON_SUPP_CATS = /^(saç bakımı|cilt bakımı|güneş bakımı|makyaj|kişisel bakım|anne bebek > bebek bakım)/i;
const NON_SUPP_NAME = /(şampuan|sampuan|\bkrem(i)?\b|serum(u)?\b|losyon(u)?\b|güneş|\bspf\b|\bmaske(si)?\b|\btonik\b|\bsabun\b|masaj|duş jeli|saç spreyi|köpük|\bjel \d+\s*ml\b)/i;
const SUPP_FORM = /(tablet|kapsül|kaps\b|softjel|softgel|şase|saşe|damla|şurup|efervesan|gummies|çiğnenebilir|pastil|toz\b|takviye edici)/i;

function cleanName(n) {
  return String(n || '')
    .replace(/\s*\|\s*.*$/, '')                                  // "… | İkincisi Hediye"
    .replace(/\s*\d+\s*\.?\s*si\s*%\s*\d+\s*indirim(li)?/ig, '')    // "2.si %50 İndirim"
    .replace(/\s*%\s*\d+\s*daha fazla/ig, '')                       // "%30 Daha Fazla"
    .replace(/\s*ikincisi hediye/ig, '')
    .replace(/\s*-?\s*\d+\s*alana\s*\d+\s*(bedava|hediye)/ig, '') // "1 ALANA 1 BEDAVA", "1 Alana 1 Hediye"
    .replace(/\s*alana\s*\d+\s*\S+\s*hediye/ig, '')               // "Alana 30 Kapsül Hediye"
    .replace(/\s*-?\s*\d+\s*al\s*\d+\s*öde/ig, '')               // "3 al 2 öde"
    .replace(/\s*(içeren|içerikli)?\s*takviye edici gıda/ig, '')  // "… İçeren Takviye Edici Gıda" (sonda "İçeren" kalmasın)
    .replace(/\s{2,}/g, ' ')
    .replace(/\s*[-–]\s*$/, '')                                    // temizlikten sonra sonda kalan tire
    .trim();
}
function formOf(n) {
  const s = n.toLocaleLowerCase('tr-TR');
  if (/efervesan/.test(s)) return 'Efervesan Tablet';
  if (/çiğnenebilir tablet|chewable tablet/.test(s)) return 'Çiğnenebilir Tablet';
  if (/çiğnenebilir kapsül/.test(s)) return 'Çiğnenebilir Kapsül';
  if (/gummies|çiğnenebilir jel|jel form|çiğnenebilir/.test(s)) return 'Çiğnenebilir';
  if (/softjel|softgel|yumuşak (jel )?kapsül|yumuşak kutu kapsül/.test(s)) return 'Yumuşak Kapsül';
  if (/kapsül|kaps\b|\bcaps\b/.test(s)) return 'Kapsül';
  if (/tablet|\btb\b|\btab\b/.test(s)) return 'Tablet';
  if (/damla/.test(s)) return 'Damla';
  if (/sprey/.test(s)) return 'Sprey';
  if (/şurup/.test(s)) return 'Şurup';
  if (/saşe|şase|sachet/.test(s)) return 'Saşe';
  if (/\bpastil/.test(s)) return 'Pastil';
  if (/\b\d+\s*(gr|g)\b|\btoz\b|powder/.test(s)) return 'Toz';
  if (/\b\d+\s*ml\b|sıvı|liquid/.test(s)) return 'Sıvı';
  return '';
}
function countOf(n) {
  const unit = '(?:kapsül|kaps\\b|tablet|tb\\b|softjel|softgel|yumuşak|adet|saşe|şase|çiğnenebilir|efervesan|pastil|kutu)';
  // Rakam harfe bitişikse adet değildir ("Vitamin D3 Saşe 30 Saşe" → 30, 3 değil)
  // "60+60" ve "60 + 60" toplanır; "Wellman 50+ 30 Tablet"teki "50+" yaş ifadesidir (artıdan sonra boşluk, öncesinde yok)
  const plus = new RegExp(`(?:^|[\\s(])(\\d{1,3})(?:\\+|\\s+\\+\\s+)(\\d{1,3})\\s*${unit}`, 'i').exec(n);
  if (plus) return Number(plus[1]) + Number(plus[2]);
  const one = new RegExp(`(?:^|[\\s(])(\\d{1,3})\\s*${unit}`, 'i').exec(n);
  return one ? Number(one[1]) : 0;
}
/* Kontrol hanesi tutmayan kayıtlar için kullanıcının onayladığı düzeltmeler (2026-12-05): ilk 12 hane doğru kabul
   edilip son hane GS1'e göre hesaplandı. KUTUDAN DOĞRULANMADI — katalogda "_barkodTahmini": 1 ile işaretlenir.
   (Dr. Ümit Aktaş D3 K2 Damla 8681734108230 eklenmedi: hesaplanan 8681734108235 başka ürünün barkodu; ürün zaten
   8681734108259 "Vitamin D3 & K2 Damla" olarak katalogda.) */
const CHECKDIGIT_FIX = new Map([
  ['8684674069301', '8684674069307'], // Voonka MagnaPro Night 30 Kapsül
  ['8681734108098', '8681734108099'], // Dr. Ümit Aktaş Reishi Mantarı Ekstresi 60 Kapsül
  ['8681734108070', '8681734108075'], // Dr. Ümit Aktaş Spirulina 120 Kapsül
  ['8683735224887', '8683735224884'], // Erbatab 5-HTP 100 mg 30 Tablet
]);
/* Etiketteki miktar: adda açıkça birimle yazılmışsa (481 mg, 5000 mcg, 1000 IU). Ambalaj ölçüsü (20 ml, 450 gr) alınmaz. */
function doseOf(n) {
  const m = /(\d+(?:[.,]\d+)?)\s*(mg|mcg|µg|μg|iu|ıu|ie)(?![a-zçğıöşü])/i.exec(n);
  if (!m) return '';
  const unit = m[2].toLowerCase().replace(/µg|μg/, 'mcg').replace(/ıu|ie/, 'iu');
  return `${m[1].replace(',', '.')} ${unit === 'iu' ? 'IU' : unit}`;
}
const catLeaf = c => String(c || '').split('>').map(s => s.trim()).filter(Boolean).pop() || '';

const input = JSON.parse(fs.readFileSync(path.resolve(src), 'utf8'));
const records = (input.brands || []).flatMap(b => (b.products || []).map(p => ({ ...p, brand: p.brand || b.brand })));
const oldNames = new Map();
if (OLD) {
  const prev = JSON.parse(fs.readFileSync(path.resolve(OLD), 'utf8'));
  (prev.brands || []).forEach(b => (b.products || []).forEach(p => { if (String(p.product_name || '').trim()) oldNames.set(digitsOf(p.barcode), p.product_name); }));
}
const catalogPath = path.join(root, 'data/tr-supplements.json');
const catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));
const ilac = JSON.parse(fs.readFileSync(path.join(root, 'data/tr-ilac-barkod.json'), 'utf8'));
const ilacKeys = new Set((ilac.r || []).map(r => key(digitsOf(r[0]))));
// Yalnız elle hazırlanmış (eczane listesinden gelmeyen) kayıtlarla karşılaştırılır: önceki çalıştırmanın "_eczane"
// kayıtları yazarken baştan yeniden üretilir (araç tekrar çalıştırılabilir; eskiden bunlar "tekrar" sayılıp siliniyordu).
const existingByKey = new Map(catalog.items.filter(i => i.barcode && !i._eczane).map(i => [key(digitsOf(i.barcode)), i]));

const report = { invalid: [], notSupplement: [], drug: [], duplicate: [], conflict: [], added: [], check: [] };
const added = new Map();
for (const r of records) {
  let code = digitsOf(r.barcode);
  if (code.length === 11 && gs1Valid('0' + code)) code = '0' + code;
  const guessed = CHECKDIGIT_FIX.has(code);
  if (guessed) code = CHECKDIGIT_FIX.get(code);
  let rawName = r.product_name;
  if (!String(rawName || '').trim() && oldNames.has(digitsOf(r.barcode))) { rawName = oldNames.get(digitsOf(r.barcode)); report.check.push(`${r.brand} | ${r.barcode} | ${rawName}\n    - ad: yeni listede boş → önceki listeden alındı`); }
  const name = cleanName(rawName);
  const line = `${r.brand} | ${code || r.barcode} | ${r.product_name}`;
  // 99… ile başlayan 13 haneli kodlar mağaza iç kodudur (GS1 kupon / iç kullanım), ürün barkodu değildir
  if (!name || !gs1Valid(code) || (code.length === 13 && code.startsWith('99'))) { report.invalid.push(line); continue; }
  const cat = String(r.category || '');
  // Kategori ya da ad kozmetik gibi görünse de adında takviye formu (tablet, kapsül, şurup…) varsa takviyedir:
  // siteler saç vitaminlerini "Saç Bakımı"na, bir şurubu "Makyaj"a koymuş olabiliyor.
  if ((NON_SUPP_CATS.test(cat) || NON_SUPP_NAME.test(name)) && !SUPP_FORM.test(name)) { report.notSupplement.push(`${line} | ${cat}`); continue; }
  const k = key(code);
  if (ilacKeys.has(k)) { report.drug.push(line); continue; }
  if (added.has(k)) { report.duplicate.push(line); continue; }
  const old = existingByKey.get(k);
  if (old) {
    const same = name.toLocaleLowerCase('tr-TR').split(/\s+/).slice(0, 2).join(' ') === old.urunAdi.toLocaleLowerCase('tr-TR').split(/\s+/).slice(0, 2).join(' ');
    if (same) { report.duplicate.push(`${line} (katalogda zaten: ${old.urunAdi})`); continue; }
    report.conflict.push(`${code}: katalogda "${old.urunAdi}" ↔ eczane verisi "${name}" → eczane verisi esas, eski kaydın barkodu kaldırıldı`);
    delete old.barcode;
  }
  const item = { urunAdi: name.slice(0, 120), marka: String(r.brand || '').trim() };
  // Form, stok, etken madde, etiketteki miktar: ürün sayfası alanları (varsa) + ad; çelişkiler rapora (tools/takviye-zenginlestir.mjs)
  const e = enrich(r, name, { formOf, countOf, doseOf });
  for (const f of ['form', 'kutuAdedi', 'etkenMadde', 'dozaj', 'gunlukDoz']) if (e[f]) item[f] = e[f];
  if (e.issues.length) report.check.push([`${r.brand} | ${code} | ${name}`, ...e.issues.map(x => `    - ${x}`)].join('\n'));
  const leaf = catLeaf(cat); if (leaf && !/^(diğer|takviye edici gıdalar?|vitamin ve sağlık)$/i.test(leaf)) item.kategori = leaf.slice(0, 60);
  item.barcode = code;
  if (guessed) item._barkodTahmini = 1;
  added.set(k, item);
  report.added.push(`${item.marka} | ${code} | ${item.urunAdi} | ${item.form || '-'} | ${item.kutuAdedi || '-'} | ${item.etkenMadde || '-'} | ${item.dozaj || '-'}${item.gunlukDoz ? ' | günde ' + item.gunlukDoz : ''}`);
}

const out = [
  `Kaynak: ${src}  (${records.length} kayıt, ${(input.brands || []).length} marka)`,
  `Eklenecek: ${report.added.length} · Kontrol notu olan: ${report.check.length} · Geçersiz barkod: ${report.invalid.length} · Takviye değil: ${report.notSupplement.length} · İlaç listesinde: ${report.drug.length} · Tekrar: ${report.duplicate.length} · Çakışma: ${report.conflict.length}`,
  '', '== GEÇERSİZ BARKOD (alınmadı)', ...report.invalid,
  '', '== TAKVİYE DEĞİL (alınmadı)', ...report.notSupplement,
  '', '== TİTCK İLAÇ LİSTESİNDE (alınmadı)', ...report.drug,
  '', '== TEKRAR (alınmadı)', ...report.duplicate,
  '', '== ÇAKIŞMA', ...report.conflict,
  '', '== DÜZELTİLEN / KONTROL EDİLECEK VERİ (ürün sayfası ↔ ad)', ...report.check,
  '', '== EKLENECEK', ...report.added
].join('\n');
fs.writeFileSync(path.join(root, 'tools/takviye-barkod-rapor.txt'), out);
console.log(out.split('\n').slice(0, 2).join('\n'));

if (WRITE) {
  // Önce elle hazırlanmış zengin kayıtlar, sonra eczane listesi (marka, ad sırasıyla)
  const fresh = [...added.values()].sort((a, b) => a.marka.localeCompare(b.marka, 'tr') || a.urunAdi.localeCompare(b.urunAdi, 'tr'));
  const base = catalog.items.filter(i => !i._eczane);
  catalog.items = [...base, ...fresh.map(i => ({ ...i, _eczane: 1 }))];
  catalog._meta = {
    ...catalog._meta, surum: 2, guncelleme: new Date().toISOString().slice(0, 10),
    eczaneListesi: `${fresh.length} takviye barkodu (${(input.brands || []).length} marka) — kaynak: ${input.source || 'eczane siteleri'}, ${String(input.generated_at || '').slice(0, 10)}. ` +
      '"_eczane": 1 olan kayıtlarda yalnız ad / marka / form / kutu adedi / kategori vardır; etken madde, doz ve zaman kutudan doldurulur.'
  };
  fs.writeFileSync(catalogPath, JSON.stringify(catalog, null, 1) + '\n');
  console.log(`Yazıldı: data/tr-supplements.json (${catalog.items.length} kayıt)`);
}

/* TİTCK "Ruhsatlı Beşeri Tıbbi Ürünler Listesi" (xlsx) → data/tr-ilac-barkod.json
   Kaynak: https://www.titck.gov.tr/dinamikmodul/85 (Kurum her ay yeni liste yayımlar; Beşeri Tıbbi Ürünler
   Ruhsatlandırma Yönetmeliği gereği kamuya açık liste). Ek kütüphane gerekmez: xlsx (zip + XML) burada açılır.

   Kullanım:  node tools/titck-ilac.mjs <indirilen.xlsx> [liste-tarihi ör. 2026-11-27]
   Çıktı:     data/tr-ilac-barkod.json  { _meta, r: [[barkod, ad, etkenMadde, atc], ...] }
   - Yalnız ruhsatı askıda OLMAYAN ürünler (askı sütunu "0") alınır.
   - Ürün ve etken madde adları okunur biçime getirilir (Türkçe büyük/küçük harf; mg/ml gibi birimler küçük).
   - Uygulama bu dosyayı yalnız barkod okutulunca / ilaç aranınca yükler (js/app/18a-urun-modulleri.js). */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const [, , src, listDateArg] = process.argv;
if (!src) { console.error('Kullanım: node tools/titck-ilac.mjs <Ruhsatlı Beşeri Tıbbi Ürünler Listesi.xlsx> [YYYY-AA-GG]'); process.exit(1); }
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');

/* ---- En küçük zip okuyucu (merkezi dizin) ---- */
function unzip(buf) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('zip değil (EOCD yok)');
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const files = {};
  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('bozuk merkezi dizin');
    const method = buf.readUInt16LE(p + 10), csize = buf.readUInt32LE(p + 20);
    const nlen = buf.readUInt16LE(p + 28), elen = buf.readUInt16LE(p + 30), clen = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.slice(p + 46, p + 46 + nlen).toString('utf8');
    files[name] = () => {
      const ln = buf.readUInt16LE(local + 26), le = buf.readUInt16LE(local + 28);
      const data = buf.slice(local + 30 + ln + le, local + 30 + ln + le + csize);
      return (method === 0 ? data : zlib.inflateRawSync(data)).toString('utf8');
    };
    p += 46 + nlen + elen + clen;
  }
  return files;
}

const xmlText = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, d) => String.fromCharCode(+d)).replace(/&amp;/g, '&');
function colIndex(ref) { let n = 0; for (const ch of ref.match(/^[A-Z]+/)[0]) n = n * 26 + (ch.charCodeAt(0) - 64); return n - 1; }

const files = unzip(fs.readFileSync(src));
const shared = [];
if (files['xl/sharedStrings.xml']) {
  for (const si of files['xl/sharedStrings.xml']().match(/<si>[\s\S]*?<\/si>/g) || []) {
    shared.push(xmlText((si.match(/<t[^>]*>([\s\S]*?)<\/t>/g) || []).map(t => t.replace(/<\/?t[^>]*>/g, '')).join('')));
  }
}
const sheet = files['xl/worksheets/sheet1.xml'];
if (!sheet) throw new Error('sheet1.xml yok');
const rows = [];
for (const row of sheet().match(/<row[^>]*>[\s\S]*?<\/row>/g) || []) {
  const out = [];
  for (const c of row.match(/<c [^>]*?(?:\/>|>[\s\S]*?<\/c>)/g) || []) {
    const ref = (c.match(/ r="([A-Z]+\d+)"/) || [])[1]; if (!ref) continue;
    const t = (c.match(/ t="([^"]+)"/) || [])[1];
    const v = (c.match(/<v>([\s\S]*?)<\/v>/) || [])[1];
    let val = '';
    if (t === 'inlineStr') val = xmlText((c.match(/<t[^>]*>([\s\S]*?)<\/t>/) || [])[1] || '');
    else if (v !== undefined) val = t === 's' ? shared[+v] : xmlText(v);
    out[colIndex(ref)] = val;
  }
  rows.push(out);
}

/* ---- Başlık satırı: sütunlar adla bulunur (TİTCK sütun sırasını değiştirirse de çalışsın) ---- */
const fold = s => String(s || '').toLocaleUpperCase('tr-TR').replace(/\s+/g, ' ').trim();
const hi = rows.findIndex(r => r && r.some(x => fold(x) === 'BARKOD'));
if (hi < 0) throw new Error('"BARKOD" başlığı bulunamadı');
const head = rows[hi].map(fold);
const col = name => head.findIndex(h => h && h.startsWith(name));
const C = { bc: col('BARKOD'), ad: col('ÜRÜN ADI'), etken: col('ETKİN MADDE'), atc: col('ATC KODU'), aski: head.findIndex(h => h && h.includes('ASKIDA')) };
for (const [k, v] of Object.entries(C)) if (v < 0) throw new Error('sütun yok: ' + k);

/* ---- Okunur ad: Türkçe küçük harf + sözcük başı büyük; birimler küçük, kısaltmalar büyük ---- */
const UNITS = new Set(['mg', 'ml', 'mcg', 'µg', 'g', 'gr', 'kg', 'iu', 'ıu', 'ui', 'mmol', 'meq', 'l', 'cm', 'mm', 'doz', 'mg/ml', 'mg/g', 'mcg/doz', 'mg/5ml']);
const SMALL = new Set(['ve', 'ile', 'için', 'de', 'da', 'veya']);
const KEEP_UPPER = new Set(['SR', 'XR', 'XL', 'MR', 'ER', 'CR', 'LA', 'DT', 'IV', 'I.V.', 'IM', 'I.M.', 'SC', 'S.C.', 'HCL', 'HCT', 'FORTE', 'PLUS', 'DUO', 'ODT', 'HIV', 'COVID-19', 'D3', 'B12', 'B6', 'K2', 'AS', 'USP', 'EP']);
/* TİTCK listesinde Türkçe sözcüklerin çoğu harf işaretsiz büyük harfle yazılır ("KAPLI", "ICEREN", "KAPSUL"); yabancı
   markalar da düz "I" ile ("TECFIDERA"). Türkçe harf içeren sözcük Türkçe kurala göre, öteki sözcükler I→i ile küçültülür
   (marka adları bozulmasın); sık geçen işaretsiz Türkçe sözcükler bu sözlükle düzeltilir. */
const TR_FIX = {
  kapli: 'kaplı', salimli: 'salımlı', salim: 'salım', hazirlamak: 'hazırlamak', hazirlamada: 'hazırlamada', hazir: 'hazır',
  kullanima: 'kullanıma', kullanimlik: 'kullanımlık', kullanim: 'kullanım', kullanilacak: 'kullanılacak', damlasi: 'damlası',
  iceren: 'içeren', icin: 'için', cozelti: 'çözelti', cozeltisi: 'çözeltisi', cozunur: 'çözünür', infuzyon: 'infüzyon',
  infuzyonluk: 'infüzyonluk', sudaki: 'sudaki', cigneme: 'çiğneme', agizda: 'ağızda', agiz: 'ağız', dagilan: 'dağılan',
  uzatilmis: 'uzatılmış', sise: 'şişe', siringa: 'şırınga', kapakli: 'kapaklı', sakiz: 'sakız', kapsul: 'kapsül',
  kapsulu: 'kapsülü', surup: 'şurup', suspansiyonu: 'süspansiyonu', suspansiyon: 'süspansiyon', toz: 'toz', tozu: 'tozu',
  spreyi: 'spreyi', merhemi: 'merhemi', kremi: 'kremi', jeli: 'jeli', fitil: 'fitil', goz: 'göz', burun: 'burun',
  kulak: 'kulak', cilt: 'cilt', dis: 'dış', sivi: 'sıvı', yumusak: 'yumuşak', cocuk: 'çocuk', bebek: 'bebek', sert: 'sert',
  efervesan: 'efervesan', laktatli: 'laktatlı', setli: 'setli', setsiz: 'setsiz', kaplanmis: 'kaplanmış', kati: 'katı'
};
function lowerWord(w) {
  const low = /[ÇĞÖŞÜİçğöşüı]/.test(w) ? w.toLocaleLowerCase('tr-TR') : w.replace(/İ/g, 'i').toLowerCase();
  const m = low.match(/^([a-zçğıöşü]+)(.*)$/);
  if (!m) return low;
  // Sözlük, harf işaretinden bağımsız eşleşir ("ÇÖZELTI" → "çözeltı" → çözelti; "IÇEREN" → "ıçeren" → içeren)
  const key = m[1].replace(/ı/g, 'i').replace(/ç/g, 'c').replace(/ğ/g, 'g').replace(/ö/g, 'o').replace(/ş/g, 's').replace(/ü/g, 'u');
  return TR_FIX[key] ? TR_FIX[key] + m[2] : low;
}
function nice(s) {
  return String(s || '').replace(/\s+/g, ' ').trim().split(' ').map((w, i) => {
    const up = w.toLocaleUpperCase('tr-TR');
    if (KEEP_UPPER.has(up.replace(/İ/g, 'I')) && up !== 'FORTE' && up !== 'PLUS' && up !== 'DUO') return up.replace(/İ/g, 'I');
    const low = lowerWord(w);
    if (UNITS.has(low.replace(/[.,;:)]+$/, '')) || /^\d/.test(low) || /^(mg|ml|mcg|µg|g|iu|mmol|meq|doz)([\/\d.,)%]|$)/.test(low)) return low;
    if (i > 0 && SMALL.has(low)) return low;
    return low.charAt(0).toLocaleUpperCase('tr-TR') + low.slice(1);
  }).join(' ');
}
const cleanAtc = s => { const a = String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); return /^[A-Z]\d{2}([A-Z]([A-Z](\d{2})?)?)?$/.test(a) ? a : ''; };

const seen = new Set(); const out = []; let skipped = 0, suspended = 0;
for (const r of rows.slice(hi + 1)) {
  if (!r) continue;
  const bc = String(r[C.bc] || '').replace(/\D/g, '');
  const ad = String(r[C.ad] || '').trim();
  if (![8, 12, 13, 14].includes(bc.length) || !ad) { skipped++; continue; }
  if (String(r[C.aski] ?? '').trim() !== '0') { suspended++; continue; }
  const key = bc.replace(/^0+/, '');
  if (seen.has(key)) continue;
  seen.add(key);
  out.push([bc, nice(ad), nice(r[C.etken]), cleanAtc(r[C.atc])]);
}
out.sort((a, b) => a[1].localeCompare(b[1], 'tr'));
const listDate = listDateArg || (path.basename(src).match(/(\d{2})\.(\d{2})\.(\d{4})/) || []).slice(1).reverse().join('-') || '';
const json = {
  _meta: {
    kaynak: 'TİTCK — Ruhsatlı Beşeri Tıbbi Ürünler Listesi (https://www.titck.gov.tr/dinamikmodul/85)',
    listeTarihi: listDate, olusturma: new Date().toISOString().slice(0, 10), adet: out.length,
    not: 'Yalnız ruhsatı askıda olmayan ürünler. Sütunlar: barkod, ürün adı, etken madde, ATC kodu. Bilgi amaçlıdır; tedavi kararı hekime aittir.'
  },
  r: out
};
const dest = path.join(root, 'data', 'tr-ilac-barkod.json');
fs.writeFileSync(dest, JSON.stringify(json));
const gz = zlib.gzipSync(fs.readFileSync(dest)).length;
console.log(`Yazıldı: data/tr-ilac-barkod.json — ${out.length} ürün (askıda ${suspended}, geçersiz ${skipped} atlandı); ${Math.round(fs.statSync(dest).size / 1024)} KB, gzip ${Math.round(gz / 1024)} KB`);

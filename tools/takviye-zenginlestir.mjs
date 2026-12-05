/* Eczane ürün sayfası alanlarını (form, paket içeriği, etiketteki miktar, etken maddeler) uygulama kataloğuna çevirir ve
   tutarsızlıkları bulur. tools/takviye-barkod.mjs kullanır. Hiçbir değer UYDURULMAZ: sayfada / adda yoksa alan boş kalır.
   enrich(r, name, nameHelpers) → { form, kutuAdedi, etkenMadde, dozaj, gunlukDoz, issues[] }

   Öncelik kuralları (2026-12-05, kullanıcı: "yanlış varsa düzelt"):
   - Form ve kutu adedi ürün ADINDA açıkça yazıyorsa ad esastır (sayfa başka paketin sayfası olabilir); çelişki rapora yazılır.
   - Ad bir besin söylüyor (ör. "Magnezyum") ama sayfanın etken listesinde yoksa sayfa yanlış üründür: sayfa etkenleri /
     miktarı kullanılmaz, addan çıkarılan etken yazılır, rapora yazılır.
   - Olağandışı yüksek miktarlar değiştirilmez, yalnız rapora "kontrol edin" diye yazılır. */

const SUB = { '₀': '0', '₁': '1', '₂': '2', '₃': '3', '₄': '4', '₅': '5', '₆': '6', '₇': '7', '₈': '8', '₉': '9' };
const fold = s => String(s || '').replace(/[₀-₉]/g, c => SUB[c]).toLocaleLowerCase('tr-TR').replace(/ı/g, 'i').normalize('NFD').replace(/[̀-ͯ]/g, '');

/* Ad → etken (kural listesi). ing: sayfanın etken adlarında aynı besini tanıyan ifade (yanlış sayfa denetimi). */
export const RULES = [
  { re: /\bd3\b.*\bk2\b|\bd3k2\b|\bk2\b.*\bd3\b/, label: 'Kolekalsiferol (D3) + Menakinon-7 (K2)', ing: /vitamin d|d vitamini|d3|kolekalsiferol|cholecalciferol|vitamin k|k vitamini|k2|menakinon|menaquinone/ },
  { re: /\bd3\b|d vitamini|vitamin d\b|kolekalsiferol/, label: 'Kolekalsiferol (Vitamin D3)', ing: /vitamin d|d vitamini|d3|kolekalsiferol|cholecalciferol/ },
  { re: /omega[ -]?3|balik yagi|fish oil|\bepa\b|\bdha\b|krill/, label: 'Omega-3 (EPA + DHA)', ing: /omega|epa|dha|balik|fish|krill|eikozapentaenoik|dokozaheksaenoik/ },
  { re: /\bb12\b|kobalamin|cobalamin/, label: 'Vitamin B12', ing: /b12|b 12|kobalamin|cobalamin/ },
  { re: /folik|folat|folate/, label: 'Folat (B9)', ing: /fol/ },
  { re: /\bb[ -]?(vitamin[ -]?)?(kompleks|complex)|\bb-?complex/, label: 'B vitaminleri kompleksi', ing: /vitamin b|b1|b2|b6|b12|tiamin|riboflavin|niasin|pantotenik|biotin|fol/ },
  { re: /magnezyum|magnesium|\bmag\b|extramag/, label: 'Magnezyum', ing: /magnez|magnesium/ },
  { re: /cinko|\bzinc\b/, label: 'Çinko', ing: /cinko|zinc/ },
  { re: /demir|\biron\b|ferro|microfer/, label: 'Demir', ing: /demir|iron|ferr|fe\b/ },
  { re: /kalsiyum|calcium/, label: 'Kalsiyum', ing: /kalsiyum|calcium/ },
  { re: /c vitamini|vitamin c\b|ester-?c|askorbik/, label: 'Vitamin C (askorbik asit)', ing: /vitamin c|c vitamini|askorbik|ascorb|ester-?c/ },
  { re: /biotin/, label: 'Biotin (B7)', ing: /biotin/ },
  { re: /kol+ajen|col+a?gen/, label: 'Hidrolize kolajen', ing: /kol+ajen|col+a?gen/ }, // "Kollajen", "Collgen" yazımları
  { re: /probiyotik|probiotic|bigflor|enterogermina|lactobacillus|bifido/, label: 'Probiyotik bakteri kültürleri', ing: /lacto|bifido|bacillus|probiyotik|probiotic|streptococcus|saccharomyces|kob|cfu|spor/ },
  { re: /coq10|co-?q10|koenzim|ubikinol|ubiquinol/, label: 'Koenzim Q10', ing: /q10|koenzim|coenzyme|ubikinol|ubiquinol|ubikinon/ },
  { re: /glukozamin|glucosamine/, label: 'Glukozamin', ing: /glukozamin|glucosamine/ },
  { re: /zerdecal|kurkumin|curcumin|turmeric/, label: 'Kurkumin (zerdeçal)', ing: /zerdecal|kurkumin|curcum|turmeric/ },
  { re: /melatonin/, label: 'Melatonin', ing: /melatonin/ },
  { re: /selenyum|selenium/, label: 'Selenyum', ing: /selen/ },
  { re: /propolis/, label: 'Propolis', ing: /propolis/ },
  { re: /corek ?otu|black seed|nigella/, label: 'Çörek otu yağı', ing: /corek|nigella|black seed/ },
  { re: /sambucus|murver|elderberry|sambucol/, label: 'Kara mürver (Sambucus nigra)', ing: /sambuc|murver|mucver|elder/ },
  { re: /ekinezya|echinacea/, label: 'Ekinezya', ing: /ekinez|echinac/ },
  { re: /l-?karnitin|carnitine/, label: 'L-karnitin', ing: /karnitin|carnitin/ },
  { re: /kreatin|creatine/, label: 'Kreatin monohidrat', ing: /kreatin|creatin/ },
  { re: /lutein/, label: 'Lutein', ing: /lutein/ },
  { re: /spirulina/, label: 'Spirulina', ing: /spirulina/ },
  { re: /cranberry|turna yemisi/, label: 'Turna yemişi (cranberry)', ing: /cranberry|turna|vaccinium|proantosiyanidin|proanthocyanidin|\bpac\b/ },
  { re: /5-?htp/, label: '5-Hidroksitriptofan (5-HTP)', ing: /htp|hidroksitriptofan|hydroxytryptophan|griffonia/ },
  { re: /ashwagandha/, label: 'Ashwagandha', ing: /ashwagandha|withania/ },
  { re: /rhodiola|rodiola/, label: 'Rhodiola rosea', ing: /rhodiola|rodiola/ },
  { re: /sitikolin|citicoline/, label: 'Sitikolin', ing: /sitikolin|citicolin/ },
  { re: /alfa lipoik|alpha lipoic/, label: 'Alfa lipoik asit', ing: /lipoik|lipoic/ },
  { re: /krom|chromium/, label: 'Krom', ing: /krom|chrom/ },
  { re: /silimarin|deve dikeni|milk thistle|milk thisle/, label: 'Silimarin (deve dikeni)', ing: /silimarin|silymarin|silibin|silybin|deve dikeni|thistle|silybum/ },
  { re: /taurin|taurine/, label: 'Taurin', ing: /taurin/ },
  { re: /l-?lizin|l-?lysine/, label: 'L-lizin', ing: /lizin|lysine/ },
  { re: /resveratrol/, label: 'Resveratrol', ing: /resveratrol/ },
  { re: /glutatyon|glutathione/, label: 'Glutatyon', ing: /glutat/ },
  { re: /keratin/, label: 'Keratin', ing: /keratin/ },
  { re: /hyaluronik|hyaluronic/, label: 'Hyaluronik asit', ing: /hyalur/ },
  { re: /ginkgo/, label: 'Ginkgo biloba', ing: /ginkgo/ },
  { re: /ginseng/, label: 'Ginseng', ing: /ginseng|panax/ },
  { re: /bromelain/, label: 'Bromelain', ing: /bromelain/ },
  { re: /reishi/, label: 'Reishi mantarı', ing: /reishi|ganoderma/ },
  { re: /zeytin yapragi|olive leaf/, label: 'Zeytin yaprağı ekstresi', ing: /zeytin|olive|oleuropein/ },
  { re: /iyot|iodine/, label: 'İyot', ing: /iyot|iod/ },
  { re: /lesitin|lecithin/, label: 'Lesitin', ing: /lesitin|lecithin/ },
  { re: /multivitamin|multi vitamin|supradyn|pharmaton|centrum/, label: 'Multivitamin ve mineral', ing: /vitamin/ },
  { re: /\bb1\b|tiamin|thiamin/, label: 'Tiamin (B1)', ing: /b1\b|tiamin|thiamin/ },
  { re: /\bb6\b|piridoksin|pyridoxine/, label: 'Vitamin B6', ing: /b6|piridoksin|pyridox/ },
  { re: /a vitamini|vitamin a\b/, label: 'Vitamin A', ing: /vitamin a|a vitamini|retinol|beta karoten|beta-karoten/ },
  { re: /e vitamini|vitamin e\b/, label: 'Vitamin E', ing: /vitamin e|e vitamini|tokoferol|tocopher/ },
  { re: /k2 vitamini|vitamin k2|\bk2\b/, label: 'Menakinon-7 (K2)', ing: /vitamin k|k vitamini|k2|menakinon|menaquinone/ },
];
export function etkenFromName(name) {
  const t = fold(name);
  const r = RULES.find(x => x.re.test(t));
  return r ? r.label : '';
}

/* Sayfa formu → uygulama formu (Takviye Ekle'deki form adları; birim takviye-sayfa.js unitForForm ile çıkar) */
function mapForm(raw, name) {
  const s = String(raw || '').trim(); if (!s) return '';
  const n = fold(name);
  if (/yumuşak kapsül|softjel/i.test(s)) return 'Yumuşak Kapsül';
  if (/^şurup\s*\/\s*sıvı$/i.test(s)) return /surup/.test(n) ? 'Şurup' : 'Sıvı';
  if (/gummies|çiğnenebilir jel/i.test(s)) return 'Çiğnenebilir';
  if (/^(bitkisel|sert) kapsül$/i.test(s)) return 'Kapsül';
  if (/^flakon$/i.test(s)) return 'Sıvı (Flakon)';
  if (/^tüp/i.test(s)) return 'Sıvı (Tüp)';
  if (/^shot$/i.test(s)) return 'Sıvı Shot';
  if (/^stick$/i.test(s)) return 'Saşe';
  return s;
}
/* Form ailesi: aynı aileden iki ad çelişki sayılmaz (Kapsül ~ Yumuşak Kapsül; Tablet ~ Efervesan / Çiğnenebilir Tablet) */
function family(f) {
  const s = fold(f);
  if (!s) return '';
  if (/kapsul|softjel|softgel/.test(s)) return 'kapsul';
  if (/cignenebilir$|gummies|jel form/.test(s)) return 'gummy';
  if (/tablet|pastil/.test(s)) return 'tablet';
  if (/damla/.test(s)) return 'damla';
  if (/sprey/.test(s)) return 'sprey';
  if (/sase|stick/.test(s)) return 'sase';
  if (/toz/.test(s)) return 'toz';
  if (/surup|sivi|shot|flakon|tup/.test(s)) return 'sivi';
  return s;
}
/* Uygulama birimi (js/takviye-sayfa.js unitForForm ile aynı mantık) */
function unitOf(form) {
  const f = fold(form);
  if (!f) return '';
  if (/sprey|puf/.test(f)) return 'puf';
  if (/damla/.test(f)) return 'damla';
  if (/sase/.test(f)) return 'saşe';
  if (/\bml\b|surup|sivi|shot/.test(f)) return 'mL';
  if (/olcek|toz/.test(f)) return 'ölçek';
  return 'adet';
}
function stockFrom(text, unit) {
  const s = String(text || '');
  if (!s) return 0;
  const num = x => Math.round(Number(String(x).replace(',', '.')));
  if (unit === 'damla') { const m = /\((\d+)\s*damla\)/i.exec(s) || /(\d+)\s*damla/i.exec(s); return m ? num(m[1]) : 0; }
  if (unit === 'puf') { const m = /\((\d+)\s*(puf|sıkım|doz|püskürtme)\)/i.exec(s); return m ? num(m[1]) : 0; }
  if (unit === 'mL') { const m = /(\d+(?:[.,]\d+)?)\s*ml/i.exec(s); return m ? num(m[1]) : 0; }
  if (unit === 'ölçek') { const m = /\((\d+)\s*(doz|ölçek|porsiyon|servis)\)/i.exec(s); return m ? num(m[1]) : 0; }
  const plus = /(\d{1,3})\s*\+\s*(\d{1,3})/.exec(s); if (plus) return num(plus[1]) + num(plus[2]);
  const m = /(\d{1,4})\s*(kapsül|tablet|adet|saşe|şase|gummies|pastil|jel|stick|efervesan|yumuşak|bitkisel|çiğnenebilir|softjel|softgel)/i.exec(s);
  return m ? num(m[1]) : 0;
}

/* Etken madde temizliği */
const NOT_ACTIVE = /^(enerji|kalori|karbonhidrat(lar)?|şeker(ler)?|seker(ler)?|yağ|yag|doymuş yağ|doymus yag|protein|tuz|lif|sodyum|sodium|energy|carbohydrate|sugars?|fat|salt|tablette|kapsülde|kapsül|tablet|her tablette|her kapsülde)$/i;
function cleanIngName(n) {
  let s = String(n || '').replace(/\s*\/\s*.*$/, '')   // "Zerdeçal Kök Ekstresi / Turmeric…" → Türkçe kısım
    .replace(/\.{2,}.*$/, '').replace(/[(\[]\s*$/, '').replace(/\s{2,}/g, ' ').trim();
  s = s.replace(/^[-–•*:]+\s*/, '').replace(/[,;:]+$/, '').trim();
  // Kaynak yazım hataları ve biçim: "Kara mücver" → "Kara mürver"; "(Top. Omega 3)" → "Top. Omega 3";
  // adın başına karışmış miktar: "393 mg Magnezyum taurattan…" → "Magnezyum taurattan…"
  s = s.replace(/mücver/gi, m => (m[0] === 'M' ? 'Mürver' : 'mürver'));
  if (/^\(.*\)$/.test(s)) s = s.slice(1, -1).trim();
  s = s.replace(/^\d+(?:[.,]\d+)?\s*(mg|mcg|µg|μg|g|iu)\s+/i, '');
  // Başlıktan kalan parçalar: "…deki Miktar EPA" → "EPA", "ki Etken Madde Miktarı Koenzim Q10" → "Koenzim Q10"
  s = s.replace(/^(\S*?(ki|deki|daki)\s+)?(etken madde\s+)?miktar(ı)?\s+/i, '').replace(/^(ki|deki|daki)\s+/i, '').trim();
  if (/^(porsiyon|her\s|damla$|kapsül$|tablet$|saşe$)/i.test(s) || /porsiyon büyüklüğü/i.test(s)) return '';
  // Başlık / birim / besin değeri satırları ve bozuk (yarım kalmış) adlar etken madde değildir
  // Türkçe küçük harfe çevrilerek denetlenir: JS /i bayrağı "İ" ile "i"yi eşlemez ("İçerik" kaçıyordu)
  if (/^\(?\s*(mg|mcg|µg|μg|g|iu|ml)\s*\)?$/i.test(s) || HEADER.test(s.toLocaleLowerCase('tr-TR'))) return '';
  if ((s.match(/\(/g) || []).length !== (s.match(/\)/g) || []).length || s.length > 70) return '';
  return s.length >= 2 ? s : '';
}
const HEADER = /^(ürün detayları|ürün profili|içerik( adı)?|içindekiler|enerji ve besin öğeleri|usp u|etk[i]?e?n madde(ler)?|aktif bileşenler|bileşenler|besin öğesi|ocean|toplam yağ|trans yağ|(tekli|çoklu) doymamış yağ(lar)?|doymuş yağ(lar)?|yağ asitleri|omega[ -]?[369] yağ asitleri toplamı)$/i;
function normAmount(a) {
  let s = String(a || '').replace(/\buq\b/gi, 'µg').replace(/\b(mg)\s+mg\b/gi, '$1');
  const m = /(\d+(?:[.,]\d+)?)\s*(milyar\s*kob|milyon\s*kob|kob|cfu|mcg|µg|μg|ug|mg|g|gr|iu|ng|ml)\b(\s*(ne|α-te|a-te|re))?/i.exec(s);
  if (!m) return '';
  let u = m[2].toLowerCase().replace(/µg|μg|ug/, 'mcg').replace(/^gr$/, 'g').replace(/^iu$/, 'IU').replace(/^ml$/, 'mL').replace(/\s+/g, ' ');
  if (/kob|cfu/.test(u)) u = u.replace('kob', 'KOB').replace('cfu', 'KOB');
  const suf = m[4] ? ' ' + m[4].replace(/^a-te$/i, 'α-TE').toUpperCase().replace('Α-TE', 'α-TE') : '';
  return `${m[1]} ${u}${suf}`;
}
/* Birimi ortak tabana çevirir (mcg) — olağandışı miktar denetimi için */
function toMcg(amount) {
  const m = /^(\d+(?:[.,]\d+)?)\s*(mcg|mg|g|ng|IU)/.exec(amount || ''); if (!m) return null;
  const v = Number(m[1].replace(',', '.'));
  return { v: m[2] === 'g' ? v * 1e6 : m[2] === 'mg' ? v * 1e3 : m[2] === 'ng' ? v / 1e3 : v, iu: m[2] === 'IU' };
}
/* 1 kullanım ölçüsünde bu değerin üstü "kontrol edin" (yaygın üst düzeyin belirgin üstü). Yalnız besinin KENDİSİNE uygulanır:
   ad parantez dışında en fazla 3 kelime ve besinle başlar ("Demir dikeni", "Çinko L-Karnosin", "Orta Zincirli…" sayılmaz).
   micro: normalde mikrogramla verilen besin — "mg" yazılmış ve mg olarak imkânsız, mcg olarak makulse birim düzeltilir. */
const LIMITS = [
  { re: /^(vitamin d3?|d3? vitamini|kolekalsiferol)\b/, mcg: 250, iu: 10000, micro: true, label: 'D vitamini' },
  { re: /^(vitamin b12|b12 vitamini|b12|metilkobalamin|siyanokobalamin|kobalamin)\b/, mcg: 5000, micro: true, label: 'B12' },
  { re: /^(biotin|d-biotin)\b/, mcg: 10000, micro: true, label: 'Biotin' },
  { re: /^(folat|folik asit|folic acid|metilfolat|methylfolate|vitamin b9|5-mthf)\b/, mcg: 1000, micro: true, label: 'Folat' },
  { re: /^(vitamin k2?|k2? vitamini|menakinon)\b/, mcg: 1000, micro: true, label: 'K vitamini' },
  { re: /^(selenyum|selenium|l-selenometiyonin|selenometiyonin)\b/, mcg: 300, micro: true, label: 'Selenyum' },
  { re: /^(iyot|iodine|potasyum iyodur)\b/, mcg: 600, micro: true, label: 'İyot' },
  { re: /^(krom|chromium|krom pikolinat)\b/, mcg: 1000, micro: true, label: 'Krom' },
  { re: /^(vitamin a|a vitamini|retinol)\b/, mcg: 3000, micro: true, label: 'A vitamini' },
  { re: /^(cinko|zinc)\b/, mcg: 50000, label: 'Çinko' },
  { re: /^(demir|iron)\b(?! dikeni)/, mcg: 100000, label: 'Demir' },
  { re: /^(magnezyum|magnesium)\b/, mcg: 700000, label: 'Magnezyum' },
  { re: /^(vitamin c|c vitamini|askorbik asit)\b/, mcg: 2000000, label: 'C vitamini' },
  { re: /^(vitamin b6|b6 vitamini|b6|piridoksin)\b/, mcg: 100000, label: 'B6' },
];
function limitFor(ingName) {
  const base = fold(ingName).replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
  if (base.split(' ').length > 3 || /karnosin|dikeni|zincirli/.test(base)) return null;
  return LIMITS.find(l => l.re.test(base)) || null;
}

export function enrich(r, name, h) {
  const issues = [];
  const out = {};
  // ---- Form
  const nameForm = h.formOf(name), pageForm = mapForm(r.form, name);
  let form = pageForm || nameForm;
  const liquid = f => ['sivi', 'damla', 'sprey'].includes(family(f));
  const weakName = /^(Sıvı|Toz)$/.test(nameForm) && !/\b(toz|powder|şurup|sıvı)\b/i.test(name); // yalnız "20 ml" / "175 g"den çıkarılan
  // Gram cinsinden ambalaj toz demektir — yağ ürünleri (omega, balık yağı…) hariç: "Omega-3+CoQ-10 60g" yumuşak kapsüldür
  const grams = /omega|bal[ıi]k ya[gğ]|ya[gğ]ı\b|\boil\b/i.test(name) ? null : /(?:^|\s|\d)(\d{2,4})\s*(g|gr)\b/i.exec(name);
  if (nameForm && pageForm && family(nameForm) !== family(pageForm) && !(liquid(nameForm) && liquid(pageForm))) {
    if (weakName && !(nameForm === 'Toz' && grams && Number(grams[1]) >= 30 && /kapsul|tablet/.test(family(pageForm)))) form = pageForm; // sayfa daha belirgin
    else { issues.push(`form: sayfa "${r.form}" ↔ ad "${nameForm}" → ad esas`); form = nameForm; }
  } else if (nameForm && pageForm && liquid(nameForm) && liquid(pageForm) && weakName) form = pageForm;
  if (form) out.form = form;
  // ---- Stok (uygulama birimiyle)
  const unit = unitOf(form);
  let pageStock = stockFrom(r.servings_per_package, unit) || stockFrom(r.package_content, unit);
  if (pageStock > 0 && pageStock < 5 && (unit === 'adet' || unit === 'saşe')) pageStock = 0; // "2 x 30" gibi yanlış okuma
  // Adda "33/22" gibi bir oran varsa ve sayfa stoğu bu sayılardan biriyse, sayfa oranı adet sanmış olabilir
  const ratio = /(\d+)\s*\/\s*(\d+)/.exec(name);
  if (pageStock && ratio && (pageStock === Number(ratio[1]) || pageStock === Number(ratio[2])) && !h.countOf(name)) {
    issues.push(`adet: sayfa ${pageStock} adındaki "${ratio[0]}" oranıyla aynı → adet sanılmış olabilir, yazılmadı (kutudan girilir)`);
    pageStock = 0;
  }
  const nameStock = unit === 'adet' || unit === 'saşe' ? h.countOf(name) : 0;
  let stock = nameStock || pageStock;
  if (nameStock && pageStock && nameStock !== pageStock) issues.push(`adet: sayfa ${pageStock} ↔ ad ${nameStock} → ad esas`);
  if (stock > 0 && stock <= 5000) out.kutuAdedi = stock;
  // ---- Etken maddeler (sayfa)
  const ings = [];
  for (const a of Array.isArray(r.active_ingredients) ? r.active_ingredients : []) {
    const n = cleanIngName(a && a.name);
    if (!n || NOT_ACTIVE.test(n.toLocaleLowerCase('tr-TR')) || /kcal|kj\b/i.test(String(a.amount || ''))) continue;
    if (ings.some(x => fold(x.name) === fold(n))) continue;
    ings.push({ name: n, amount: normAmount(a.amount) });
  }
  // Yanlış sayfa denetimi: adın söylediği besin sayfanın etken listesinde yoksa sayfa verisi kullanılmaz
  const rule = RULES.find(x => x.re.test(fold(name)));
  const pageMatches = !rule || !ings.length || rule.label === 'Multivitamin ve mineral' || ings.some(x => rule.ing.test(fold(x.name)));
  if (!pageMatches) issues.push(`etken: ad "${rule.label}" diyor, sayfa listesi "${ings.slice(0, 3).map(x => x.name).join(', ')}" → sayfa başka ürüne ait olabilir, addan yazıldı`);
  const useIngs = pageMatches ? ings : [];
  if (useIngs.length) {
    const names = useIngs.map(x => x.name);
    out.etkenMadde = (names.slice(0, 4).join(', ') + (names.length > 4 ? ` +${names.length - 4}` : '')).slice(0, 160);
  } else {
    const fromName = etkenFromName(name);
    if (fromName) out.etkenMadde = fromName;
  }
  // ---- Etiketteki miktar + kaç birimde (günlük doz önerisi değil: etiketin miktar verdiği ölçü)
  const withAmt = useIngs.filter(x => x.amount);
  // Olağandışı miktar: mikrogram besininde "mg" yazım hatası düzeltilir; diğerleri yalnız rapor (önce: miktar metni buna göre yazılır)
  for (const x of withAmt) {
    const lim = limitFor(x.name), q = toMcg(x.amount);
    if (!lim || !q) continue;
    const over = (q.iu && lim.iu && q.v > lim.iu) || (!q.iu && q.v > lim.mcg);
    if (!over) continue;
    const mg = /^(\d+(?:[.,]\d+)?)\s*mg\b/.exec(x.amount);
    if (lim.micro && mg && Number(mg[1].replace(',', '.')) <= lim.mcg) {
      issues.push(`birim düzeltildi: ${x.name} ${x.amount} → ${mg[1]} mcg (mg olarak ${lim.label} için imkânsız yüksek; büyük olasılıkla mcg)`);
      x.amount = `${mg[1]} mcg`;
    } else issues.push(`miktar: ${x.name} ${x.amount} (1 ölçüde) olağandışı yüksek — kutuyla kontrol edin`);
  }
  if (withAmt.length) {
    let dose = withAmt.length === 1 ? withAmt[0].amount
      : withAmt.slice(0, 2).map(x => `${x.name} ${x.amount}`).join(' + ') + (withAmt.length > 2 ? ` +${withAmt.length - 2}` : '');
    const basis = String(r.serving_basis || (/^([^:]{2,30}):/.exec(r.label_amount || '') || [])[1] || '');
    const bm = /(\d+)\s*(kapsül|tablet|saşe|şase|adet|ölçek|damla|puf|gummies|yumuşak|efervesan|pastil)/i.exec(basis);
    const ml = /(\d+(?:[.,]\d+)?)\s*ml/i.exec(basis);
    const LOC = { 'kapsül': 'kapsülde', 'tablet': 'tablette', 'saşe': 'saşede', 'şase': 'saşede', 'adet': 'adette', 'ölçek': 'ölçekte', 'damla': 'damlada', 'puf': 'pufta', 'gummies': 'adette', 'yumuşak': 'kapsülde', 'efervesan': 'tablette', 'pastil': 'pastilde' };
    if (bm && Number(bm[1]) >= 2) { out.gunlukDoz = Number(bm[1]); dose = `${bm[1]} ${LOC[bm[2].toLocaleLowerCase('tr-TR')] || 'adette'}: ${dose}`; }
    else if (ml) dose = `${ml[1]} mL'de: ${dose}`;
    out.dozaj = dose.slice(0, 90);
    // Adda yazan doz ile sayfa çelişiyorsa (tek etken) rapor
    const nd = h.doseOf(name);
    if (nd && withAmt.length === 1 && Number(nd) !== 0) {
      const a = toMcg(withAmt[0].amount), b = toMcg(nd.replace(' IU', ' IU'));
      const per = out.gunlukDoz || 1, close = (x, y) => Math.abs(x - y) / Math.max(x, y) <= 0.05;
      if (a && b && a.iu === b.iu && !close(a.v, b.v) && !close(a.v, b.v * per)) { issues.push(`miktar: ad "${nd}" ↔ sayfa "${withAmt[0].amount}" → ad esas (sayfa başka paket olabilir)`); out.dozaj = nd; delete out.gunlukDoz; }
    }
  } else {
    const nd = h.doseOf(name); if (nd) out.dozaj = nd;
  }
  return { ...out, issues };
}

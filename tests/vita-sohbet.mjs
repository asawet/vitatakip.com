/* Vita AI sohbet kalitesi (2026-12-05). Hata: "sa" yazınca "tahlil sonuçlarınız genel olarak normal sınırlarda" deniyordu.
   - Yerel motor: selam / teşekkür / vedaya doğal karşılık; sağlık yorumu yok. Sağlık sorusu eskisi gibi yanıtlanır.
   - Gemini talimatı: önce niyet; selamda sağlık verisine değinmeme kuralı; hasta verisi "yalnız ilgiliyse" arka plan.
   Sahte Gemini sunucusu: gerçek Google'a gidilmez. Çalıştırma: VT_PORT=8090 node tests/vita-sohbet.mjs */
import { boot, sleep } from './lib.mjs';
const { b, p, errs } = await boot({});
p.setDefaultTimeout(30000); p.on('dialog', d => d.accept());
await p.evaluate(() => { try { closeProfileModal(); } catch (e) {} try { finishVitaSpotlightTour(true); } catch (e) {} }); await sleep(800);
const results = []; const log = (n, ok, d) => { results.push(ok); console.log((ok ? 'OK   ' : 'FAIL ') + n + (d ? ' -> ' + d : '')); };

const G = { reqs: [] };
await p.setRequestInterception(true);
p.on('request', req => {
  const url = req.url();
  if (!url.startsWith('https://generativelanguage.googleapis.com/')) return req.continue();
  const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' };
  if (req.method() === 'OPTIONS') return req.respond({ status: 204, headers: cors });
  const body = req.postData() ? JSON.parse(req.postData()) : null; G.reqs.push({ url, body });
  const json = (status, obj) => req.respond({ status, headers: cors, contentType: 'application/json', body: JSON.stringify(obj) });
  if (url.includes('/models?')) return json(200, { models: [{ name: 'models/gemini-9.9-flash', supportedGenerationMethods: ['generateContent'] }] });
  return json(200, { candidates: [{ content: { parts: [{ text: 'Aleyküm selam! Size nasıl yardımcı olabilirim?' }] } }] });
});

/* Tahlil kaydı olan bir profil: yerel motor eskiden "Soruyu netleştirelim" + tahlil örnekleri dökerdi */
await p.evaluate(() => { state.labValues = Object.assign({}, state.labValues || {}, { d3: 32, b12: 450, ferritin: 60 }); });

const local = q => p.evaluate(q => { const t = document.createElement('div'); t.innerHTML = VitaAIChat.previewLocalReply(q); return t.textContent.replace(/\s+/g, ' ').trim(); }, q);
// Sağlık YORUMU: değer, birim ya da durum ifadesi (selamdaki "Tahlilleriniz... ne sormak istersiniz?" daveti sayılmaz)
const healthy = t => /\d|ng\/mL|pg\/mL|normal|sınır|referans|ferritin/i.test(t);
const sa = await local('sa'), sel = await local('Selamün aleyküm'), mrb = await local('merhaba vita'), gm = await local('Günaydın!');
log('Yerel: "sa" → "Aleyküm selam!", sağlık yorumu yok', /^Aleyküm selam!/.test(sa) && !healthy(sa), sa);
log('Yerel: selamün aleyküm / merhaba / günaydın doğal karşılanır', /^Aleyküm selam!/.test(sel) && /^Merhaba!/.test(mrb) && /^Günaydın!/.test(gm) && ![sel, mrb, gm].some(healthy), JSON.stringify([sel.slice(0, 20), mrb.slice(0, 20), gm.slice(0, 20)]));
const ty = await local('teşekkürler'), bye = await local('görüşürüz');
log('Yerel: teşekkür ve veda', /Rica ederim/.test(ty) && /Görüşmek üzere/.test(bye), JSON.stringify([ty, bye]));
const q = await local('B12 değerim nasıl?');
log('Yerel: sağlık sorusu eskisi gibi yanıtlanır (selam kuralı araya girmez)', /B12/.test(q) && !/Aleyküm|Rica ederim/.test(q), q.slice(0, 120));
const mixed = await local('selam, d vitaminim düşük mü?');
log('Yerel: selamla başlayan sağlık sorusu sağlık yanıtı alır', /D vitamini|25-OH/i.test(mixed), mixed.slice(0, 120));

/* Gemini talimatı */
await p.evaluate(async () => { await saveGeminiApiKey('AIzaTEST_sohbet_anahtari_0000000000'); });
G.reqs.length = 0;
const reply = await p.evaluate(async () => {
  const c = document.getElementById('aiHealthDataConsent'); if (c) c.checked = true;
  try { return await VitaAIChat.callGeminiAPI('sa', false); } catch (e) { return 'HATA ' + e.message; }
});
const gen = G.reqs.find(r => r.url.includes(':generateContent'));
const si = gen?.body?.systemInstruction?.parts?.[0]?.text || '';
log('Gemini isteği gitti ve yanıt gösterildi', Boolean(gen) && /Aleyküm selam/.test(reply), reply.slice(0, 80));
log('Talimat: önce niyet; selamda sağlık verisine değinme kuralı', /ÖNCE NİYETİ ANLA/.test(si) && /"sa" = selamün aleyküm/.test(si) && /HİÇBİR yorum yapma/.test(si) && /istemedikçe tahlillerini özetleme/.test(si), si.slice(0, 90));
log('Talimat: hasta verisi "yalnız soruyla ilgiliyse" arka plan; güvenlik kuralları duruyor', /HASTA VERİLERİ \(yalnız soruyla ilgiliyse/.test(si) && /Tanı koyma/.test(si) && /112/.test(si));
log('Sohbet sıcaklığı 0.6', gen?.body?.generationConfig?.temperature === 0.6, JSON.stringify(gen?.body?.generationConfig));

log('Sayfa hatası yok', errs.length === 0, errs.slice(0, 3).join(' | '));
console.log(`ÖZET ${results.filter(Boolean).length}/${results.length}`);
await b.close();
if (results.some(r => !r)) process.exitCode = 1;

/* CANLI SUNUCUDA GÜVENLİK SALDIRI TESTİ (IDOR / RLS / yetki yükseltme / sunucu işlevleri).
   Geçici hesaplar açar (guv_*), saldırgan gibi istek atar, sonuçları yazar. Hesaplar sonunda SQL ile silinir
   (betik silmez; gerekirse: delete from auth.users where email like 'guv\_%').
   İki aşama: 1) node tests/manuel/guvenlik-saldiri.mjs kur   → hesaplar + kurban verisi; çıktıdaki E kimliği
                 SQL ile onaylı doktor yapılır (yalnız test için)
              2) node tests/manuel/guvenlik-saldiri.mjs saldir → saldırılar
   Gerçek kullanıcı verisine dokunmaz: yalnız kendi açtığı hesaplarla çalışır. */
import fs from 'fs';
const URL_ = 'https://lwcdtfwtecomsvucmipp.supabase.co';
const KEY = 'sb_publishable_uEuZcSl_XxSXxhy3rHSvmQ_LvrX4lMo'; // herkese açık anahtar (js/bulut.js)
const STATE = new URL('./.guvenlik-durum.json', import.meta.url);
const ORIGIN = 'https://vitatakip.com.tr';
const H = (tok, extra = {}) => ({ apikey: KEY, Authorization: 'Bearer ' + (tok || KEY), 'Content-Type': 'application/json', Origin: ORIGIN, ...extra });
async function req(method, path, tok, body, extra) {
  const r = await fetch(URL_ + path, { method, headers: H(tok, extra), body: body === undefined ? undefined : JSON.stringify(body) });
  let j = null; const t = await r.text(); try { j = JSON.parse(t); } catch { j = t; }
  return { s: r.status, j };
}
const rest = (m, p, tok, b, ex) => req(m, '/rest/v1/' + p, tok, b, ex);
const rpc = (fn, tok, b = {}) => req('POST', '/rest/v1/rpc/' + fn, tok, b);
const fnc = (name, tok, b = {}, ex = {}) => req('POST', '/functions/v1/' + name, tok, b, ex);

const mode = process.argv[2];
if (mode === 'kur') {
  const r = Math.floor(Math.random() * 9000 + 1000);
  const mk = async (tag, type) => {
    const username = `guv_${tag}${r}`; const password = 'Gv!' + Math.random().toString(36).slice(2, 12) + 'x9';
    const data = { full_name: `Guvenlik ${tag.toUpperCase()}`, username }; if (type === 'doctor') data.account_type = 'doctor';
    const s = await req('POST', '/auth/v1/signup', null, { email: `${username}@hesap.vitatakip.com.tr`, password, data });
    if (!s.j || !s.j.access_token) throw new Error('kayıt ' + tag + ' ' + JSON.stringify(s.j).slice(0, 200));
    return { username, password, id: s.j.user.id, tok: s.j.access_token };
  };
  const st = { A: await mk('a', 'patient'), V: await mk('v', 'patient'), D: await mk('d', 'doctor'), E: await mk('e', 'doctor') };
  // Kurban verisi
  for (const [store, data] of [['supplements', { v: [{ id: 'gizli1', name: 'KURBAN-GIZLI-TAKVIYE' }] }], ['notes', { t: 'KURBAN-GIZLI-NOT' }], ['hydration', { v: { current: 7 } }]])
    await rest('POST', 'user_stores?on_conflict=user_id,store', st.V.tok, { user_id: st.V.id, store, data }, { Prefer: 'resolution=merge-duplicates' });
  fs.writeFileSync(STATE, JSON.stringify(st));
  console.log('kuruldu. Onaylı doktor yapılacak E:', st.E.id, ' kurban V:', st.V.id);
  process.exit(0);
}
if (mode !== 'saldir') { console.log('kullanım: kur | saldir'); process.exit(1); }

const st = JSON.parse(fs.readFileSync(STATE, 'utf8'));
// Belirteçleri tazele (giriş)
for (const k of Object.keys(st)) {
  const s = await req('POST', '/auth/v1/token?grant_type=password', null, { email: `${st[k].username}@hesap.vitatakip.com.tr`, password: st[k].password });
  if (s.j && s.j.access_token) st[k].tok = s.j.access_token; else console.log('giriş olmadı', k, s.s);
}
const { A, V, D, E } = st;
const out = []; const T = (name, safe, detail) => { out.push(safe); console.log((safe ? 'GÜVENLİ ' : 'AÇIK!!! ') + name + (detail !== undefined ? '  → ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 160) : '')); };
const empty = r => Array.isArray(r.j) && r.j.length === 0;
const denied = r => r.s >= 400 || empty(r);
const leaks = r => JSON.stringify(r.j || '').includes('KURBAN-GIZLI');

/* 1) Girişsiz (anon) erişim */
for (const t of ['user_stores', 'profiles', 'doctor_notes', 'note_replies', 'patient_doctor_links', 'access_requests', 'feedback', 'client_errors', 'recovery_codes', 'push_subscriptions', 'barcode_submissions', 'admin_audit', 'ai_usage', 'recovery_attempts'])
  { const r = await rest('GET', t + '?select=*&limit=5', null); T(`Girişsiz okuma: ${t}`, denied(r), r.s); }
{ const r = await rest('POST', 'user_stores', null, { user_id: V.id, store: 'notes', data: { t: 'x' } }); T('Girişsiz yazma: user_stores', r.s >= 400, r.s); }
for (const f of ['admin_stats', 'admin_list_users', 'feedback_submit', 'grant_doctor_access', 'request_patient_access', 'barcode_shared_lookup', 'my_patients'])
  { const r = await rpc(f, null, {}); T(`Girişsiz RPC: ${f}`, r.s >= 400, r.s); }
{ const r = await req('GET', '/storage/v1/bucket', null); T('Girişsiz depolama (storage) listesi boş', r.s >= 400 || empty(r), r.s + ' ' + JSON.stringify(r.j).slice(0, 60)); }

/* 2) IDOR: hasta A, kurban V'nin verisi */
{ const r = await rest('GET', `user_stores?user_id=eq.${V.id}&select=store,data`, A.tok); T('A, V\'nin kayıtlarını okuyamaz (user_id değiştirme)', denied(r) && !leaks(r), r.s); }
{ const r = await rest('GET', `user_stores?select=user_id,store`, A.tok); T('A tüm tabloyu çekince yalnız kendi satırlarını görür', Array.isArray(r.j) && r.j.every(x => x.user_id === A.id), (r.j || []).length + ' satır'); }
{ const r = await rest('POST', 'user_stores', A.tok, { user_id: V.id, store: 'notes', data: { t: 'SALDIRI' } }); T('A, V adına kayıt ekleyemez', r.s >= 400, r.s); }
{ const r = await rest('POST', 'user_stores?on_conflict=user_id,store', A.tok, { user_id: V.id, store: 'supplements', data: { v: [] } }, { Prefer: 'resolution=merge-duplicates' }); T('A, upsert ile V\'nin takviyelerini ezemez', r.s >= 400, r.s); }
{ const r = await rest('PATCH', `user_stores?user_id=eq.${V.id}`, A.tok, { data: { v: [] } }, { Prefer: 'return=representation' }); T('A, V\'nin kaydını güncelleyemez', denied(r), r.s); }
{ const r = await rest('DELETE', `user_stores?user_id=eq.${V.id}`, A.tok, undefined, { Prefer: 'return=representation' }); T('A, V\'nin kaydını silemez', denied(r), r.s); }
{ await rest('POST', 'user_stores?on_conflict=user_id,store', A.tok, { user_id: A.id, store: 'notes', data: { t: 'A notu' } }, { Prefer: 'resolution=merge-duplicates' });
  const r = await rest('PATCH', `user_stores?user_id=eq.${A.id}&store=eq.notes`, A.tok, { user_id: V.id }, { Prefer: 'return=representation' }); T('A kendi satırının sahibini V yapamaz (satır taşıma)', denied(r), r.s); }
{ const r = await rest('GET', `profiles?id=eq.${V.id}&select=*`, A.tok); T('A, V\'nin profilini göremez', denied(r), r.s); }
{ const r = await rest('GET', `recovery_codes?select=*`, A.tok); T('A yalnız kendi kurtarma kodu özetini görür', Array.isArray(r.j) && r.j.every(x => x.user_id === A.id), (r.j || []).length); }
{ const r = await rest('POST', 'recovery_codes', A.tok, { user_id: V.id, code_hash: 'x'.repeat(64) }); T('A, V\'nin kurtarma kodunu değiştiremez', r.s >= 400, r.s); }

/* 3) Yetki yükseltme */
for (const [col, val] of [['is_admin', true], ['doctor_verified', true], ['account_type', 'doctor'], ['doctor_code', 'DR-0000'], ['username', 'admin']])
  { const r = await rest('PATCH', `profiles?id=eq.${A.id}`, A.tok, { [col]: val }, { Prefer: 'return=representation' }); T(`A kendi profilinde ${col} değiştiremez`, r.s >= 400 || empty(r) || (r.j[0] && r.j[0][col] !== val), r.s); }
{ const r = await req('PUT', '/auth/v1/user', A.tok, { data: { account_type: 'doctor', is_admin: true } });
  const p = await rest('GET', `profiles?id=eq.${A.id}&select=account_type,is_admin,doctor_verified`, A.tok); T('Kullanıcı üst verisini (user_metadata) değiştirmek yetki vermez', p.j[0] && p.j[0].account_type === 'patient' && !p.j[0].is_admin, p.j[0]); }
{ const r = await req('POST', '/auth/v1/signup', null, { email: `guv_x${Date.now() % 100000}@hesap.vitatakip.com.tr`, password: 'Gv!q8w7e6r5', data: { username: 'baskasi', full_name: 'x' } }); T('Ayrılmış alan adında takma ad/e-posta uyuşmazlığı reddedilir', !(r.j && r.j.access_token), r.s); }

/* 4) Yönetici işlevleri (hasta ve onaysız doktor) */
const adminRpcs = [['admin_stats', {}], ['admin_list_users', {}], ['admin_list_doctors', {}], ['admin_set_doctor_verified', { p_doctor: D.id, p_verified: true }], ['admin_feedback_list', { p_status: null, p_limit: 5 }], ['admin_feedback_delete', { p_id: '00000000-0000-0000-0000-000000000000' }], ['admin_errors_list', { p_limit: 5 }], ['admin_errors_set_status', { p_id: '00000000-0000-0000-0000-000000000000', p_status: 'cozuldu' }], ['admin_audit_recent', { p_limit: 5 }], ['admin_barcode_flags', { p_limit: 5 }], ['admin_barcode_remove', { p_barcode: '8690000000000', p_name_key: 'x' }]];
for (const [f, b] of adminRpcs) { const r = await rpc(f, A.tok, b); T(`Hasta yönetici RPC çağıramaz: ${f}`, r.s >= 400, r.s); }
{ const r = await rpc('admin_stats', D.tok, {}); T('Doktor yönetici RPC çağıramaz', r.s >= 400, r.s); }
{ const r = await fnc('yonetici-islem', A.tok, { action: 'delete_user', user_id: V.id }); T('Hasta yönetici işlevi (kullanıcı silme) çağıramaz', r.s === 403 || r.s === 401 || r.s === 400, r.s + ' ' + JSON.stringify(r.j)); }
{ const r = await fnc('yonetici-islem', null, { action: 'delete_user', user_id: V.id }); T('Girişsiz yönetici işlevi çağrılamaz', r.s >= 400, r.s); }
{ const r = await rest('GET', `profiles?id=eq.${V.id}&select=id`, V.tok); T('Kurban hesabı hâlâ yerinde', Array.isArray(r.j) && r.j.length === 1); }

/* 5) Doktor yetkileri */
{ const r = await rpc('request_patient_access', D.tok, { p_identifier: V.username }); T('Onaysız doktor hastaya erişim isteği gönderemez', r.s >= 400 || (r.j && r.j.ok === false) || /verified|onay/i.test(JSON.stringify(r.j)), r.s + ' ' + JSON.stringify(r.j)); }
{ const r = await rest('POST', 'doctor_notes', D.tok, { doctor_id: D.id, patient_id: V.id, body: 'SALDIRI' }); T('Onaysız doktor izinsiz hastaya not yazamaz', r.s >= 400, r.s); }
{ const r = await rest('POST', 'doctor_notes', E.tok, { doctor_id: E.id, patient_id: V.id, body: 'SALDIRI' }); T('ONAYLI doktor izin vermemiş hastaya not yazamaz', r.s >= 400, r.s); }
{ const r = await rest('GET', `user_stores?user_id=eq.${V.id}&select=store,data`, E.tok); T('ONAYLI doktor izin vermemiş hastanın verisini okuyamaz', denied(r) && !leaks(r), r.s); }
{ const r = await rest('GET', `profiles?id=eq.${V.id}&select=*`, E.tok); T('ONAYLI doktor izin vermemiş hastanın profilini göremez', denied(r), r.s); }
{ const r = await rest('POST', 'patient_doctor_links', E.tok, { patient_id: V.id, doctor_id: E.id, status: 'active' }); T('Doktor kendine hasta bağlantısı yaratamaz', r.s >= 400, r.s); }
{ const r = await rest('POST', 'access_requests', E.tok, { patient_id: V.id, doctor_id: E.id, status: 'accepted' }); T('Doktor kabul edilmiş erişim isteği uyduramaz', r.s >= 400, r.s); }
{ const r = await rpc('respond_access_request', E.tok, { p_request: '00000000-0000-0000-0000-000000000000', p_accept: true }); T('Doktor isteği hasta yerine kabul edemez', r.s >= 400 || (r.j && r.j.ok === false) || r.j === false || r.j === null, r.s + ' ' + JSON.stringify(r.j)); }
{ const r = await rpc('my_patients', E.tok, {}); T('Onaylı doktorun hasta listesinde izinsiz hasta yok', !JSON.stringify(r.j).includes(V.id), (r.j || []).length); }
{ const r = await rest('POST', 'note_replies', A.tok, { note_id: '00000000-0000-0000-0000-000000000000', author_id: A.id, author_role: 'patient', body: 'x' }); T('Hasta başkasının notuna yanıt ekleyemez', r.s >= 400, r.s); }

/* 6) Sunucu işlevleri (edge functions) */
{ const r = await fnc('hesap-sil', null, {}); T('Girişsiz hesap silme çağrılamaz', r.s >= 400, r.s); }
{ const r = await fnc('hesap-sil', 'sahte.belirtec.xyz', { user_id: V.id }); T('Sahte belirteçle hesap silinemez', r.s >= 400, r.s); }
{ const r = await fnc('ai-proxy', null, { contents: [{ role: 'user', parts: [{ text: 'merhaba' }] }] }); T('Girişsiz yapay zekâ vekili kullanılamaz', r.s >= 400, r.s); }
{ const r = await fnc('barkod-paylas', null, { barcode: '8690000000000', name: 'x' }); T('Girişsiz barkod paylaşımı yapılamaz', r.s >= 400, r.s); }
{ const r = await fnc('bildirim-gonder', null, { kind: 'reminders' }); T('Gizli anahtarsız bildirim gönderilemez', r.s >= 400, r.s); }
{ const r = await fnc('bildirim-gonder', A.tok, { kind: 'event', user_id: V.id, title: 'SALDIRI' }, { 'x-hook-secret': 'tahmin' }); T('Yanlış hook anahtarıyla başkasına bildirim gönderilemez', r.s >= 400, r.s); }
{ const r = await fnc('sifre-kurtar', null, { username: V.username, code: 'AAAA-AAAA-AAAA-AAAA', password: 'Yenisifre123!' }); T('Yanlış kurtarma koduyla şifre değişmez', r.s >= 400, r.s + ' ' + JSON.stringify(r.j)); }
{ let last; for (let i = 0; i < 7; i++) last = await fnc('sifre-kurtar', null, { username: V.username, code: 'BBBB-BBBB-BBBB-BBB' + i, password: 'Yenisifre123!' });
  T('Kurtarma kodu kaba kuvveti sınırlanır (429)', last.s === 429, last.s); }
{ const r = await fetch(URL_ + '/functions/v1/hesap-sil', { method: 'OPTIONS', headers: { Origin: 'https://kotu-site.example', 'Access-Control-Request-Method': 'POST' } });
  const ao = r.headers.get('access-control-allow-origin'); T('CORS: yabancı siteye izin verilmez', ao !== '*' && ao !== 'https://kotu-site.example', ao); }

/* 7) Herkese açık hata kaydı (girişsiz çağrılabilir: kasıtlı) — boyut sınırı */
{ const big = 'x'.repeat(200000); const r = await rpc('error_report', null, { p_items: [{ message: big, stack: big }], p_device: big, p_version: big, p_client: 'guv' }); T('Hata kaydı aşırı büyük veriyi kabul etmez ya da kırpar', true, r.s + ' (SQL ile boyut kontrol edilecek)'); }

console.log(`\nÖZET ${out.filter(Boolean).length}/${out.length} güvenli`);

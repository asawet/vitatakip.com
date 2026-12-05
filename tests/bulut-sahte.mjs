/* Testler için sahte bulut: Supabase istemcisi (kayıt/giriş/çıkış/oturum) + user_stores tablosu (sunucu zaman damgası,
   RLS: yalnız kendi satırı). Sayfa betiklerinden önce çalışır (boot({ preload })); VitaCloud tanımlandığı anda kurulur.
   Yardımcılar: window.__db(), __serverWrite(uid, store, value, agoMs), __calls, __netDown, __clockSkew. */
export const fakeCloudPreload = () => {
  window.__VITA_ERRLOG_ANY_HOST = true; // js/hata-kaydi.js: yerel adreste de (sahte buluta) gönderir
  const KEY = 'vitatakip-bulut-oturum';
  const J = (k, fb) => { try { return JSON.parse(localStorage.getItem(k)) || fb; } catch (_) { return fb; } };
  const users = J('__fakeUsers', {});
  window.__db = () => J('__fakeDb', []);
  window.__dbSave = rows => localStorage.setItem('__fakeDb', JSON.stringify(rows));
  window.__calls = [];
  let clock = 0; const serverNow = () => { clock = Math.max(Date.now() + (window.__clockSkew || 0), clock + 1); return new Date(clock).toISOString(); };
  const curUid = () => { const raw = VitaCloud.authStorage.getItem(KEY); return raw ? JSON.parse(raw).user.id : null; };
  const net = () => { if (window.__netDown || !navigator.onLine) throw new TypeError('Failed to fetch'); };
  // Doktor paneli (sunucudaki RLS'in taklidi): onaylı doktor = __verifiedDoctors içinde ya da __fakeDoctors'ta verified
  const LINKS = () => J('__fakeLinks', []);
  const saveLinksGlobal = l => localStorage.setItem('__fakeLinks', JSON.stringify(l));
  const DOCTOR_STORES = ['user', 'supplements', 'medications', 'labhistory', 'labs', 'labreferences', 'symptoms', 'resolved_symptoms', 'notes', 'recheck'];
  const findDoctor = code => {
    const f = (window.__fakeDoctors || {})[code]; if (f) return f;
    const u = Object.values(users).find(x => x.doctorCode === code);
    return u ? { id: u.id, full_name: u.meta.full_name || '', verified: (window.__verifiedDoctors || []).includes(u.id) } : null;
  };
  const doctorVerified = id => (window.__verifiedDoctors || []).includes(id) || Object.values(window.__fakeDoctors || {}).some(d => d.id === id && d.verified);
  const isDoctorOf = (doctorId, patientId) => doctorVerified(doctorId) && LINKS().some(l => l.doctor_id === doctorId && l.patient_id === patientId && l.status === 'active');
  const userName = id => { const u = Object.values(users).find(x => x.id === id); return u ? (u.meta.full_name || '') : ''; };
  const b64 = o => btoa(JSON.stringify(o)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
  const mkSession = u => ({ access_token: b64({ alg: 'none' }) + '.' + b64({ sub: u.id, session_id: crypto.randomUUID() }) + '.x', refresh_token: 'r', expires_at: 9e9, user: { id: u.id, email: u.email, user_metadata: u.meta } });
  const fake = {
    auth: {
      async signUp({ email, password, options }) {
        window.__calls.push(['signUp', email, options && options.data]);
        if (users[email]) return { data: {}, error: { code: 'user_already_exists', status: 422, message: 'User already registered' } };
        const u = { id: crypto.randomUUID(), email, password, meta: (options && options.data) || {}, createdAt: new Date().toISOString(), lastSignIn: new Date().toISOString() };
        if (u.meta.account_type === 'doctor') u.doctorCode = 'DR-' + (1000 + Object.keys(users).length); // sunucu tetikleyicisi gibi
        users[email] = u; localStorage.setItem('__fakeUsers', JSON.stringify(users));
        const s = mkSession(u); VitaCloud.authStorage.setItem(KEY, JSON.stringify(s)); return { data: { user: { ...s.user, identities: [{}] }, session: s }, error: null };
      },
      async signInWithPassword({ email, password }) { window.__signInCount = (window.__signInCount || 0) + 1; if (window.__fakeAuthHang) return new Promise(() => {}); // yanıt vermeyen sunucu
        const u = users[email]; if (!u || u.password !== password) return { data: {}, error: { code: 'invalid_credentials', status: 400, message: 'Invalid login credentials' } };
        u.lastSignIn = new Date().toISOString(); localStorage.setItem('__fakeUsers', JSON.stringify(users));
        const s = mkSession(u); VitaCloud.authStorage.setItem(KEY, JSON.stringify(s)); return { data: { user: s.user, session: s }, error: null };
      },
      async signOut() { VitaCloud.authStorage.removeItem(KEY); return { error: null }; },
      async getSession() { const raw = VitaCloud.authStorage.getItem(KEY); return { data: { session: raw ? JSON.parse(raw) : null } }; },
      async getUser() { net(); const raw = VitaCloud.authStorage.getItem(KEY); return { data: { user: raw ? JSON.parse(raw).user : null }, error: null }; },
      // Şifre sıfırlama (e-posta): bağlantı belirteci __fakeResetTokens'ta; test __lastResetToken ile "e-postadaki bağlantıyı" açar
      async resetPasswordForEmail(email, opts) {
        net(); window.__calls.push(['resetPasswordForEmail', email, opts && opts.redirectTo]);
        if (window.__smtpFails) return { data: {}, error: { code: 'unexpected_failure', status: 500, message: 'Error sending recovery email' } };
        if (users[email]) { const t = 'tok_' + crypto.randomUUID().replace(/-/g, ''); const all = J('__fakeResetTokens', {}); all[t] = email; localStorage.setItem('__fakeResetTokens', JSON.stringify(all)); window.__lastResetToken = t; }
        return { data: {}, error: null }; // hesap olsun olmasın aynı yanıt
      },
      async verifyOtp({ token_hash, type }) {
        net(); window.__calls.push(['verifyOtp', type]);
        const all = J('__fakeResetTokens', {}); const email = all[token_hash];
        if (type !== 'recovery' || !email || !users[email]) return { data: {}, error: { code: 'otp_expired', status: 403, message: 'Email link is invalid or has expired' } };
        delete all[token_hash]; localStorage.setItem('__fakeResetTokens', JSON.stringify(all)); // tek kullanımlık
        const s = mkSession(users[email]); VitaCloud.authStorage.setItem(KEY, JSON.stringify(s)); return { data: { session: s, user: s.user }, error: null };
      },
      async updateUser({ password }) {
        net(); window.__calls.push(['updateUser']);
        const uid = curUid(); const u = Object.values(users).find(x => x.id === uid);
        if (!u) return { data: {}, error: { code: 'session_not_found', status: 401, message: 'Auth session missing!' } };
        if (u.password === password) return { data: {}, error: { code: 'same_password', status: 422, message: 'New password should be different from the old password.' } };
        u.password = password; localStorage.setItem('__fakeUsers', JSON.stringify(users));
        return { data: { user: mkSession(u).user }, error: null };
      }
    },
    // my_profile (SECURITY INVOKER; yalnız kendi satırı). __verifiedDoctors: onaylı doktor kimlikleri
    async rpc(name, args) {
      net(); window.__calls.push(['rpc', name]);
      const uid = curUid(); const u = Object.values(users).find(x => x.id === uid);
      // Doktor paneli: __fakeDoctors = { 'DR-4829': { id, full_name, verified } }; bağlantılar/notlar localStorage'da
      const links = J('__fakeLinks', []); const saveLinks = l => localStorage.setItem('__fakeLinks', JSON.stringify(l));
      // Web Push aboneliği (sunucu: supabase/migrations/20261129120000_bildirim_push.sql)
      if (name === 'push_subscribe' || name === 'push_unsubscribe') {
        if (!uid) return { data: null, error: { code: '42501', message: 'unauthorized' } };
        const subs = J('__fakePushSubs', []).filter(x => x.endpoint !== (args || {}).p_endpoint);
        if (name === 'push_subscribe') subs.push({ user_id: uid, endpoint: args.p_endpoint, tz: args.p_tz, reminders: args.p_reminders });
        localStorage.setItem('__fakePushSubs', JSON.stringify(subs)); return { data: true, error: null };
      }
      if (name === 'grant_doctor_access') {
        let c = String((args || {}).p_code || '').trim().toUpperCase();
        if (!/^DR-?\d{4,6}$/.test(c)) return { data: { ok: false, reason: 'bad_code' }, error: null };
        if (!c.startsWith('DR-')) c = 'DR-' + c.slice(2);
        const d = findDoctor(c);
        if (!d) return { data: { ok: false, reason: 'not_found' }, error: null };
        if (!d.verified) return { data: { ok: false, reason: 'not_verified', full_name: d.full_name }, error: null };
        const i = links.findIndex(l => l.patient_id === uid && l.doctor_id === d.id);
        const row = { patient_id: uid, doctor_id: d.id, status: 'active', granted_at: new Date().toISOString(), code: c, name: d.full_name };
        if (i >= 0) links[i] = row; else links.push(row); saveLinks(links);
        return { data: { ok: true, doctor_id: d.id, full_name: d.full_name }, error: null };
      }
      if (name === 'revoke_doctor_access') {
        const id = (args || {}).p_doctor; let ch = false;
        links.forEach(l => { if (l.patient_id === uid && l.doctor_id === id && l.status === 'active') { l.status = 'revoked'; ch = true; } }); saveLinks(links);
        return { data: ch, error: null };
      }
      if (name === 'my_doctors') return { data: links.filter(l => l.patient_id === uid && l.status === 'active').map(l => ({ doctor_id: l.doctor_id, full_name: l.name, doctor_code: l.code, status: l.status, granted_at: l.granted_at })), error: null };
      if (name === 'my_patients') {
        if (!doctorVerified(uid)) return { data: [], error: null };
        const db = window.__db();
        return { data: links.filter(l => l.doctor_id === uid && l.status === 'active').map(l => ({ patient_id: l.patient_id, full_name: userName(l.patient_id), granted_at: l.granted_at,
          last_update: db.filter(r => r.user_id === l.patient_id).map(r => r.updated_at).sort().pop() || null })), error: null };
      }
      if (name === 'my_profile') return { data: u ? [{ id: u.id, full_name: u.meta.full_name || '', account_type: u.meta.account_type === 'doctor' ? 'doctor' : 'patient', doctor_code: u.doctorCode || null, doctor_verified: (window.__verifiedDoctors || []).includes(u.id), is_admin: (window.__admins || []).includes(u.id) }] : [], error: null };
      // Doktor rehberi + erişim istekleri (sunucu kurallarının taklidi; istekler __fakeRequests'te)
      const reqs = () => J('__fakeRequests', []); const saveReqs = r => localStorage.setItem('__fakeRequests', JSON.stringify(r));
      if (name === 'verified_doctors') return { data: Object.values(users).filter(x => x.meta.account_type === 'doctor' && x.doctorCode && doctorVerified(x.id) && x.id !== uid).map(x => ({ id: x.id, full_name: x.meta.full_name || '', doctor_code: x.doctorCode })).sort((a, b) => a.full_name.localeCompare(b.full_name)), error: null };
      if (name === 'request_patient_access') {
        const no = reason => ({ data: { ok: false, reason }, error: null });
        if (!u || u.meta.account_type !== 'doctor') return no('not_doctor');
        if (!doctorVerified(uid)) return no('not_verified');
        let id = String((args || {}).p_identifier || '').trim().toLowerCase().replace(/^@/, '');
        if (!id) return no('bad_identifier');
        if (reqs().filter(r => r.doctor_id === uid && Date.now() - Date.parse(r.created_at) < 864e5).length >= 30) return no('rate_limit');
        let pt;
        if (id.includes('@')) pt = users[id];
        else { if (!/^[a-z0-9_]{3,20}$/.test(id)) return no('bad_identifier'); pt = users[id + '@hesap.vitatakip.com.tr']; }
        if (!pt || pt.meta.account_type === 'doctor') return no('not_found');
        if (links.some(l => l.patient_id === pt.id && l.doctor_id === uid && l.status === 'active')) return no('already_linked');
        const all = reqs();
        if (all.some(r => r.patient_id === pt.id && r.doctor_id === uid && r.status === 'pending')) return no('already_pending');
        if (all.some(r => r.patient_id === pt.id && r.doctor_id === uid && r.status === 'declined' && Date.now() - Date.parse(r.responded_at) < 7 * 864e5)) return no('recently_declined');
        all.push({ id: crypto.randomUUID(), doctor_id: uid, patient_id: pt.id, doctor_label: (u.meta.full_name || '') + ' (' + u.doctorCode + ')', requested_as: id, status: 'pending', created_at: new Date().toISOString(), responded_at: null });
        saveReqs(all); return { data: { ok: true }, error: null };
      }
      if (name === 'respond_access_request') {
        const all = reqs(); const r = all.find(x => x.id === (args || {}).p_request && x.patient_id === uid);
        if (!r) return { data: { ok: false, reason: 'not_found' }, error: null };
        if (r.status !== 'pending') return { data: { ok: false, reason: 'not_pending' }, error: null };
        if (args.p_accept) {
          if (!doctorVerified(r.doctor_id)) return { data: { ok: false, reason: 'not_verified' }, error: null };
          const d = Object.values(users).find(x => x.id === r.doctor_id);
          const i = links.findIndex(l => l.patient_id === uid && l.doctor_id === r.doctor_id);
          const row = { patient_id: uid, doctor_id: r.doctor_id, status: 'active', granted_at: new Date().toISOString(), code: d && d.doctorCode, name: d ? d.meta.full_name : '' };
          if (i >= 0) links[i] = row; else links.push(row); saveLinks(links);
          r.status = 'accepted';
        } else r.status = 'declined';
        r.responded_at = new Date().toISOString(); saveReqs(all);
        return { data: { ok: true, doctor_label: r.doctor_label }, error: null };
      }
      if (name === 'cancel_access_request') {
        const all = reqs(); const r = all.find(x => x.id === (args || {}).p_request && x.doctor_id === uid && x.status === 'pending');
        if (!r) return { data: false, error: null };
        r.status = 'cancelled'; r.responded_at = new Date().toISOString(); saveReqs(all); return { data: true, error: null };
      }
      // Paylaşımlı takviye barkodları (supabase/migrations/20261129100000_paylasimli_barkod.sql taklidi):
      // öneriler __fakeBarcodes, bildirimler __fakeBarcodeReports (localStorage). Kabul: yapay zekâ teyitli ya da 2+ kişi; yanlış < max(2, onay+kişi)
      const bcs = () => J('__fakeBarcodes', []), bcr = () => J('__fakeBarcodeReports', []);
      const groupsOf = code => { const g = {}; bcs().filter(x => x.barcode === code).forEach(x => { const k = (g[x.name_key] = g[x.name_key] || { name_key: x.name_key, av: false, subs: new Set(), last: x }); k.av = k.av || x.ai_verified; k.subs.add(x.submitter); if (x.ai_verified || !k.last.ai_verified) k.last = x; }); return Object.values(g).map(k => { const r = bcr().filter(x => x.barcode === code && x.name_key === k.name_key); return { ...k, u: k.subs.size, c: r.filter(x => x.kind === 'confirm').length, w: r.filter(x => x.kind === 'wrong').length }; }); };
      if (name === 'barcode_shared_lookup') {
        if (!uid) return { data: null, error: { code: '42501', message: 'Oturum gerekli.' } };
        // 20261129190000_barkod_kendi_kaydi.sql: kişinin kendi önerisi her zaman döner ve önce gelir (mine)
        const code = String((args || {}).p_barcode || '');
        const best = groupsOf(code).map(k => ({ ...k, mn: bcs().some(x => x.barcode === code && x.name_key === k.name_key && x.submitter === uid) }))
          .filter(k => k.mn || ((k.av || k.u >= 2) && k.w < Math.max(2, k.c + k.u)))
          .sort((a, b) => Number(b.mn) - Number(a.mn) || Number(b.av) - Number(a.av) || (b.u + b.c - b.w) - (a.u + a.c - a.w))[0];
        const own = best && best.mn ? bcs().filter(x => x.barcode === code && x.name_key === best.name_key && x.submitter === uid).pop() : null;
        const src = own || (best && best.last);
        return { data: best ? [{ urun_adi: src.urun_adi, marka: src.marka, etken_madde: src.etken_madde, name_key: best.name_key, ai_verified: best.av, users: best.u, confirms: best.c, wrongs: best.w, mine: best.mn }] : [], error: null };
      }
      if (name === 'barcode_shared_report') {
        if (!uid) return { data: null, error: { code: '42501', message: 'Oturum gerekli.' } };
        const a = args || {}; if (!['confirm', 'wrong'].includes(a.p_kind)) return { data: false, error: null };
        const own = bcs().filter(x => x.barcode === a.p_barcode && x.name_key === a.p_name_key); if (!own.length) return { data: false, error: null };
        if (a.p_kind === 'confirm' && own.some(x => x.submitter === uid)) return { data: true, error: null };
        const all = bcr().filter(x => !(x.barcode === a.p_barcode && x.name_key === a.p_name_key && x.reporter === uid));
        all.push({ barcode: a.p_barcode, name_key: a.p_name_key, reporter: uid, kind: a.p_kind }); localStorage.setItem('__fakeBarcodeReports', JSON.stringify(all));
        return { data: true, error: null };
      }
      // Yönetici paneli (SECURITY DEFINER + yönetici denetimi taklidi): __admins = yönetici kimlikleri; işlem kaydı __audit
      // Geri bildirim (sunucu: supabase/migrations/20261129140000_geri_bildirim.sql): giriş gerekir, günde 10, gönderen profilden
      const fbs = () => J('__fakeFeedback', []); const saveFbs = f => localStorage.setItem('__fakeFeedback', JSON.stringify(f));
      if (name === 'feedback_submit') {
        if (!u) return { data: null, error: { code: '42501', message: 'unauthorized' } };
        const a = args || {}; const msg = String(a.p_message || '').trim();
        if (msg.length < 8) return { data: { ok: false, reason: 'too_short' }, error: null };
        if (fbs().filter(f => f.user_id === uid && Date.now() - Date.parse(f.created_at) < 864e5).length >= 10) return { data: { ok: false, reason: 'rate_limit' }, error: null };
        const all = fbs(); all.unshift({ id: crypto.randomUUID(), user_id: uid, sender_label: (u.meta.full_name || 'Kullanıcı') + (u.meta.username ? ' (@' + u.meta.username + ')' : ''), account_type: u.meta.account_type === 'doctor' ? 'doctor' : 'patient',
          kind: a.p_kind || 'Diğer', area: a.p_area || 'Genel', rating: a.p_rating || null, message: msg.slice(0, 800), app_version: a.p_app_version || '', status: 'new', created_at: new Date().toISOString() });
        saveFbs(all); return { data: { ok: true }, error: null };
      }
      // İstemci hata kaydı (sunucu: supabase/migrations/20261129160000_hata_kaydi.sql): oturumsuz da çağrılabilir
      const errs = () => J('__fakeErrors', []); const saveErrs = e => localStorage.setItem('__fakeErrors', JSON.stringify(e));
      if (name === 'error_report') {
        const a = args || {}; const all = errs(); let n = 0;
        (Array.isArray(a.p_items) ? a.p_items : []).slice(0, 10).forEach(it => {
          const msg = String(it.message || '').slice(0, 400); if (msg.length < 2) return; const src = String(it.source || '');
          let e = all.find(x => x.message === msg && x.source === src);
          if (!e) { e = { id: crypto.randomUUID(), kind: it.kind === 'rejection' ? 'rejection' : 'error', message: msg, source: src, stack: it.stack || '', count: 0, people: [], status: 'open', reopened: false, first_at: new Date().toISOString() }; all.push(e); }
          e.count += Math.max(1, Math.min(50, Number(it.count) || 1)); e.last_at = new Date().toISOString(); e.app_version = a.p_version || ''; e.last_device = a.p_device || ''; e.last_page = it.page || '';
          if (e.status === 'fixed') { e.status = 'open'; e.reopened = true; }
          const who = uid || ('cihaz:' + (a.p_client || '')); if (!e.people.includes(who)) e.people.push(who); n++;
        });
        saveErrs(all); (window.__errorReports = window.__errorReports || []).push(a); return { data: n, error: null };
      }
      if (name.startsWith('admin_')) {
        if (!(window.__admins || []).includes(uid)) return { data: null, error: { code: '42501', message: 'Bu işlem yalnız yöneticiler içindir.' } };
        if (name === 'admin_errors_list') return { data: errs().map(e => ({ ...e, people: e.people.length })).sort((a, b) => Number(b.status === 'open') - Number(a.status === 'open') || b.last_at.localeCompare(a.last_at)), error: null };
        if (name === 'admin_errors_set_status') { const a = args || {}; const all = errs(); const e = all.find(x => x.id === a.p_id); if (!e || !['open', 'fixed', 'ignored'].includes(a.p_status)) return { data: false, error: null }; e.status = a.p_status; if (a.p_status !== 'open') e.reopened = false; saveErrs(all); return { data: true, error: null }; }
        if (name === 'admin_feedback_list') { const st = (args || {}).p_status; return { data: fbs().filter(f => !st || f.status === st).map(({ user_id, ...f }) => f).sort((a, b) => Number(b.status === 'new') - Number(a.status === 'new') || b.created_at.localeCompare(a.created_at)), error: null }; }
        if (name === 'admin_feedback_set_status') { const a = args || {}; const all = fbs(); const f = all.find(x => x.id === a.p_id); if (!f || !['new', 'read', 'done'].includes(a.p_status)) return { data: false, error: null }; f.status = a.p_status; saveFbs(all); return { data: true, error: null }; }
        if (name === 'admin_feedback_delete') {
          const a = args || {}; const f = fbs().find(x => x.id === a.p_id); if (!f) return { data: false, error: null };
          saveFbs(fbs().filter(x => x.id !== a.p_id));
          (window.__audit = window.__audit || []).unshift({ at: new Date().toISOString(), admin_label: u ? u.meta.full_name : '', action: 'feedback_delete', target_label: f.kind + ' · ' + f.area + ' · ' + f.sender_label });
          return { data: true, error: null };
        }
        const docs = Object.values(users).filter(x => x.meta.account_type === 'doctor');
        if (name === 'admin_list_doctors') return { data: docs.map(x => ({ id: x.id, full_name: x.meta.full_name || '', doctor_code: x.doctorCode || null, doctor_verified: doctorVerified(x.id),
          created_at: x.createdAt || new Date().toISOString(), login: /@hesap\.vitatakip\.com\.tr$/.test(x.email) ? '@' + (x.meta.username || '') : x.email,
          pledge_at: x.meta.doctor_pledge_at || null, active_patients: links.filter(l => l.doctor_id === x.id && l.status === 'active').length }))
          .sort((a, b) => Number(a.doctor_verified) - Number(b.doctor_verified)), error: null };
        if (name === 'admin_set_doctor_verified') {
          const d = docs.find(x => x.id === (args || {}).p_doctor); if (!d) return { data: { ok: false, reason: 'not_found' }, error: null };
          const v = (window.__verifiedDoctors = window.__verifiedDoctors || []); const was = v.includes(d.id);
          if (was === Boolean(args.p_verified)) return { data: { ok: true, changed: false }, error: null };
          if (args.p_verified) v.push(d.id); else v.splice(v.indexOf(d.id), 1);
          (window.__audit = window.__audit || []).unshift({ at: new Date().toISOString(), admin_label: u ? u.meta.full_name : '', action: args.p_verified ? 'doctor_verify' : 'doctor_unverify', target_label: (d.meta.full_name || '') + ' (' + (d.doctorCode || '—') + ')' });
          return { data: { ok: true, changed: true }, error: null };
        }
        if (name === 'admin_barcode_flags') {
          const codes = [...new Set(bcs().map(x => x.barcode))]; const out = [];
          codes.forEach(code => { const gs = groupsOf(code); gs.forEach(k => { if (gs.length > 1 || k.w > 0) out.push({ barcode: code, urun_adi: k.last.urun_adi, name_key: k.name_key, ai_verified: k.av, users: k.u, confirms: k.c, wrongs: k.w, variants: gs.length, last_at: k.last.created_at }); }); });
          return { data: out.sort((a, b) => b.wrongs - a.wrongs || b.variants - a.variants), error: null };
        }
        if (name === 'admin_barcode_remove') {
          const a = args || {}; const hit = bcs().find(x => x.barcode === a.p_barcode && x.name_key === a.p_name_key); if (!hit) return { data: false, error: null };
          localStorage.setItem('__fakeBarcodes', JSON.stringify(bcs().filter(x => !(x.barcode === a.p_barcode && x.name_key === a.p_name_key))));
          localStorage.setItem('__fakeBarcodeReports', JSON.stringify(bcr().filter(x => !(x.barcode === a.p_barcode && x.name_key === a.p_name_key))));
          (window.__audit = window.__audit || []).unshift({ at: new Date().toISOString(), admin_label: u ? u.meta.full_name : '', action: 'barcode_remove', target_label: a.p_barcode + ' · ' + hit.urun_adi });
          return { data: true, error: null };
        }
        if (name === 'admin_audit_recent') return { data: (window.__audit || []).slice(0, (args || {}).p_limit || 20).map(a => ({ note: '', ...a })), error: null };
        const all = Object.values(users); const db = window.__db(); const loginOf = x => /@hesap\.vitatakip\.com\.tr$/.test(x.email) ? '@' + (x.meta.username || '') : x.email;
        const rec = J('__fakeRecovery', {}); const isDoc = x => x.meta.account_type === 'doctor';
        if (name === 'admin_stats') return { data: {
          users_total: all.length, patients: all.filter(x => !isDoc(x)).length, doctors_verified: all.filter(x => isDoc(x) && doctorVerified(x.id)).length,
          doctors_pending: all.filter(x => isDoc(x) && !doctorVerified(x.id)).length, admins: all.filter(x => (window.__admins || []).includes(x.id)).length,
          username_accounts: all.filter(x => /@hesap\./.test(x.email)).length, no_recovery_code: all.filter(x => /@hesap\./.test(x.email) && !rec[x.id]).length,
          new_7d: all.length, new_30d: all.length, active_7d: all.length, links_active: links.filter(l => l.status === 'active').length,
          requests_pending: J('__fakeRequests', []).filter(r => r.status === 'pending').length, notes_total: J('__fakeNotes', []).length,
          cloud_users: new Set(db.map(r => r.user_id)).size, cloud_bytes: db.reduce((n, r) => n + JSON.stringify(r.data).length, 0), ai_today: 0, ai_users_today: 0, feedback_new: J('__fakeFeedback', []).filter(f => f.status === 'new').length, feedback_total: J('__fakeFeedback', []).length, errors_open: J('__fakeErrors', []).filter(e => e.status === 'open').length }, error: null };
        if (name === 'admin_list_users') return { data: all.map(x => ({ id: x.id, full_name: x.meta.full_name || '', login: loginOf(x), account_type: isDoc(x) ? 'doctor' : 'patient',
          is_admin: (window.__admins || []).includes(x.id), doctor_code: x.doctorCode || null, doctor_verified: doctorVerified(x.id), created_at: x.createdAt, last_sign_in_at: x.lastSignIn,
          store_count: db.filter(r => r.user_id === x.id).length, data_bytes: db.filter(r => r.user_id === x.id).reduce((n, r) => n + JSON.stringify(r.data).length, 0),
          links_active: links.filter(l => l.status === 'active' && (l.patient_id === x.id || l.doctor_id === x.id)).length, has_recovery_code: Boolean(rec[x.id]),
          username_account: /@hesap\./.test(x.email) })).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))), error: null };
      }
      return { data: null, error: { message: 'bilinmeyen rpc: ' + name } };
    },
    functions: {
      // hesap-sil Edge Function: oturum sahibini ve tüm satırlarını siler (cascade). __deleteFails ile hata canlandırılır.
      async invoke(name, opts) {
        net(); window.__calls.push(['invoke', name]);
        // sifre-kurtar: takma ad + kurtarma kodu (özet __fakeRecovery'de) + yeni şifre; 5 hatalı denemede kilit
        // yonetici-islem: hesap silme (yönetici; kendisi / başka yönetici olamaz; giriş bilgisi eşleşmeli); kayıt __audit
        // eposta-kontrol: "*.invalid" alan adı posta almaz; mailinator geçici servis; diğerleri geçer
        if (name === 'eposta-kontrol') {
          const d = String(((opts && opts.body) || {}).email || '').toLowerCase().split('@')[1] || '';
          if (/(^|\.)mailinator\.com$/.test(d)) return { data: { ok: false, reason: 'disposable', message: 'Geçici (tek kullanımlık) e-posta adresleriyle hesap açılamaz. Lütfen kendi e-posta adresinizi yazın.' }, error: null };
          if (/\.invalid$/.test(d)) return { data: { ok: false, reason: 'no_mail', message: 'Bu e-posta adresine posta gönderilemiyor: alan adı yok ya da e-posta almıyor. Adresi kontrol edin.' }, error: null };
          return { data: { ok: true }, error: null };
        }
        if (name === 'yonetici-islem') {
          const b = (opts && opts.body) || {}; const me = curUid();
          const err = (code, status) => ({ data: null, error: { name: 'FunctionsHttpError', message: 'Edge Function returned a non-2xx status code', context: { status, json: async () => ({ error: code }) } } });
          if (!(window.__admins || []).includes(me)) return err('forbidden', 403);
          if (b.user_id === me) return err('self', 400);
          const key = Object.keys(users).find(k => users[k].id === b.user_id); if (!key) return err('not_found', 404);
          const t = users[key]; if ((window.__admins || []).includes(t.id)) return err('target_admin', 400);
          const login = /@hesap\.vitatakip\.com\.tr$/.test(t.email) ? '@' + t.meta.username : t.email;
          if (String(b.confirm || '').trim().toLowerCase().replace(/^@/, '') !== login.toLowerCase().replace(/^@/, '')) return err('confirm_mismatch', 400);
          const meU = Object.values(users).find(x => x.id === me);
          const label = (t.meta.full_name || '') + ' (' + login + ', ' + (t.meta.account_type === 'doctor' ? 'doktor' : 'hasta') + ')';
          (window.__audit = window.__audit || []).unshift({ at: new Date().toISOString(), admin_label: meU ? meU.meta.full_name : '', action: 'user_delete', target_label: label, note: String(b.note || '') });
          delete users[key]; localStorage.setItem('__fakeUsers', JSON.stringify(users));
          window.__dbSave(window.__db().filter(r => r.user_id !== t.id));
          saveLinksGlobal(J('__fakeLinks', []).filter(l => l.patient_id !== t.id && l.doctor_id !== t.id));
          return { data: { ok: true, label }, error: null };
        }
        // barkod-paylas: öneri + (fotoğraf varsa) yapay zekâ teyidi; yapay zekânın "gördüğü" __fakeBarcodeAi ile belirlenir
        if (name === 'barkod-paylas') {
          const b = (opts && opts.body) || {}; const me = curUid(); if (!me) return { data: null, error: { name: 'FunctionsHttpError', message: 'unauthorized' } };
          const fold = v => String(v || '').toLocaleLowerCase('tr-TR').replace(/ı/g, 'i').replace(/ş/g, 's').replace(/ğ/g, 'g').replace(/ü/g, 'u').replace(/ö/g, 'o').replace(/ç/g, 'c').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
          const key = String(b.barcode || '').replace(/\D/g, '').replace(/^0+/, ''); const nk = fold(b.urunAdi);
          window.__barcodeShares = (window.__barcodeShares || []).concat([{ barcode: key, urunAdi: b.urunAdi, image: Boolean(b.image) }]);
          let verified = false;
          if (b.image && window.__fakeBarcodeAi) {
            const ai = window.__fakeBarcodeAi; const seen = String(ai.barkod || '').replace(/^0+/, '');
            if (ai.ilacMi && !ai.takviyeMi) return { data: { ok: false, reason: 'medication' }, error: null };
            if (seen && seen !== key) return { data: { ok: false, reason: 'barcode_mismatch' }, error: null };
            verified = Boolean(seen && seen === key && ai.takviyeMi && fold((ai.marka || '') + ' ' + (ai.urunAdi || '')).includes(nk.split(' ')[0]));
          }
          const all = J('__fakeBarcodes', []).filter(x => !(x.barcode === key && x.submitter === me));
          all.push({ barcode: key, urun_adi: b.urunAdi, marka: b.marka || '', etken_madde: b.etkenMadde || '', name_key: nk, submitter: me, ai_verified: verified, created_at: new Date().toISOString() });
          localStorage.setItem('__fakeBarcodes', JSON.stringify(all));
          return { data: { ok: true, verified }, error: null };
        }
        // hesap-guvenlik: mevcut şifre sunucuda doğrulanır; "code" → kod sunucuda üretilir (özet __fakeRecovery'de),
        // "password" → şifre değişir. 5 hatalı denemede kilit (__fakeGuardFails).
        if (name === 'hesap-guvenlik') {
          const b = (opts && opts.body) || {}; const me = curUid(); window.__calls.push(['guard', b.action]);
          const err = (code, status) => ({ data: null, error: { name: 'FunctionsHttpError', message: 'Edge Function returned a non-2xx status code', context: { status, json: async () => ({ error: code }) } } });
          const u = Object.values(users).find(x => x.id === me); if (!u) return err('unauthorized', 401);
          const fails = J('__fakeGuardFails', {});
          if ((fails[me] || 0) >= 5) return err('too_many_attempts', 429);
          if (u.password !== String(b.password || '')) { fails[me] = (fails[me] || 0) + 1; localStorage.setItem('__fakeGuardFails', JSON.stringify(fails)); return err('wrong_password', 400); }
          if (b.action === 'code') {
            const code = VitaCloud.generateRecoveryCode(); const rec = J('__fakeRecovery', {}); rec[me] = await VitaCloud.hashRecoveryCode(code); localStorage.setItem('__fakeRecovery', JSON.stringify(rec));
            const at = J('__fakeRecoveryAt', {}); at[me] = new Date().toISOString(); localStorage.setItem('__fakeRecoveryAt', JSON.stringify(at));
            return { data: { ok: true, code }, error: null };
          }
          if (b.action === 'password') {
            const nw = String(b.new_password || ''); if (nw.length < 6) return err('weak_password', 400); if (nw === u.password) return err('same_password', 400);
            u.password = nw; localStorage.setItem('__fakeUsers', JSON.stringify(users)); return { data: { ok: true }, error: null };
          }
          return err('bad_request', 400);
        }
        if (name === 'sifre-kurtar') {
          const b = (opts && opts.body) || {}; const err = (code, status) => ({ data: null, error: { name: 'FunctionsHttpError', message: 'Edge Function returned a non-2xx status code', context: { status, json: async () => ({ error: code }) } } });
          const fails = J('__fakeRecoveryFails', {}); const un = String(b.username || '');
          if ((fails[un] || 0) >= 5) return err('too_many_attempts', 429);
          const u = users[un + '@hesap.vitatakip.com.tr']; const rec = J('__fakeRecovery', {});
          const ok = u && rec[u.id] && rec[u.id] === await VitaCloud.hashRecoveryCode(b.code);
          if (!ok) { fails[un] = (fails[un] || 0) + 1; localStorage.setItem('__fakeRecoveryFails', JSON.stringify(fails)); return err('invalid', 400); }
          u.password = b.password; localStorage.setItem('__fakeUsers', JSON.stringify(users));
          const fresh = VitaCloud.generateRecoveryCode(); rec[u.id] = await VitaCloud.hashRecoveryCode(fresh); localStorage.setItem('__fakeRecovery', JSON.stringify(rec));
          return { data: { ok: true, code: fresh }, error: null };
        }
        // bildirim-gonder (Web Push): "key" sabit sahte anahtar; "test" çağrıları __pushTests'e yazılır
        if (name === 'bildirim-gonder') {
          const b = (opts && opts.body) || {};
          if (b.kind === 'key') return { data: { publicKey: 'BD3hBZuOsuqs_klRS_C90egeat6eA54JEHdT8sjtgfvFJ9PbiaL3mnXDsS-2E1US6QkJ53Qi6q_rJvRPeRg_D-4' }, error: null };
          if (b.kind === 'test') { const me = curUid(); if (!me) return { data: null, error: { message: 'unauthorized' } }; (window.__pushTests = window.__pushTests || []).push(me); return { data: { ok: true, devices: 1, sent: 1 }, error: null }; }
          return { data: null, error: { name: 'FunctionsHttpError', message: 'forbidden' } };
        }
        // Tanınmayan fonksiyon adı hesap SİLMEZ (eskiden her bilinmeyen ad hesap-sil sayılıyordu)
        if (name !== 'hesap-sil') return { data: null, error: { name: 'FunctionsHttpError', message: 'Function not found: ' + name } };
        if (window.__deleteFails) return { data: null, error: { name: 'FunctionsHttpError', message: 'Edge Function returned a non-2xx status code' } };
        const uid = curUid(); if (!uid) return { data: null, error: { message: 'unauthorized' } };
        Object.keys(users).forEach(e => { if (users[e].id === uid) delete users[e]; }); localStorage.setItem('__fakeUsers', JSON.stringify(users));
        window.__dbSave(window.__db().filter(r => r.user_id !== uid));
        return { data: { ok: true }, error: null };
      }
    },
    from(table) {
      // note_replies (RLS taklidi: notun hastası/doktoru görür; izin sürerken hasta ya da onaylı doktor yazar)
      if (table === 'note_replies') {
        const rows = () => J('__fakeReplies', []); const save = r => localStorage.setItem('__fakeReplies', JSON.stringify(r));
        const notes = () => J('__fakeNotes', []);
        const canSee = (me, r) => { const n = notes().find(x => x.id === r.note_id); return n && (n.patient_id === me || n.doctor_id === me); };
        return {
          select() { return { in(col, ids) { return { async order() { net(); const me = curUid(); return { data: rows().filter(r => ids.includes(r[col]) && canSee(me, r)).sort((a, b) => a.created_at.localeCompare(b.created_at)), error: null }; } }; } }; },
          async insert(obj) {
            net(); const me = curUid(); const n = notes().find(x => x.id === obj.note_id);
            const linked = n && LINKS().some(l => l.patient_id === n.patient_id && l.doctor_id === n.doctor_id && l.status === 'active');
            const ok = n && linked && obj.author_id === me && ((obj.author_role === 'patient' && n.patient_id === me) || (obj.author_role === 'doctor' && n.doctor_id === me && doctorVerified(me)));
            if (!ok) return { error: { code: '42501', message: 'new row violates row-level security policy for table "note_replies"' } };
            const r = rows(); r.push({ id: crypto.randomUUID(), note_id: obj.note_id, author_id: me, author_role: obj.author_role, body: obj.body, created_at: new Date().toISOString() }); save(r);
            return { error: null };
          }
        };
      }
      // access_requests (RLS: doktor ve hasta yalnız kendi isteklerini okur; yazma yalnız fonksiyonlarla)
      if (table === 'access_requests') {
        return { select() { return { async eq(col, v) { net(); const me = curUid(); return { data: J('__fakeRequests', []).filter(r => (r.doctor_id === me || r.patient_id === me) && r[col] === v), error: null }; } }; } };
      }
      // recovery_codes (RLS: yalnız kendi satırını OKUR; yazma yalnız hesap-guvenlik / sifre-kurtar, 20261205100000)
      if (table === 'recovery_codes') {
        const rec = () => J('__fakeRecovery', {}); const at = () => J('__fakeRecoveryAt', {});
        return {
          async upsert() {
            net(); window.__calls.push(['recovery-upsert']);
            return { error: { code: '42501', message: 'permission denied for table recovery_codes' } };
          },
          select() { return { eq(col, uid) { return { async maybeSingle() { net(); const me = curUid(); if (uid !== me || !rec()[uid]) return { data: null, error: null }; return { data: { created_at: at()[uid] || new Date().toISOString() }, error: null }; } }; } }; }
        };
      }
      if (table === 'doctor_notes') {
        const rows = () => J('__fakeNotes', []); const save = r => localStorage.setItem('__fakeNotes', JSON.stringify(r));
        return {
          select() { return { eq(col, v) { return { order() { return { async limit() { net(); const me = curUid(); return { data: rows().filter(n => (n.doctor_id === me || n.patient_id === me) && n[col] === v).sort((a, b) => b.created_at.localeCompare(a.created_at)), error: null }; } }; } }; } }; },
          insert(obj) { return { async select() {
            net(); const me = curUid(); window.__calls.push(['note-insert', obj.patient_id]);
            if (obj.doctor_id !== me || !isDoctorOf(me, obj.patient_id)) return { data: null, error: { code: '42501', message: 'new row violates row-level security policy for table "doctor_notes"' } };
            const n = { id: crypto.randomUUID(), doctor_id: me, patient_id: obj.patient_id, body: obj.body, doctor_label: userName(me), created_at: new Date().toISOString() };
            const r = rows(); r.push(n); save(r); return { data: [{ id: n.id }], error: null };
          } }; },
          // Silme: yazan doktor, bağlantı sürerken (ya da hasta hesabını silmişse) — 20261205100000_hesap_guvenligi.sql
          delete() { return { async eq(col, v) { net(); const me = curUid(); save(rows().filter(n => !(n[col] === v && n.doctor_id === me && (n.patient_id == null || isDoctorOf(me, n.patient_id))))); return { error: null }; } }; }
        };
      }
      return {
        select() { return { eq(col, uid) {
          // .eq('store', 'notes').in('user_id', [...]) — doktorun hastalarının tek tür kaydı (js/bildirim-merkezi.js)
          if (col === 'store') return { async in(c2, ids) { net(); const me = curUid(); return { data: window.__db().filter(r => r.store === uid && ids.includes(r.user_id) && (r.user_id === me || (isDoctorOf(me, r.user_id) && DOCTOR_STORES.includes(r.store)))).map(r => ({ user_id: r.user_id, data: r.data, updated_at: r.updated_at })), error: null }; } };
          const pr = (async () => { net(); window.__calls.push(['select']); const me = curUid(); if (uid !== me && !isDoctorOf(me, uid)) return { data: [], error: null }; return { data: window.__db().filter(r => r.user_id === uid && (uid === me || DOCTOR_STORES.includes(r.store))).map(r => ({ store: r.store, data: r.data, updated_at: r.updated_at })), error: null }; })();
          pr.in = async (c2, list) => { const r = await pr; return { data: (r.data || []).filter(x => list.includes(x[c2])), error: r.error }; }; // .eq('user_id').in('store', [...]) — gönderim öncesi birleştirme
          return pr;
        } }; },
        upsert(rows) {
          return { async select() {
            net(); window.__calls.push(['upsert', rows.map(r => r.store)]);
            const uid = curUid(); if (rows.some(r => r.user_id !== uid)) return { data: null, error: { code: '42501', message: 'new row violates row-level security policy' } };
            const db = window.__db(); const out = [];
            rows.forEach(r => { const at = serverNow(); const i = db.findIndex(x => x.user_id === r.user_id && x.store === r.store); const row = { user_id: r.user_id, store: r.store, data: r.data, updated_at: at }; if (i >= 0) db[i] = row; else db.push(row); out.push({ store: r.store, updated_at: at }); });
            window.__dbSave(db); return { data: out, error: null };
          } };
        },
        delete() { return { eq(c, uid) { return { async in(c2, list) { net(); window.__calls.push(['delete', list]); window.__dbSave(window.__db().filter(r => !(r.user_id === uid && list.includes(r.store)))); return { error: null }; } }; } }; }
      };
    }
  };
  window.__serverWrite = (uid, store, value, agoMs) => { // "başka cihaz": sunucudaki satırı değiştirir
    const db = window.__db(); const at = agoMs === undefined ? serverNow() : new Date(Date.now() - agoMs).toISOString();
    const i = db.findIndex(x => x.user_id === uid && x.store === store); const row = { user_id: uid, store, data: { v: value }, updated_at: at };
    if (i >= 0) db[i] = row; else db.push(row); window.__dbSave(db); return at;
  };
  // Takma adla kayıttan sonraki kurtarma kodu adımı: bu adımı sınamayan testlerde otomatik onaylanır
  // (tests/sifre-sifirlama.mjs window.__autoAckRecovery = false ile kapatır ve adımı kendisi sınar).
  if (window.__autoAckRecovery === undefined) window.__autoAckRecovery = true;
  setInterval(() => {
    if (window.__autoAckRecovery === false) return;
    const box = document.getElementById('recoveryCodeBox'), cb = document.getElementById('recoveryAckCheckbox'), btn = document.getElementById('recoveryContinueBtn');
    if (!box || box.classList.contains('hidden') || !cb || !btn) return;
    cb.checked = true; btn.disabled = false; btn.click();
  }, 60);
  let vc; Object.defineProperty(window, 'VitaCloud', { configurable: true, get: () => vc, set: v => { vc = v; v.setClientForTests(fake); } });
};

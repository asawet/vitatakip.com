/* VitaTakip — Yönetici Paneli (VitaAdmin). Sekmeler: Özet · Kullanıcılar · Doktorlar · İşlem kaydı · Rehber.
   - Yan menüde yalnız yönetici bulut hesabında görünür (my_profile.is_admin; önbellekten). Bu yalnız görünümdür:
     asıl yetkiyi sunucu denetler (admin_* fonksiyonları 42501; yonetici-islem Edge Function 403).
   - Yönetici HESAP bilgilerini görür (ad, giriş, tür, tarihler, bulut kayıt sayısı/boyutu, kurtarma kodu var mı);
     sağlık kayıtlarının İÇERİĞİNİ göremez (KVKK).
   - Doktor onayı / onay kaldırma iki dokunuşla; hesap silme giriş bilgisini yazarak onaylanır (yönetici kendini ve
     başka yöneticiyi silemez). Her işlem admin_audit'e yazılır.
   - Tüm metinler textContent ile yazılır (kullanıcıların yazdığı adlar HTML olarak işlenmez).
   Sunucu: supabase/migrations/20261128190000_yonetici_paneli.sql, 20261128210000_yonetici_genisletme.sql,
           supabase/functions/yonetici-islem. */
(function () {
  "use strict";

  function $(id) { return document.getElementById(id); }
  function show(el, on) { if (el) el.classList.toggle("hidden", !on); }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = String(text); return e; }
  function icon(name) { var i = el("i", "fa-solid " + name); i.setAttribute("aria-hidden", "true"); return i; }
  function uid() { return typeof activeUserId !== "undefined" ? activeUserId : null; }
  function fmtDate(v, withTime) {
    if (!v) return "—";
    var d = new Date(v); if (isNaN(d)) return "—";
    var o = { day: "numeric", month: "long", year: "numeric" };
    if (withTime) { o.hour = "2-digit"; o.minute = "2-digit"; }
    return d.toLocaleString("tr-TR", o);
  }
  function ago(v) {
    if (!v) return "Hiç giriş yapmadı";
    var d = new Date(v); if (isNaN(d)) return "—";
    var m = Math.round((Date.now() - d.getTime()) / 60000);
    if (m < 2) return "Az önce";
    if (m < 60) return m + " dk önce";
    if (m < 1440) return Math.round(m / 60) + " saat önce";
    if (m < 43200) return Math.round(m / 1440) + " gün önce";
    return fmtDate(v);
  }
  function bytes(n) {
    n = Number(n) || 0;
    if (n < 1024) return n + " B";
    if (n < 1048576) return (n / 1024).toLocaleString("tr-TR", { maximumFractionDigits: 1 }) + " KB";
    return (n / 1048576).toLocaleString("tr-TR", { maximumFractionDigits: 1 }) + " MB";
  }
  function lower(s) { return String(s || "").toLocaleLowerCase("tr-TR"); }

  var tab = "overview";
  var stats = null, doctors = [], users = [], flags = [];
  var armedBarcode = null; // barkod önerisi kaldırma: ikinci dokunuş bekleyen
  var feedback = [], fbFilter = "open", armedFeedback = null; // geri bildirimler (admin_feedback_list)
  var appErrors = [], errFilter = "open"; // istemci hataları (admin_errors_list; js/hata-kaydi.js)
  var filter = "pending", query = "";
  var ufilter = "all", uquery = "";
  var armed = null;        // doktor onayı: ikinci dokunuş bekleyen
  var deleting = null;     // hesap silme: açık onay kutusu (kullanıcı kimliği)
  var loading = false;

  function isAdmin() {
    var id = uid();
    if (!window.VitaCloud || !VitaCloud.isCloudUserId(id)) return false;
    var p = VitaCloud.cachedProfile(id);
    return Boolean(p && p.is_admin === true);
  }

  function updateChrome() {
    var admin = isAdmin();
    show($("drawerSectionAdmin"), admin);
    if (!admin && typeof state !== "undefined" && state.activeTab === "view-admin" && typeof navigateToView === "function") navigateToView("view-home");
    var name = $("vadAdminName");
    if (name) name.textContent = admin ? ((VitaCloud.cachedProfile(uid()) || {}).full_name || (state.user && state.user.name) || "") : "";
  }

  function setMsg(id, text, tone) {
    var m = $(id); if (!m) return;
    m.textContent = text || ""; m.setAttribute("data-tone", tone || "info"); show(m, Boolean(text));
  }
  function denied(err) { return err && String(err.code) === "42501"; }

  /* ---------------- Sekmeler ---------------- */
  function setTab(t) {
    if (t !== tab) { setMsg("vadMsg", ""); setMsg("vadUserMsg", ""); } // eski işlem mesajı başka sekmede kalmasın
    tab = t;
    Array.prototype.forEach.call(document.querySelectorAll("[data-admin-tab]"), function (b) {
      var on = b.getAttribute("data-admin-tab") === t;
      b.classList.toggle("is-active", on); b.setAttribute("aria-selected", on ? "true" : "false");
    });
    ["overview", "users", "doctors", "barcodes", "feedback", "errors", "audit", "guide"].forEach(function (k) { show($("vadTab-" + k), k === t); });
  }

  /* ---------------- Veri ---------------- */
  async function load(keepMsg) {
    if (loading) return;
    if (!isAdmin()) { renderAll(); return; }
    loading = true;
    var btn = $("vadRefreshBtn"); if (btn) btn.disabled = true;
    try {
      var c = await VitaCloud.getClient();
      var res = await Promise.all([c.rpc("admin_stats"), c.rpc("admin_list_doctors"), c.rpc("admin_list_users"), c.rpc("admin_audit_recent", { p_limit: 40 }), c.rpc("admin_barcode_flags", { p_limit: 100 }), c.rpc("admin_feedback_list", { p_status: null, p_limit: 300 }), c.rpc("admin_errors_list", { p_limit: 300 })]);
      if (res.some(function (r) { return denied(r.error); })) {
        stats = null; doctors = []; users = [];
        setMsg("vadMsg", "Bu ekran yalnız yöneticiler içindir.", "error");
      } else {
        if (!res[0].error) stats = res[0].data || null;
        if (!res[1].error) doctors = Array.isArray(res[1].data) ? res[1].data : [];
        if (!res[2].error) users = Array.isArray(res[2].data) ? res[2].data : [];
        renderAudit(!res[3].error && Array.isArray(res[3].data) ? res[3].data : []);
        if (!res[4].error) flags = Array.isArray(res[4].data) ? res[4].data : [];
        if (!res[5].error) feedback = Array.isArray(res[5].data) ? res[5].data : [];
        if (!res[6].error) appErrors = Array.isArray(res[6].data) ? res[6].data : [];
        if (res.some(function (r) { return r.error; })) setMsg("vadMsg", "Bazı bilgiler alınamadı. İnternet bağlantınızı kontrol edip Yenile'ye dokunun.", "error");
        else if (!keepMsg) setMsg("vadMsg", "");
        var up = $("vadUpdatedAt"); if (up) up.textContent = "Son yenileme: " + new Date().toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" });
      }
    } catch (_) {
      setMsg("vadMsg", "Bilgiler alınamadı. İnternet bağlantınızı kontrol edip Yenile'ye dokunun.", "error");
    } finally {
      loading = false;
      if (btn) btn.disabled = false;
    }
    renderAll();
  }
  function renderAll() { renderOverview(); renderDoctors(); renderUsers(); renderBarcodes(); renderFeedback(); renderErrors(); }

  /* ---------------- Özet ---------------- */
  function renderOverview() {
    var grid = $("vadStats"), todo = $("vadTodo"); if (!grid || !todo) return;
    grid.textContent = ""; todo.textContent = "";
    if (!stats) { grid.appendChild(el("p", "vad-empty", "Özet bilgisi yok.")); return; }
    var s = stats;
    var items = [];
    if (s.doctors_pending > 0) items.push(["fa-user-doctor", s.doctors_pending + " doktor onay bekliyor", "Kimliklerini doğrulayıp Doktorlar sekmesinden onaylayın.", "doctors"]);
    if (s.no_recovery_code > 0) items.push(["fa-shield-halved", s.no_recovery_code + " takma ad hesabında kurtarma kodu yok", "Bu kullanıcılar şifrelerini unutursa hesaplarına dönemez; Ayarlar > Veriler ve yedek'ten kod oluşturabilirler.", "users"]);
    var fbNew = feedback.filter(function (f) { return f.status === "new"; }).length;
    var errOpen = appErrors.filter(function (x) { return x.status === "open"; });
    if (errOpen.length) items.push(["fa-triangle-exclamation", errOpen.length + " açık uygulama hatası", errOpen.reduce(function (n, x) { return n + (x.people || 0); }, 0) + " kişide görüldü. Hatalar sekmesinden ayrıntıya bakın.", "errors"]);
    if (fbNew) items.push(["fa-comment-dots", fbNew + " yeni geri bildirim", "Kullanıcıların uygulama içinden gönderdiği öneri ve hata bildirimleri.", "feedback"]);
    if (flags.length) items.push(["fa-barcode", flags.length + " barkod önerisi denetim bekliyor", "Aynı barkoda farklı ad girilmiş ya da \"yanlış\" bildirimi almış takviye barkodları.", "barcodes"]);
    if (s.ai_today >= 80) items.push(["fa-robot", "Yapay zekâ günlük kotası doluyor (" + s.ai_today + " / 100)", "Kota dolunca kullanıcılar yerel motora geçer; yarın sıfırlanır.", null]);
    if (!items.length) items.push(["fa-circle-check", "Bekleyen iş yok", "Onay bekleyen doktor ya da dikkat gerektiren durum bulunmuyor.", null]);
    items.forEach(function (it) {
      var li = el(it[3] ? "button" : "div", "vad-todo-item" + (it[3] ? " is-link" : ""));
      if (it[3]) { li.type = "button"; li.setAttribute("data-admin-goto", it[3]); }
      li.appendChild(icon(it[0]));
      var t = el("span", "vad-todo-text"); t.appendChild(el("strong", null, it[1])); t.appendChild(el("small", null, it[2]));
      li.appendChild(t);
      todo.appendChild(li);
    });
    var tiles = [
      ["Toplam hesap", s.users_total, (s.patients || 0) + " hasta · " + ((s.doctors_verified || 0) + (s.doctors_pending || 0)) + " doktor"],
      ["Onaylı doktor", s.doctors_verified, (s.doctors_pending || 0) + " onay bekliyor"],
      ["Yeni kayıt (7 gün)", s.new_7d, (s.new_30d || 0) + " son 30 günde"],
      ["Aktif (7 gün)", s.active_7d, "son 7 günde giriş yapan"],
      ["Doktor–hasta bağlantısı", s.links_active, (s.requests_pending || 0) + " bekleyen istek"],
      ["Doktor notu", s.notes_total, "toplam"],
      ["Bulut verisi", bytes(s.cloud_bytes), (s.cloud_users || 0) + " kullanıcı eşitliyor"],
      ["Yapay zekâ (bugün)", (s.ai_today || 0) + " / 100", (s.ai_users_today || 0) + " kullanıcı"]
    ];
    tiles.forEach(function (t) {
      var d = el("div", "vad-stat");
      d.appendChild(el("span", "vad-stat-label", t[0]));
      d.appendChild(el("strong", "vad-stat-value", t[1] == null ? "—" : t[1]));
      d.appendChild(el("span", "vad-stat-sub", t[2]));
      grid.appendChild(d);
    });
    var badge = $("vadTabBadgeDoctors"); if (badge) { badge.textContent = s.doctors_pending ? String(s.doctors_pending) : ""; show(badge, s.doctors_pending > 0); }
  }

  /* ---------------- Doktorlar ---------------- */
  function matchesDoctor(d) {
    if (filter === "pending" && d.doctor_verified) return false;
    if (filter === "verified" && !d.doctor_verified) return false;
    return !query || lower([d.full_name, d.doctor_code, d.login].join(" ")).indexOf(query) !== -1;
  }
  function renderDoctors() {
    var list = $("vadDoctorList"); if (!list) return;
    var pending = doctors.filter(function (d) { return !d.doctor_verified; }).length;
    [["pending", pending], ["verified", doctors.length - pending], ["all", doctors.length]].forEach(function (x) {
      var b = document.querySelector('[data-admin-filter="' + x[0] + '"]'); if (!b) return;
      var on = filter === x[0];
      b.classList.toggle("is-active", on); b.setAttribute("aria-selected", on ? "true" : "false");
      var n = b.querySelector(".vad-count"); if (n) n.textContent = String(x[1]);
    });
    list.textContent = "";
    var rows = doctors.filter(matchesDoctor);
    if (!rows.length) {
      list.appendChild(el("li", "vad-empty", query ? "Aramanızla eşleşen doktor yok." : filter === "pending" ? "Onay bekleyen doktor yok." : filter === "verified" ? "Henüz onaylı doktor yok." : "Henüz doktor hesabı yok."));
      return;
    }
    rows.forEach(function (d) { list.appendChild(doctorCard(d)); });
  }
  function kvList(pairs) {
    var meta = el("dl", "vad-meta");
    pairs.forEach(function (kv) { var w = el("div", "vad-kv"); w.appendChild(el("dt", null, kv[0])); w.appendChild(el("dd", null, kv[1])); meta.appendChild(w); });
    return meta;
  }
  function doctorCard(d) {
    var li = el("li", "vad-card");
    li.setAttribute("data-doctor-id", d.id);
    var head = el("div", "vad-card-head");
    var who = el("div", "vad-who");
    who.appendChild(el("strong", "vad-name", d.full_name || "(adsız)"));
    who.appendChild(el("span", "vad-code", d.doctor_code || "—"));
    head.appendChild(who);
    var badge = el("span", "vdp-badge", d.doctor_verified ? "Onaylı" : "Onay bekliyor");
    badge.setAttribute("data-tone", d.doctor_verified ? "ok" : "wait");
    head.appendChild(badge);
    li.appendChild(head);
    li.appendChild(kvList([["Giriş", d.login || "—"], ["Kayıt", fmtDate(d.created_at)], ["Hekim taahhüdü", d.pledge_at ? fmtDate(d.pledge_at, true) : "Yok"], ["Aktif hasta", String(d.active_patients || 0)]]));
    var actions = el("div", "vad-actions");
    var verify = !d.doctor_verified;
    var btn = el("button", verify ? "vad-btn vad-btn-ok" : "vad-btn vad-btn-off");
    btn.type = "button";
    btn.setAttribute("data-admin-act", verify ? "verify" : "unverify");
    btn.setAttribute("data-admin-target", d.id);
    var isArmed = armed && armed.id === d.id;
    btn.appendChild(icon(verify ? "fa-circle-check" : "fa-ban"));
    btn.appendChild(el("span", null, isArmed ? (verify ? "Emin misiniz? Onayla" : "Emin misiniz? Onayı kaldır") : (verify ? "Onayla" : "Onayı kaldır")));
    if (isArmed) btn.classList.add("is-armed");
    actions.appendChild(btn);
    if (!verify && d.active_patients > 0) actions.appendChild(el("span", "vad-note", "Onay kaldırılırsa " + d.active_patients + " hastanın verisini göremez."));
    li.appendChild(actions);
    return li;
  }
  async function act(id, verify) {
    if (armed && armed.timer) clearTimeout(armed.timer);
    if (!armed || armed.id !== id) {
      armed = { id: id, timer: setTimeout(function () { armed = null; renderDoctors(); }, 4000) };
      renderDoctors();
      var again = document.querySelector('[data-admin-target="' + id + '"]'); if (again) try { again.focus(); } catch (_) {}
      return;
    }
    armed = null;
    var d = doctors.find(function (x) { return x.id === id; });
    try {
      var c = await VitaCloud.getClient();
      var res = await c.rpc("admin_set_doctor_verified", { p_doctor: id, p_verified: verify });
      if (res.error || !res.data || res.data.ok !== true) {
        setMsg("vadMsg", denied(res.error) ? "Bu işlem yalnız yöneticiler içindir." : "İşlem tamamlanamadı. Lütfen tekrar deneyin.", "error");
        renderDoctors(); return;
      }
      var label = (d && d.full_name ? d.full_name : "Doktor") + (d && d.doctor_code ? " (" + d.doctor_code + ")" : "");
      setMsg("vadMsg", verify ? label + " onaylandı. Hastalar artık bu kodla izin verebilir." : label + " için onay kaldırıldı; hasta verilerine erişimi kapandı.", "ok");
      if (typeof showToast === "function") showToast(verify ? "Doktor onaylandı" : "Onay kaldırıldı", label, verify ? "success" : "info");
    } catch (_) {
      setMsg("vadMsg", "İşlem tamamlanamadı. İnternet bağlantınızı kontrol edin.", "error");
    }
    await load(true);
  }

  /* ---------------- Kullanıcılar ---------------- */
  function matchesUser(u) {
    if (ufilter === "patient" && u.account_type !== "patient") return false;
    if (ufilter === "doctor" && u.account_type !== "doctor") return false;
    return !uquery || lower([u.full_name, u.login, u.doctor_code].join(" ")).indexOf(uquery) !== -1;
  }
  function renderUsers() {
    var list = $("vadUserList"); if (!list) return;
    var counts = { all: users.length, patient: 0, doctor: 0 };
    users.forEach(function (u) { if (counts[u.account_type] != null) counts[u.account_type]++; });
    Object.keys(counts).forEach(function (k) {
      var b = document.querySelector('[data-admin-ufilter="' + k + '"]'); if (!b) return;
      var on = ufilter === k;
      b.classList.toggle("is-active", on); b.setAttribute("aria-selected", on ? "true" : "false");
      var n = b.querySelector(".vad-count"); if (n) n.textContent = String(counts[k]);
    });
    list.textContent = "";
    var rows = users.filter(matchesUser);
    if (!rows.length) { list.appendChild(el("li", "vad-empty", uquery ? "Aramanızla eşleşen kullanıcı yok." : "Bu süzgeçte kullanıcı yok.")); return; }
    rows.forEach(function (u) { list.appendChild(userCard(u)); });
  }
  function userCard(u) {
    var li = el("li", "vad-card");
    li.setAttribute("data-user-id", u.id);
    var head = el("div", "vad-card-head");
    var who = el("div", "vad-who");
    who.appendChild(el("strong", "vad-name", u.full_name || "(adsız)"));
    who.appendChild(el("span", "vad-code", u.login || "—"));
    head.appendChild(who);
    var tags = el("div", "vad-tags");
    var type = el("span", "vad-tag", u.account_type === "doctor" ? "Doktor" + (u.doctor_verified ? "" : " · onay bekliyor") : "Hasta");
    type.setAttribute("data-tone", u.account_type === "doctor" ? (u.doctor_verified ? "doc" : "wait") : "pat");
    tags.appendChild(type);
    if (u.is_admin) { var a = el("span", "vad-tag", "Yönetici"); a.setAttribute("data-tone", "admin"); tags.appendChild(a); }
    if (u.id === uid()) { var me = el("span", "vad-tag", "Siz"); me.setAttribute("data-tone", "me"); tags.appendChild(me); }
    head.appendChild(tags);
    li.appendChild(head);
    var pairs = [["Kayıt", fmtDate(u.created_at)], ["Son giriş", ago(u.last_sign_in_at)],
      ["Bulut verisi", u.store_count ? u.store_count + " kayıt türü · " + bytes(u.data_bytes) : "Yok"],
      [u.account_type === "doctor" ? "Aktif hasta" : "İzin verdiği doktor", String(u.links_active || 0)]];
    if (u.username_account) pairs.push(["Kurtarma kodu", u.has_recovery_code ? "Var" : "Yok"]);
    li.appendChild(kvList(pairs));
    if (u.is_admin || u.id === uid()) return li; // yönetici (ve kendisi) silinemez
    if (deleting === u.id) li.appendChild(deleteBox(u));
    else {
      var actions = el("div", "vad-actions");
      var b = el("button", "vad-btn vad-btn-off"); b.type = "button";
      b.setAttribute("data-admin-delete", u.id);
      b.appendChild(icon("fa-trash-can")); b.appendChild(el("span", null, "Hesabı sil"));
      actions.appendChild(b);
      li.appendChild(actions);
    }
    return li;
  }
  function deleteBox(u) {
    var box = el("div", "vad-delete");
    box.appendChild(el("p", "vad-delete-warn", "Bu hesap; profili, buluttaki tüm kayıtları, doktor bağlantıları ve istekleriyle birlikte KALICI olarak silinir. Geri alınamaz. Kullanıcının cihazındaki yerel kopya bu işlemle silinmez."));
    var lab = el("label", "vad-delete-label", "Onaylamak için giriş bilgisini yazın: ");
    lab.appendChild(el("strong", null, u.login || ""));
    lab.setAttribute("for", "vadDeleteConfirm");
    box.appendChild(lab);
    var inp = el("input", "vad-delete-input"); inp.id = "vadDeleteConfirm"; inp.type = "text"; inp.autocomplete = "off"; inp.spellcheck = false;
    inp.setAttribute("autocapitalize", "none");
    // Giriş bilgisi (e-posta / takma ad) ASCII: dilden bağımsız küçük harf (Türkçe kuralı "I"yı "ı" yapar; sunucu da böyle karşılaştırır)
    inp.setAttribute("data-expected", String(u.login || "").toLowerCase().replace(/^@/, ""));
    box.appendChild(inp);
    var note = el("input", "vad-delete-input"); note.id = "vadDeleteNote"; note.type = "text"; note.maxLength = 300;
    note.placeholder = "Gerekçe (isteğe bağlı, ör. KVKK silme talebi)";
    note.setAttribute("aria-label", "Silme gerekçesi");
    box.appendChild(note);
    var acts = el("div", "vad-actions");
    var go = el("button", "vad-btn vad-btn-danger"); go.type = "button"; go.id = "vadDeleteGo"; go.disabled = true;
    go.setAttribute("data-admin-delete-go", u.id);
    go.appendChild(icon("fa-trash-can")); go.appendChild(el("span", null, "Kalıcı olarak sil"));
    var cancel = el("button", "vad-btn vad-btn-plain", "Vazgeç"); cancel.type = "button"; cancel.setAttribute("data-admin-delete-cancel", "1");
    acts.appendChild(go); acts.appendChild(cancel);
    box.appendChild(acts);
    setTimeout(function () { try { inp.focus(); } catch (_) {} }, 0);
    return box;
  }
  async function deleteUser(id) {
    var u = users.find(function (x) { return x.id === id; }); if (!u) return;
    var confirmText = (($("vadDeleteConfirm") || {}).value || "").trim();
    var note = (($("vadDeleteNote") || {}).value || "").trim();
    var go = $("vadDeleteGo"); if (go) go.disabled = true;
    try {
      var c = await VitaCloud.getClient();
      var res = await c.functions.invoke("yonetici-islem", { method: "POST", body: { action: "delete_user", user_id: id, confirm: confirmText, note: note } });
      var reason = res.data && res.data.error;
      if (res.error) { try { var ctx = res.error.context; if (ctx && typeof ctx.json === "function") reason = (await ctx.json()).error; } catch (_) {} }
      if (res.error || !res.data || res.data.ok !== true) {
        var M = { forbidden: "Bu işlem yalnız yöneticiler içindir.", self: "Kendi hesabınızı buradan silemezsiniz.", target_admin: "Yönetici hesapları silinemez.",
          confirm_mismatch: "Giriş bilgisi eşleşmedi; silinmedi.", not_found: "Hesap bulunamadı (daha önce silinmiş olabilir)." };
        setMsg("vadUserMsg", M[reason] || "Hesap silinemedi. Lütfen tekrar deneyin.", "error");
        if (go) go.disabled = false;
        return;
      }
      deleting = null;
      setMsg("vadUserMsg", (u.full_name || "Kullanıcı") + " (" + u.login + ") hesabı ve buluttaki tüm kayıtları silindi.", "ok");
      if (typeof showToast === "function") showToast("Hesap silindi", (u.full_name || "Kullanıcı") + " (" + u.login + ")", "info");
    } catch (_) {
      setMsg("vadUserMsg", "Hesap silinemedi. İnternet bağlantınızı kontrol edin.", "error");
      if (go) go.disabled = false;
      return;
    }
    await load(true);
  }

  /* ---------------- İşlem kaydı ---------------- */
  var ACTION_TEXT = { doctor_verify: " onayladı: ", doctor_unverify: " onayı kaldırdı: ", user_delete: " hesabı sildi: ", barcode_remove: " barkod önerisini kaldırdı: ", feedback_delete: " geri bildirimi sildi: " };

  /* ---------------- Geri bildirimler (supabase/migrations/20261129140000_geri_bildirim.sql) ----------------
     Metinler kullanıcıdan gelir: YALNIZ textContent. */
  var FB_STATUS = { "new": ["Yeni", "wait"], read: ["Okundu", null], done: ["Çözüldü", "ok"] };
  function renderFeedback() {
    var ul = $("vadFeedbackList"), badge = $("vadTabBadgeFeedback");
    var fresh = feedback.filter(function (f) { return f.status === "new"; }).length;
    if (badge) { badge.textContent = fresh ? String(fresh) : ""; show(badge, fresh > 0); }
    Array.prototype.forEach.call(document.querySelectorAll("[data-admin-fbfilter]"), function (b) {
      var on = b.getAttribute("data-admin-fbfilter") === fbFilter; b.classList.toggle("is-on", on); b.setAttribute("aria-pressed", on ? "true" : "false");
    });
    if (!ul) return;
    ul.textContent = "";
    var list = feedback.filter(function (f) { return fbFilter === "all" || (fbFilter === "done" ? f.status === "done" : f.status !== "done"); });
    if (!list.length) { ul.appendChild(el("li", "vad-empty", fbFilter === "done" ? "Çözüldü olarak işaretlenmiş geri bildirim yok." : fbFilter === "all" ? "Henüz geri bildirim gelmedi." : "Açık geri bildirim yok.")); return; }
    list.forEach(function (f) {
      var li = el("li", "vad-card vad-fb" + (f.status === "new" ? " is-new" : ""));
      var head = el("div", "vad-card-head");
      var who = el("div", "vad-who");
      who.appendChild(el("strong", "vad-name", (f.kind || "Geri bildirim") + " · " + (f.area || "Genel")));
      who.appendChild(el("span", "vad-code", (f.sender_label || "Kullanıcı") + (f.account_type === "doctor" ? " · doktor" : f.account_type === "patient" ? " · hasta" : "") + " · " + fmtDate(f.created_at, true)));
      head.appendChild(who);
      var st = FB_STATUS[f.status] || FB_STATUS.read;
      var stb = el("span", "vad-tag", st[0]); if (st[1]) stb.setAttribute("data-tone", st[1]); head.appendChild(stb);
      li.appendChild(head);
      li.appendChild(el("p", "vad-fb-msg", f.message || ""));
      var meta = el("div", "vad-actions");
      if (f.rating) { var r = el("span", "vad-tag", "Kolaylık " + f.rating + "/5"); if (f.rating <= 2) r.setAttribute("data-tone", "no"); meta.appendChild(r); }
      if (f.app_version) meta.appendChild(el("span", "vad-tag", "Sürüm " + f.app_version));
      li.appendChild(meta);
      var acts = el("div", "vad-actions");
      var act = function (label, val, cls) { var b = el("button", "vad-btn" + (cls ? " " + cls : ""), label); b.type = "button"; b.setAttribute("data-admin-fb", f.id + "|" + val); acts.appendChild(b); };
      if (f.status === "new") act("Okundu", "read");
      if (f.status !== "done") act("Çözüldü", "done", "vad-btn-ok"); else act("Yeniden aç", "read");
      var armed = armedFeedback === f.id;
      act(armed ? "Silmeyi onayla" : "Sil", "delete", "vad-btn-off" + (armed ? " is-armed" : ""));
      li.appendChild(acts);
      ul.appendChild(li);
    });
  }
  /* ---------------- Uygulama hataları (supabase/migrations/20261129160000_hata_kaydi.sql) ----------------
     Hata metni kullanıcının cihazından gelir: YALNIZ textContent. */
  var ERR_STATUS = { open: ["Açık", "no"], fixed: ["Düzeltildi", "ok"], ignored: ["Yoksayıldı", null] };
  function renderErrors() {
    var ul = $("vadErrorList"), badge = $("vadTabBadgeErrors");
    var open = appErrors.filter(function (x) { return x.status === "open"; }).length;
    if (badge) { badge.textContent = open ? String(open) : ""; show(badge, open > 0); }
    Array.prototype.forEach.call(document.querySelectorAll("[data-admin-errfilter]"), function (b) {
      var on = b.getAttribute("data-admin-errfilter") === errFilter; b.classList.toggle("is-on", on); b.setAttribute("aria-pressed", on ? "true" : "false");
    });
    if (!ul) return;
    ul.textContent = "";
    var list = appErrors.filter(function (x) { return errFilter === "all" || x.status === "open"; });
    if (!list.length) { ul.appendChild(el("li", "vad-empty", errFilter === "all" ? "Henüz hata kaydı yok." : "Açık hata yok.")); return; }
    list.forEach(function (x) {
      var li = el("li", "vad-card vad-err" + (x.status === "open" ? " is-open" : ""));
      var head = el("div", "vad-card-head");
      var who = el("div", "vad-who");
      who.appendChild(el("strong", "vad-name vad-err-msg", x.message || "—"));
      who.appendChild(el("span", "vad-code", (x.source || "kaynak bilinmiyor") + (x.kind === "rejection" ? " · Promise" : "")));
      head.appendChild(who);
      var st = ERR_STATUS[x.status] || ERR_STATUS.open;
      var stb = el("span", "vad-tag", st[0]); if (st[1]) stb.setAttribute("data-tone", st[1]); head.appendChild(stb);
      li.appendChild(head);
      var tags = el("div", "vad-actions");
      var tag = function (t, tone) { var s = el("span", "vad-tag", t); if (tone) s.setAttribute("data-tone", tone); tags.appendChild(s); };
      tag(x.count + " kez · " + (x.people || 0) + " kişi");
      if (x.reopened) tag("Düzeltildikten sonra yeniden görüldü", "wait");
      if (x.last_device) tag(x.last_device);
      if (x.last_page) tag("Ekran: " + x.last_page);
      if (x.app_version) tag("Sürüm " + x.app_version);
      li.appendChild(tags);
      li.appendChild(el("p", "vad-err-time", "İlk: " + fmtDate(x.first_at, true) + " · Son: " + fmtDate(x.last_at, true)));
      if (x.stack) { var d = el("details", "vad-err-stack"); d.appendChild(el("summary", null, "Yığın izi")); d.appendChild(el("pre", null, x.stack)); li.appendChild(d); }
      var acts = el("div", "vad-actions");
      var act = function (label, val, cls) { var b = el("button", "vad-btn" + (cls ? " " + cls : ""), label); b.type = "button"; b.setAttribute("data-admin-err", x.id + "|" + val); acts.appendChild(b); };
      if (x.status === "open") { act("Düzeltildi", "fixed", "vad-btn-ok"); act("Yoksay", "ignored"); } else act("Yeniden aç", "open");
      li.appendChild(acts);
      ul.appendChild(li);
    });
  }
  async function errorAction(spec) {
    var i = spec.lastIndexOf("|"), id = spec.slice(0, i), val = spec.slice(i + 1);
    try {
      var c = await VitaCloud.getClient();
      var r = await c.rpc("admin_errors_set_status", { p_id: id, p_status: val });
      var ok = r && r.data === true;
      if (ok) appErrors.forEach(function (x) { if (x.id === id) { x.status = val; if (val !== "open") x.reopened = false; } });
      setMsg("vadErrorMsg", ok ? (val === "fixed" ? "Düzeltildi olarak işaretlendi; yeniden görülürse açılır." : "Güncellendi.") : "İşlem yapılamadı.", ok ? "ok" : "error");
    } catch (_) { setMsg("vadErrorMsg", "İşlem yapılamadı. İnternet bağlantınızı kontrol edin.", "error"); }
    renderErrors(); renderOverview();
  }

  async function feedbackAction(spec) {
    var i = spec.lastIndexOf("|"), id = spec.slice(0, i), val = spec.slice(i + 1);
    if (val === "delete" && armedFeedback !== id) { armedFeedback = id; renderFeedback(); setTimeout(function () { if (armedFeedback === id) { armedFeedback = null; renderFeedback(); } }, 4000); return; }
    armedFeedback = null;
    try {
      var c = await VitaCloud.getClient();
      var r = val === "delete" ? await c.rpc("admin_feedback_delete", { p_id: id }) : await c.rpc("admin_feedback_set_status", { p_id: id, p_status: val });
      var ok = r && r.data === true;
      if (ok && val !== "delete") feedback.forEach(function (f) { if (f.id === id) f.status = val; });
      if (ok && val === "delete") feedback = feedback.filter(function (f) { return f.id !== id; });
      setMsg("vadFeedbackMsg", ok ? (val === "delete" ? "Geri bildirim silindi; işlem kaydına yazıldı." : "Güncellendi.") : "İşlem yapılamadı (başka bir yönetici değiştirmiş olabilir).", ok ? "ok" : "error");
    } catch (_) { setMsg("vadFeedbackMsg", "İşlem yapılamadı. İnternet bağlantınızı kontrol edin.", "error"); }
    renderFeedback(); renderOverview();
    if (val === "delete") load(true);
  }

  /* ---------------- Paylaşımlı barkodlar (supabase/migrations/20261129100000_paylasimli_barkod.sql) ---------------- */
  function renderBarcodes() {
    var ul = $("vadBarcodeList"), badge = $("vadTabBadgeBarcodes");
    if (badge) { badge.textContent = flags.length ? String(flags.length) : ""; show(badge, flags.length > 0); }
    if (!ul) return;
    ul.textContent = "";
    if (!flags.length) { ul.appendChild(el("li", "vad-empty", "Denetim bekleyen barkod önerisi yok.")); return; }
    flags.forEach(function (f) {
      var li = el("li", "vad-card");
      var head = el("div", "vad-card-head");
      var who = el("div", "vad-who");
      who.appendChild(el("strong", "vad-name", f.urun_adi || "—"));
      who.appendChild(el("span", "vad-code", "Barkod " + f.barcode + " · son öneri " + fmtDate(f.last_at, true)));
      head.appendChild(who);
      li.appendChild(head);
      var tags = el("div", "vad-actions");
      var tag = function (text, tone) { var s = el("span", "vad-tag", text); if (tone) s.setAttribute("data-tone", tone); tags.appendChild(s); };
      if (f.ai_verified) tag("Yapay zekâ teyitli", "ok");
      tag(f.users + " kullanıcı");
      if (f.confirms) tag(f.confirms + " onay", "ok");
      if (f.wrongs) tag(f.wrongs + " \"yanlış\" bildirimi", "no");
      if (f.variants > 1) tag("Çelişki: bu barkoda " + f.variants + " farklı ad", "wait");
      li.appendChild(tags);
      var key = f.barcode + "|" + f.name_key;
      var acts = el("div", "vad-actions");
      var b = el("button", "vad-btn vad-btn-off" + (armedBarcode === key ? " is-armed" : ""), armedBarcode === key ? "Kaldırmayı onayla" : "Öneriyi kaldır");
      b.type = "button"; b.setAttribute("data-admin-barcode", key);
      acts.appendChild(b); li.appendChild(acts);
      ul.appendChild(li);
    });
  }
  async function removeBarcode(key) {
    if (armedBarcode !== key) { armedBarcode = key; renderBarcodes(); setTimeout(function () { if (armedBarcode === key) { armedBarcode = null; renderBarcodes(); } }, 4000); return; }
    armedBarcode = null;
    var parts = key.split("|");
    try {
      var c = await VitaCloud.getClient();
      var r = await c.rpc("admin_barcode_remove", { p_barcode: parts[0], p_name_key: parts.slice(1).join("|") });
      setMsg("vadBarcodeMsg", r && r.data === true ? "Öneri kaldırıldı; işlem kaydına yazıldı." : "Öneri kaldırılamadı (başka bir yönetici kaldırmış olabilir).", r && r.data === true ? "ok" : "error");
    } catch (_) { setMsg("vadBarcodeMsg", "Öneri kaldırılamadı. İnternet bağlantınızı kontrol edin.", "error"); }
    await load(true);
  }
  function renderAudit(rows) {
    var ul = $("vadAuditList"); if (!ul) return;
    ul.textContent = "";
    if (!rows.length) { ul.appendChild(el("li", "vad-empty", "Henüz işlem yok.")); return; }
    rows.forEach(function (a) {
      var li = el("li", "vad-audit-row");
      li.setAttribute("data-action", a.action);
      li.appendChild(el("span", "vad-audit-time", fmtDate(a.at, true)));
      li.appendChild(el("span", null, (a.admin_label || "Yönetici") + (ACTION_TEXT[a.action] || " işlem: ") + (a.target_label || "—")));
      if (a.note) li.appendChild(el("span", "vad-audit-note", "Gerekçe: " + a.note));
      ul.appendChild(li);
    });
  }

  /* ---------------- Olaylar ---------------- */
  document.addEventListener("click", function (e) {
    var t = e.target && e.target.closest ? e.target : null; if (!t) return;
    var tb = t.closest("[data-admin-tab]"); if (tb) { setTab(tb.getAttribute("data-admin-tab")); return; }
    var gt = t.closest("[data-admin-goto]"); if (gt) { setTab(gt.getAttribute("data-admin-goto")); return; }
    var f = t.closest("[data-admin-filter]"); if (f) { filter = f.getAttribute("data-admin-filter"); armed = null; renderDoctors(); return; }
    var uf = t.closest("[data-admin-ufilter]"); if (uf) { ufilter = uf.getAttribute("data-admin-ufilter"); renderUsers(); return; }
    var a = t.closest("[data-admin-act]");
    if (a) { if (window.SoundEffects) try { SoundEffects.playClick(); } catch (_) {} act(a.getAttribute("data-admin-target"), a.getAttribute("data-admin-act") === "verify"); return; }
    var del = t.closest("[data-admin-delete]"); if (del) { deleting = del.getAttribute("data-admin-delete"); setMsg("vadUserMsg", ""); renderUsers(); return; }
    var go = t.closest("[data-admin-delete-go]"); if (go) { deleteUser(go.getAttribute("data-admin-delete-go")); return; }
    if (t.closest("[data-admin-delete-cancel]")) { deleting = null; renderUsers(); return; }
    var bc = t.closest("[data-admin-barcode]"); if (bc) { removeBarcode(bc.getAttribute("data-admin-barcode")); return; }
    var fb = t.closest("[data-admin-fb]"); if (fb) { feedbackAction(fb.getAttribute("data-admin-fb")); return; }
    var er = t.closest("[data-admin-err]"); if (er) { errorAction(er.getAttribute("data-admin-err")); return; }
    var ef = t.closest("[data-admin-errfilter]"); if (ef) { errFilter = ef.getAttribute("data-admin-errfilter"); renderErrors(); return; }
    var ff = t.closest("[data-admin-fbfilter]"); if (ff) { fbFilter = ff.getAttribute("data-admin-fbfilter"); armedFeedback = null; renderFeedback(); return; }
    if (t.closest("#vadRefreshBtn")) { load(false); }
  });
  document.addEventListener("input", function (e) {
    var id = e.target && e.target.id;
    if (id === "vadSearch") { query = lower(e.target.value.trim()); renderDoctors(); }
    else if (id === "vadUserSearch") { uquery = lower(e.target.value.trim()); deleting = null; renderUsers(); }
    else if (id === "vadDeleteConfirm") {
      var ok = e.target.value.trim().toLowerCase().replace(/^@/, "") === e.target.getAttribute("data-expected");
      var go = $("vadDeleteGo"); if (go) go.disabled = !ok;
    }
  });
  document.addEventListener("vita:cloud-profile", updateChrome);
  document.addEventListener("vita:cloud-session", updateChrome);

  function watchView() {
    var view = $("view-admin"); if (!view || !window.MutationObserver) return;
    var wasHidden = view.classList.contains("hidden");
    new MutationObserver(function () {
      var hidden = view.classList.contains("hidden");
      if (wasHidden && !hidden) { updateChrome(); load(false); }
      if (!wasHidden && hidden) { deleting = null; armed = null; }
      wasHidden = hidden;
    }).observe(view, { attributes: true, attributeFilter: ["class"] });
  }
  function boot() { watchView(); updateChrome(); setTab(tab); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();

  window.VitaAdmin = { updateChrome: updateChrome, refresh: load, isAdmin: isAdmin, setTab: setTab };
})();

/* VitaTakip — Bildirim merkezi (uygulama açıkken / sekme canlıyken). Bulut hesabında:
   - HASTA: doktordan erişim isteği, yeni doktor notu, doktor yanıtı (verileri js/doktorum.js refresh() verir)
   - DOKTOR: hastadan yanıt ve hastanın "doktora notlar"ını güncellemesi (hasta listesinde ve menüde "yeni" rozeti),
     hastanın isteği kabul etmesi, hesabın onaylanması
   - YÖNETİCİ: onay bekleyen doktor (menüde rozet; Yönetici ekranı açıkken kendiliğinden yenilenir)
   Her olay bir kez bildirilir: uygulama içi bildirim kutusu + (Bildirimler açık ve izin verilmişse) telefonun bildirim
   çubuğuna sistem bildirimi. Gösterilenler hesap başına cihazda hatırlanır (vita_notify_*); hesabın bu cihazdaki İLK
   kontrolünde eski kayıtlar sessizce "görüldü" sayılır (bildirim yağmuru olmaz; rozetler yine gösterir).
   Uygulama kapalıyken bildirim sunucudan push ile gelir (supabase/functions/bildirim-gonder). Metinler textContent. */
(function () {
  "use strict";
  var POLL_MS = 60000;
  var drUnread = {};         // doktor: hasta id → okunmamış yanıt sayısı
  var drNote = {};           // doktor: hasta id → "doktora notlar" değişti (hasta açılınca kalkar)
  var running = false;

  function $(id) { return document.getElementById(id); }
  function uid() { var id = typeof activeUserId !== "undefined" ? activeUserId : null; return window.VitaCloud && VitaCloud.isCloudUserId(id) ? id : null; }
  function profile(u) { return u && VitaCloud.cachedProfile ? VitaCloud.cachedProfile(u) : null; }
  function getJ(k, fb) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : fb; } catch (_) { return fb; } }
  function setJ(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) {} }
  function hashText(s) { var h = 2166136261; s = String(s || ""); for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36) + "." + s.length; }
  function excerpt(s) { s = String(s || "").replace(/\s+/g, " ").trim(); return s.length > 90 ? s.slice(0, 88) + "…" : s; }

  /* Bildir: uygulama içi kutu + sistem bildirimi (izin ve tercih açıksa) */
  function notify(title, body, tag, view) {
    if (typeof showToast === "function") showToast(title, body, "info");
    var on = typeof isNotificationEnabled === "function" && isNotificationEnabled() && typeof isNotificationPermissionGranted === "function" && isNotificationPermissionGranted();
    if (on && typeof window.vitaShowNotification === "function") window.vitaShowNotification(title, body, tag, view ? "./#" + view : undefined);
  }
  /* Yeni olaylar: daha önce bildirilmemiş kimlikler. İlk kontrolde hepsi sessizce işaretlenir. */
  function fresh(u, items) {
    var k = "vita_notify_ids_" + u, rec = getJ(k, null), first = !rec;
    rec = rec || { ids: [] };
    var known = {}; rec.ids.forEach(function (i) { known[i] = true; });
    var out = items.filter(function (it) { return !known[it.id]; });
    if (out.length) { rec.ids = rec.ids.concat(out.map(function (it) { return it.id; })).slice(-400); setJ(k, rec); }
    else if (first) setJ(k, rec);
    return first ? [] : out;
  }
  function announce(list, summaryTitle, tag, view) {
    if (!list.length) return;
    if (list.length === 1) notify(list[0].title, list[0].body, tag, view);
    else notify(summaryTitle.replace("{n}", list.length), list.slice(0, 3).map(function (x) { return x.title; }).join(" · "), tag, view);
  }
  function navBadge(host, n) {
    if (!host) return;
    var b = host.querySelector(".vt-nav-badge");
    if (!n) { if (b) b.remove(); return; }
    if (!b) { b = document.createElement("span"); b.className = "vt-nav-badge"; host.appendChild(b); }
    b.textContent = n > 9 ? "9+" : String(n);
    b.setAttribute("aria-label", n + " yeni");
  }

  /* ---------------- HASTA (js/doktorum.js refresh sonrası çağrılır) ---------------- */
  function patient(u, requests, notes, replies) {
    if (!u || u !== uid()) return;
    var items = [];
    requests.forEach(function (r) { items.push({ id: "r" + r.id, title: "Erişim isteği", body: (r.doctor_label || "Bir doktor") + " kayıtlarınızı görmek için izin istiyor. Rapor > Doktorum'dan yanıtlayabilirsiniz." }); });
    notes.forEach(function (n) { items.push({ id: "n" + n.id, title: "Doktorunuzdan yeni not", body: (n.doctor_label || "Doktorunuz") + ": " + excerpt(n.body) }); });
    replies.filter(function (r) { return r.author_role === "doctor"; }).forEach(function (r) { items.push({ id: "y" + r.id, title: "Doktorunuz yanıt verdi", body: excerpt(r.body) }); });
    announce(fresh(u, items), "Doktorunuzdan {n} yeni bildirim", "vita-doctor", "view-report");
  }

  /* ---------------- DOKTOR ---------------- */
  function drSeenKey(u) { return "vita_notify_drseen_" + u; }
  function decorateDoctor() {
    var total = 0;
    Object.keys(drUnread).forEach(function (k) { total += drUnread[k] || 0; });
    Object.keys(drNote).forEach(function (k) { if (drNote[k]) total += 1; });
    navBadge($("drawer-nav-view-doctor"), total);
    Array.prototype.forEach.call(document.querySelectorAll("#vdpPatientList [data-patient-id]"), function (btn) {
      var pid = btn.getAttribute("data-patient-id"), n = drUnread[pid] || 0, note = Boolean(drNote[pid]), b = btn.querySelector(".vdp-unread");
      if (!n && !note) { if (b) b.remove(); return; }
      if (!b) { b = document.createElement("span"); b.className = "vdp-unread"; var chev = btn.querySelector(".fa-chevron-right"); btn.insertBefore(b, chev || null); }
      b.textContent = [n ? (n === 1 ? "1 yeni yanıt" : n + " yeni yanıt") : "", note ? "yeni not" : ""].filter(Boolean).join(" · ");
    });
  }
  function doctorSeen(pid) {
    var u = uid(); if (!u || !pid) return;
    var seen = getJ(drSeenKey(u), {}); seen[pid] = new Date().toISOString(); setJ(drSeenKey(u), seen);
    var nk = "vita_notify_drnoteunread_" + u, nu = getJ(nk, {}); if (nu[pid]) { delete nu[pid]; setJ(nk, nu); }
    drUnread[pid] = 0; drNote[pid] = false; decorateDoctor();
  }
  /* Hesap onayı: profil olayında önceki durumla karşılaştırılır (onaysız → onaylı) */
  function doctorVerified(u, p) {
    if (!p || p.account_type !== "doctor") return;
    var k = "vita_notify_verified_" + u, prev = getJ(k, null), now = Boolean(p.doctor_verified);
    if (prev === false && now) notify("Hesabınız onaylandı", "Doktor hesabınız yönetici tarafından onaylandı. Artık hastalar size erişim izni verebilir, siz de hasta davet edebilirsiniz.", "vita-verified", "view-doctor");
    if (prev !== now) setJ(k, now);
  }
  async function doctorTick(u, c) {
    var res = await Promise.all([
      c.from("access_requests").select("id, requested_as, status, created_at, responded_at").eq("doctor_id", u),
      c.from("doctor_notes").select("id, patient_id, created_at").eq("doctor_id", u).order("created_at", { ascending: false }).limit(200),
      c.rpc("my_patients")
    ]);
    if (uid() !== u) return;
    var items = [];
    ((res[0] && res[0].data) || []).filter(function (r) { return r.status === "accepted"; }).forEach(function (r) {
      items.push({ id: "a" + r.id, title: "Hasta isteğinizi kabul etti", body: (r.requested_as || "Hasta") + " kayıtlarını görmenize izin verdi; Hastalarım listesinde." });
    });
    var notes = (res[1] && res[1].data) || [], names = {};
    ((res[2] && res[2].data) || []).forEach(function (pt) { names[pt.patient_id] = pt.full_name; });
    var replies = [];
    if (notes.length) {
      var rr = await c.from("note_replies").select("id, note_id, author_role, body, created_at").in("note_id", notes.map(function (n) { return n.id; })).order("created_at", { ascending: true });
      replies = ((rr && rr.data) || []).filter(function (r) { return r.author_role === "patient"; });
      if (uid() !== u) return;
    }
    var noteOf = {}; notes.forEach(function (n) { noteOf[n.id] = n; });
    var seen = getJ(drSeenKey(u), null);
    if (!seen) { seen = {}; Object.keys(names).forEach(function (pid) { seen[pid] = new Date().toISOString(); }); setJ(drSeenKey(u), seen); }
    drUnread = {};
    replies.forEach(function (r) {
      var n = noteOf[r.note_id]; if (!n) return;
      var pid = n.patient_id;
      if (!seen[pid] || String(r.created_at) > seen[pid]) drUnread[pid] = (drUnread[pid] || 0) + 1;
      items.push({ id: "p" + r.id, title: "Hastanızdan yanıt: " + (names[pid] || "Hasta"), body: excerpt(r.body) });
    });
    // Hastanın "doktora notlar"ı: içerik değiştiyse (eşitleme aynı metni yeniden yazdıysa değil) "yeni not"
    var pids = Object.keys(names);
    if (pids.length) {
      var nr = await c.from("user_stores").select("user_id, data, updated_at").eq("store", "notes").in("user_id", pids);
      if (uid() !== u) return;
      var hk = "vita_notify_drnotes_" + u, nk = "vita_notify_drnoteunread_" + u;
      var hashes = getJ(hk, null), firstRun = !hashes, unreadNotes = getJ(nk, {});
      hashes = hashes || {};
      ((nr && nr.data) || []).forEach(function (r) {
        var d = r.data || {}, text = typeof d.t === "string" ? d.t : typeof d.v === "string" ? d.v : "";
        var h = hashText(text.trim());
        if (firstRun) { hashes[r.user_id] = h; return; } // bu cihazdaki ilk kontrol: var olan notlar sessizce "görüldü"
        if (hashes[r.user_id] !== h) {
          hashes[r.user_id] = h;
          if (text.trim()) {
            unreadNotes[r.user_id] = true;
            items.push({ id: "o" + r.user_id + ":" + h, title: "Hastanızdan yeni not: " + (names[r.user_id] || "Hasta"), body: "Doktora notlarını güncelledi. Görmek için hastayı açın." });
          }
        }
      });
      setJ(hk, hashes); setJ(nk, unreadNotes);
      drNote = {}; Object.keys(unreadNotes).forEach(function (k) { if (names[k]) drNote[k] = true; });
    }
    decorateDoctor();
    var list = fresh(u, items);
    announce(list, "{n} yeni bildirim (hastalarınız)", "vita-doctor", "view-doctor");
    if (list.some(function (x) { return x.id.charAt(0) === "a"; }) && window.VitaDoctorPanel) VitaDoctorPanel.refresh();
  }

  /* ---------------- YÖNETİCİ ---------------- */
  async function adminTick(u, c) {
    var r = await c.rpc("admin_stats");
    if (uid() !== u || !r || r.error || !r.data) return;
    var n = Number(r.data.doctors_pending) || 0, k = "vita_notify_adminpending_" + u, prev = getJ(k, null);
    var fb = Number(r.data.feedback_new) || 0, kf = "vita_notify_adminfeedback_" + u, prevF = getJ(kf, null);
    navBadge($("drawer-nav-view-admin"), n + fb + (Number(r.data.errors_open) || 0));
    if (n > 0 && (prev === null || n > prev)) notify(n === 1 ? "1 doktor onay bekliyor" : n + " doktor onay bekliyor", "Kimliğini doğrulayıp Yönetici > Doktorlar'dan onaylayın.", "vita-admin-doctors", "view-admin");
    if (prev !== n) setJ(k, n);
    if (fb > 0 && (prevF === null || fb > prevF)) notify(fb === 1 ? "1 yeni geri bildirim" : fb + " yeni geri bildirim", "Yönetici > Geri bildirimler'den okuyabilirsiniz.", "vita-admin-feedback", "view-admin");
    if (prevF !== fb) setJ(kf, fb);
    var v = $("view-admin");
    if (v && !v.classList.contains("hidden") && window.VitaAdmin && typeof VitaAdmin.refresh === "function") VitaAdmin.refresh(true); // ekran açıkken kendiliğinden yenilenir
  }

  async function tick() {
    var u = uid();
    if (!u || running || !navigator.onLine || document.visibilityState !== "visible") return;
    var p = profile(u); if (!p) return;
    running = true;
    try {
      var c = await VitaCloud.getClient();
      if (p.account_type === "doctor") await doctorTick(u, c);
      if (p.is_admin === true) await adminTick(u, c);
    } catch (_) { /* ağ hatası: sonraki turda */ }
    finally { running = false; }
  }
  function clearBadges() { drUnread = {}; drNote = {}; navBadge($("drawer-nav-view-doctor"), 0); navBadge($("drawer-nav-view-admin"), 0); }

  document.addEventListener("vita:cloud-session", function () { clearBadges(); setTimeout(tick, 300); });
  document.addEventListener("vita:cloud-profile", function (e) {
    var d = e && e.detail; if (d && d.userId === uid()) doctorVerified(d.userId, d.profile);
    setTimeout(tick, 300);
  });
  document.addEventListener("visibilitychange", function () { if (document.visibilityState === "visible") tick(); });
  window.addEventListener("online", tick);
  setInterval(tick, POLL_MS);

  window.VitaNotify = { patient: patient, doctorSeen: doctorSeen, decorateDoctor: decorateDoctor, tick: tick, notify: notify, doctorUnread: function (pid) { return drUnread[pid] || 0; } };
})();

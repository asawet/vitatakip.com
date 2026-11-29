/* VitaTakip — uygulama KAPALIYKEN bildirim: Web Push aboneliği (VitaPush). Yalnız bulut hesabında.
   - Bildirimler açık + izin verilmiş + tarayıcı push destekliyorsa: cihaz push servisine abone olur
     (VAPID açık anahtarı supabase/functions/bildirim-gonder "key"), aboneliği push_subscribe ile kaydeder (saat dilimiyle).
   - Bildirimler kapatılınca ya da çıkış yapılınca abonelik bu cihazda iptal edilir (sunucu kaydı push_unsubscribe;
     oturum kapanmışsa push servisi 410 döner ve sunucu kaydı kendiliğinden siler).
   - Sunucu gönderir: ilaç / takviye saatleri (her dakika), doktor notu / yanıtı, erişim isteği, kabul, onay, yönetici.
   - iPhone: push yalnız ana ekrana eklenmiş uygulamada çalışır (iOS 16.4+); Safari sekmesinde abonelik açılmaz.
   Servis çalışanındaki "push" olayı: service-worker.js. */
(function () {
  "use strict";
  var KEY_CACHE = "vita_push_vapid_key";
  var syncedFor = "";

  function uid() { var id = typeof activeUserId !== "undefined" ? activeUserId : null; return window.VitaCloud && VitaCloud.isCloudUserId(id) ? id : null; }
  function supported() { return "serviceWorker" in navigator && "PushManager" in window && "Notification" in window; }
  function wanted() { return typeof isNotificationEnabled === "function" && isNotificationEnabled() && typeof isNotificationPermissionGranted === "function" && isNotificationPermissionGranted(); }
  function isIos() { return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1); }
  function standalone() { return (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) || navigator.standalone === true; }
  function keyBytes(b64) {
    var t = b64.replace(/-/g, "+").replace(/_/g, "/"), p = t + "===".slice((t.length + 3) % 4), bin = atob(p), out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return out;
  }
  function b64(buf) { var b = new Uint8Array(buf), s = ""; for (var i = 0; i < b.length; i++) s += String.fromCharCode(b[i]); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); }
  function sameKey(sub, key) {
    try { var k = sub.options && sub.options.applicationServerKey; return !k || b64(k) === key; } catch (_) { return true; }
  }
  async function publicKey(c) {
    try { var cached = localStorage.getItem(KEY_CACHE); if (cached) return cached; } catch (_) {}
    var r = await c.functions.invoke("bildirim-gonder", { body: { kind: "key" } });
    var k = r && r.data && r.data.publicKey;
    if (!k) throw new Error("push_key");
    try { localStorage.setItem(KEY_CACHE, k); } catch (_) {}
    return k;
  }
  async function registration() {
    var reg = await navigator.serviceWorker.getRegistration();
    if (!reg || !reg.pushManager) { reg = await Promise.race([navigator.serviceWorker.ready, new Promise(function (r) { setTimeout(function () { r(null); }, 4000); })]); }
    return reg && reg.pushManager ? reg : null;
  }

  /* Aboneliği aç / güncelle. Dönüş: "ok" | "unsupported" | "ios-install" | "off" | "error".
     Aynı anda iki çağrı (ör. tercih açılırken + oturum olayı) iki ayrı abonelik açmasın: çağrılar sıraya girer. */
  var queue = Promise.resolve();
  function sync(force) { var run = queue.then(function () { return syncNow(force); }); queue = run.catch(function () {}); return run; }
  async function syncNow(force) {
    var u = uid();
    if (!u || !navigator.onLine) return "off";
    if (!supported()) return isIos() && !standalone() ? "ios-install" : "unsupported";
    if (!wanted()) return "off";
    if (!force && syncedFor === u) return "ok";
    try {
      var c = await VitaCloud.getClient(), key = await publicKey(c), reg = await registration();
      if (!reg) return "unsupported";
      var sub = await reg.pushManager.getSubscription();
      if (sub && !sameKey(sub, key)) { try { await sub.unsubscribe(); } catch (_) {} sub = null; }
      if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) });
      var j = sub.toJSON ? sub.toJSON() : {};
      var tz = ""; try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ""; } catch (_) {}
      var r = await c.rpc("push_subscribe", { p_endpoint: sub.endpoint, p_p256dh: (j.keys || {}).p256dh || b64(sub.getKey("p256dh")), p_auth: (j.keys || {}).auth || b64(sub.getKey("auth")), p_tz: tz, p_reminders: true });
      if (r && r.error) throw r.error;
      if (uid() === u) syncedFor = u;
      return "ok";
    } catch (e) {
      syncedFor = "";
      return isIos() && !standalone() ? "ios-install" : "error";
    }
  }
  /* Bu cihazda aboneliği kapat (bildirimler kapatıldı / çıkış) */
  async function off() {
    syncedFor = "";
    if (!supported()) return;
    try {
      var reg = await navigator.serviceWorker.getRegistration(); if (!reg || !reg.pushManager) return;
      var sub = await reg.pushManager.getSubscription(); if (!sub) return;
      if (uid()) { try { var c = await VitaCloud.getClient(); await c.rpc("push_unsubscribe", { p_endpoint: sub.endpoint }); } catch (_) {} }
      await sub.unsubscribe();
    } catch (_) {}
  }
  /* Kendi cihazlarına deneme bildirimi (sunucudan) */
  async function test() {
    var st = await sync(true);
    if (st !== "ok") return { ok: false, reason: st };
    try {
      var c = await VitaCloud.getClient();
      var r = await c.functions.invoke("bildirim-gonder", { body: { kind: "test" } });
      return (r && r.data) || { ok: false, reason: "error" };
    } catch (_) { return { ok: false, reason: "error" }; }
  }

  function updateHint() {
    var el = document.getElementById("settingsPushHint"); if (!el) return;
    var t;
    if (!uid()) t = "Uygulama kapalıyken bildirim için bulut hesabıyla giriş yapın.";
    else if (!supported()) t = isIos() && !standalone() ? "iPhone'da uygulama kapalıyken bildirim için Safari'de Paylaş > Ana Ekrana Ekle ile uygulamayı yükleyin ve oradan açın." : "Bu tarayıcı uygulama kapalıyken bildirimi desteklemiyor.";
    else if (!wanted()) t = "Bildirimleri açınca ilaç saatleri ve doktor mesajları uygulama kapalıyken de gelir.";
    else t = "Açık: ilaç / takviye saatleri ve doktor mesajları uygulama kapalıyken de bu cihaza gelir.";
    el.textContent = t;
  }

  /* Bildirim tercihi değişince: aç → abone ol, kapat → aboneliği iptal et */
  function hookToggle() {
    if (typeof window.toggleBrowserNotifications !== "function" || window.toggleBrowserNotifications.__push) return;
    var orig = window.toggleBrowserNotifications;
    var wrapped = async function () {
      var r = await orig.apply(this, arguments);
      if (wanted()) sync(true); else off();
      updateHint();
      return r;
    };
    wrapped.__push = true;
    window.toggleBrowserNotifications = wrapped;
    try { toggleBrowserNotifications = wrapped; } catch (_) { /* yalnız window üzerinde */ }
  }
  function hookLogout() {
    if (!window.VitaAuthUI || typeof VitaAuthUI.onLogout !== "function" || VitaAuthUI.onLogout.__push) return;
    var orig = VitaAuthUI.onLogout;
    var wrapped = function () { off(); return orig.apply(this, arguments); }; // ortak cihazda önceki hesabın bildirimi gelmez
    wrapped.__push = true;
    VitaAuthUI.onLogout = wrapped;
  }
  function init() {
    hookToggle(); hookLogout(); updateHint();
    var btn = document.getElementById("settingsPushTestBtn");
    if (btn && !btn.__push) {
      btn.__push = true;
      btn.addEventListener("click", async function () {
        btn.disabled = true;
        var r = await test();
        btn.disabled = false;
        var msg = r.ok ? (r.sent ? "Deneme bildirimi gönderildi; birkaç saniye içinde gelmeli. Uygulamayı kapatıp yeniden deneyebilirsiniz." : "Bu cihazın aboneliği bulunamadı; bildirimleri kapatıp yeniden açın.")
          : r.reason === "rate_limit" ? "Bugünkü deneme sınırına ulaşıldı (10)." : r.reason === "off" ? "Önce bildirimleri açın (bulut hesabında)." : r.reason === "ios-install" ? "iPhone'da önce uygulamayı ana ekrana ekleyin." : r.reason === "unsupported" ? "Bu tarayıcı uygulama kapalıyken bildirimi desteklemiyor." : "Deneme bildirimi gönderilemedi. İnternet bağlantısını kontrol edin.";
        if (typeof showToast === "function") showToast("Bildirim denemesi", msg, r.ok && r.sent ? "success" : "warning");
      });
    }
  }
  document.addEventListener("vita:cloud-session", function () { syncedFor = ""; init(); setTimeout(function () { sync(); updateHint(); }, 800); });
  window.addEventListener("online", function () { sync(); });
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", function () { init(); setTimeout(sync, 2500); });
  else { init(); setTimeout(sync, 2500); }

  window.VitaPush = { sync: sync, off: off, test: test, supported: supported, updateHint: updateHint };
})();

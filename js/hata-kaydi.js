/* VitaTakip — istemci hata kaydı (VitaErrorLog). Kullanıcının cihazında oluşan JavaScript hatalarını toplar ve
   public.error_report ile sunucuya gönderir; Yönetici Paneli > Hatalar'da gruplanmış görünür
   (supabase/migrations/20261129160000_hata_kaydi.sql). Erken pakette (app.0.js) yüklenir: açılıştaki hatalar da yakalanır.
   - Yakalanan: sayfa hataları (window "error"), yakalanmamış Promise hataları, bizim betik / stil dosyamızın yüklenememesi.
   - Elenen gürültü: tarayıcı eklentileri, kaynağı belirsiz "Script error.", ResizeObserver uyarısı, çevrimdışı / ağ
     kesintisi kaynaklı hatalar (bunlar uygulama hatası değil).
   - Gizlilik: hata metni ve yığın izi gönderilmeden e-posta, kimlik (UUID), 6+ haneli sayı (barkod, telefon), uzun anahtar ve
     adres parametreleri maskelenir; sağlık kaydı GÖNDERİLMEZ. Cihaz yalnız "Android 14 · Chrome 131" düzeyinde özetlenir.
   - Aynı hata oturumda birleştirilir (sayı), en fazla 15 sn'de bir toplu gönderilir; gönderilemeyen kuyruk cihazda bekler. */
(function () {
  "use strict";
  var QKEY = "vita_err_queue", CKEY = "vita_err_client", MAX_SESSION = 40, MAX_QUEUE = 20;
  var queue = [], sentThisSession = 0, flushing = false;
  try { var saved = JSON.parse(localStorage.getItem(QKEY) || "[]"); if (Array.isArray(saved)) queue = saved.slice(0, MAX_QUEUE); } catch (_) { queue = []; }

  function persist() { try { if (queue.length) localStorage.setItem(QKEY, JSON.stringify(queue.slice(0, MAX_QUEUE))); else localStorage.removeItem(QKEY); } catch (_) {} }
  function clientId() {
    try {
      var c = localStorage.getItem(CKEY);
      if (!c) { c = Math.random().toString(36).slice(2, 12) + Date.now().toString(36); localStorage.setItem(CKEY, c); }
      return c;
    } catch (_) { return ""; }
  }
  /* Kişisel / tanımlayıcı veriyi maskele */
  function redact(s) {
    return String(s || "")
      .replace(/https?:\/\/[^\s)'"]+/g, function (u) { try { var x = new URL(u); return x.origin === location.origin ? x.pathname.replace(/^\//, "") : x.origin + x.pathname; } catch (_) { return "<adres>"; } })
      .replace(/[^\s@'"<>()]+@[^\s@'"<>()]+\.[a-z]{2,}/gi, "<e-posta>")
      .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, "<id>")
      .replace(/\b[A-Za-z0-9_-]{32,}\b/g, "<anahtar>")
      .replace(/\d{6,}/g, "<sayı>");
  }
  function device() {
    var ua = navigator.userAgent || "", os = "Diğer", br = "";
    var m;
    if ((m = /Android (\d+)/.exec(ua))) os = "Android " + m[1];
    else if ((m = /(iPhone|iPad|iPod).*? OS (\d+)/.exec(ua))) os = "iOS " + m[2];
    else if (/Macintosh/.test(ua)) os = navigator.maxTouchPoints > 1 ? "iPadOS" : "macOS";
    else if (/Windows/.test(ua)) os = "Windows";
    else if (/Linux/.test(ua)) os = "Linux";
    if ((m = /SamsungBrowser\/(\d+)/.exec(ua))) br = "Samsung Internet " + m[1];
    else if ((m = /Edg\/(\d+)/.exec(ua))) br = "Edge " + m[1];
    else if ((m = /(?:Chrome|CriOS)\/(\d+)/.exec(ua))) br = "Chrome " + m[1];
    else if ((m = /(?:Firefox|FxiOS)\/(\d+)/.exec(ua))) br = "Firefox " + m[1];
    else if ((m = /Version\/(\d+).*Safari/.exec(ua))) br = "Safari " + m[1];
    var pwa = false; try { pwa = window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true; } catch (_) {}
    return (os + (br ? " · " + br : "") + (pwa ? " · uygulama" : "")).slice(0, 80);
  }
  function version() { var l = document.querySelector('link[href*="app.css?v="]'); var m = l && /v=([a-z0-9]+)/i.exec(l.getAttribute("href")); return m ? m[1] : ""; }
  function page() { try { if (window.state && state.activeTab) return String(state.activeTab).slice(0, 60); } catch (_) {} return (location.hash || "").slice(1, 60); }
  // Bizim kökenimizden gelen dosya yolu; sayfanın kendisi (index.html içindeki onclick="…" kodları) "index.html" olur
  function ownFile(f) { if (!f) return ""; try { var u = new URL(f, location.href); if (u.origin !== location.origin) return ""; var path = u.pathname.replace(/^\//, ""); return !path || /\/$/.test(path) ? path + "index.html" : path; } catch (_) { return ""; } }
  function cleanStack(st) {
    return redact(String(st || "").split("\n").slice(0, 8).map(function (l) { return l.trim(); }).filter(Boolean).join("\n")).slice(0, 2000);
  }
  /* Yığın izinin ilk bizim dosyamız (js/…) satırı; yoksa sayfa içi kod ("<anonymous>") */
  function sourceFromStack(st) {
    var m = /https?:\/\/[^\s)]+?\/(js\/[^\s):?]+)(?:\?[^\s):]*)?:(\d+):(\d+)/.exec(st || "");
    if (m) return m[1] + ":" + m[2] + ":" + m[3];
    var a = /<anonymous>:(\d+):(\d+)/.exec(st || "");
    return a ? "satır içi kod:" + a[1] + ":" + a[2] : "";
  }
  var NOISE = /ResizeObserver loop|^Script error\.?$|chrome-extension:|moz-extension:|safari-(web-)?extension:|webkit-masked-url/i;
  var NETWORK = /Failed to fetch|NetworkError|Load failed|network error|AbortError|The operation was aborted|timed? ?out|net::ERR/i;

  function add(item) {
    if (!item || !item.message || sentThisSession >= MAX_SESSION) return;
    if (NOISE.test(item.message) || NOISE.test(item.stack || "")) return;
    if (NETWORK.test(item.message) && (!navigator.onLine || item.kind === "rejection")) return;
    item.message = redact(item.message).slice(0, 400);
    item.source = String(item.source || "").slice(0, 200);
    item.page = page();
    var same = queue.find(function (q) { return q.message === item.message && q.source === item.source; });
    if (same) { same.count = Math.min(50, (same.count || 1) + 1); }
    else { item.count = 1; queue.push(item); if (queue.length > MAX_QUEUE) queue.shift(); sentThisSession++; }
    persist();
  }

  window.addEventListener("error", function (e) {
    var t = e && e.target;
    if (t && t !== window && (t.tagName === "SCRIPT" || t.tagName === "LINK")) { // bizim dosyamız yüklenemedi
      var f = ownFile(t.src || t.href);
      if (f && navigator.onLine) add({ kind: "error", message: "Dosya yüklenemedi: " + f, source: f, stack: "" });
      return;
    }
    if (!e || t !== window && t) return;
    var src = ownFile(e.filename);
    if (e.filename && !src) return; // başka kökenden (eklenti, dış betik)
    var stk = e.error && e.error.stack ? String(e.error.stack) : "";
    add({ kind: "error", message: String(e.message || (e.error && e.error.message) || "Bilinmeyen hata"), source: src ? src + ":" + (e.lineno || 0) + ":" + (e.colno || 0) : sourceFromStack(stk), stack: cleanStack(stk) });
  }, true);
  window.addEventListener("unhandledrejection", function (e) {
    var r = e && e.reason;
    var msg = r && typeof r === "object" ? (r.message || r.error_description || r.msg || (r.name ? r.name : "")) : String(r == null ? "" : r);
    if (!msg) { try { msg = JSON.stringify(r).slice(0, 200); } catch (_) { msg = "Promise reddedildi"; } }
    var st = r && r.stack ? String(r.stack) : "";
    add({ kind: "rejection", message: String(msg), source: sourceFromStack(st), stack: cleanStack(st) });
  });

  /* Yalnız canlı site (vitatakip.com.tr) gönderir: yerel geliştirme / testlerdeki bilerek üretilen hatalar gerçek kayda
     karışmasın. Sahte bulutlu testler window.__VITA_ERRLOG_ANY_HOST ile açar (tests/bulut-sahte.mjs). */
  function liveHost() { return /(^|\.)vitatakip\.com\.tr$/i.test(location.hostname) || window.__VITA_ERRLOG_ANY_HOST === true; }
  async function flush() {
    if (flushing || !queue.length || !navigator.onLine || !liveHost() || !window.VitaCloud || typeof VitaCloud.getClient !== "function") return;
    flushing = true;
    var batch = queue.slice(0, 10);
    try {
      var c = await VitaCloud.getClient();
      var r = await c.rpc("error_report", { p_items: batch.map(function (q) { return { kind: q.kind, message: q.message, source: q.source, stack: q.stack, page: q.page, count: q.count }; }), p_device: device(), p_version: version(), p_client: clientId() });
      if (r && !r.error) { queue = queue.slice(batch.length); persist(); }
    } catch (_) { /* sonraki turda */ }
    finally { flushing = false; }
  }
  setInterval(flush, 15000);
  setTimeout(flush, 5000); // önceki oturumdan kalanlar
  document.addEventListener("visibilitychange", function () { if (document.visibilityState === "hidden") flush(); });
  window.addEventListener("online", flush);

  /* Elle bildirmek için: try/catch içinde yakalanıp kullanıcıya gösterilen beklenmedik hatalar */
  function report(err, where) {
    var e = err || {};
    add({ kind: "error", message: String((where ? where + ": " : "") + (e.message || e)), source: where ? String(where).slice(0, 200) : "", stack: cleanStack(e.stack) });
  }
  window.VitaErrorLog = { report: report, flush: flush, pending: function () { return queue.slice(); }, _redact: redact, _device: device };
})();

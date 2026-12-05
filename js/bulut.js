/* VitaTakip — bulut bağlantısı (Supabase). Adım 1: altyapı (arayüz Adım 2'de, eşitleme Adım 3'te).
   - Kütüphane (vendor/supabase/supabase.js, @supabase/supabase-js 2.119.0 UMD) yalnız bulut kullanılınca yüklenir;
     yerel hesap kullananların açılışı değişmez. Servis çalışanı önbelleğinde olduğu için çevrimdışı da yüklenir.
   - Yalnız HERKESE AÇIK (publishable) anahtar burada. Verileri RLS korur: herkes yalnız kendi satırlarını görür
     (supabase/migrations/). Gizli (service_role/secret) anahtar tarayıcıya ASLA konmaz.
   - Oturum: "Beni hatırla" açıksa localStorage, kapalıysa yalnız bu sekme (sessionStorage) — yerel hesaplarla aynı kural.
   - Takma adla kayıt: kullanıcı e-posta görmez; arka planda "<takmaad>@hesap.vitatakip.com.tr" kullanılır.
     Bu alt alan adına posta yönlendirmesi AÇILMAMALI (açılırsa başkası bu hesapların postasını alabilir). */
(function () {
  "use strict";

  var CONFIG = Object.freeze({
    url: "https://lwcdtfwtecomsvucmipp.supabase.co",
    publishableKey: "sb_publishable_uEuZcSl_XxSXxhy3rHSvmQ_LvrX4lMo",
    usernameDomain: "hesap.vitatakip.com.tr",
    libraryUrl: "./vendor/supabase/supabase.js",
    sessionStorageKey: "vitatakip-bulut-oturum"
  });
  var USERNAME_RE = /^[a-z0-9_]{3,20}$/;
  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  var MIN_PASSWORD = 6;

  var client = null;
  var clientPromise = null;
  var testClient = null; // testler gerçek projeye bağlanmasın diye sahte istemci (setClientForTests)

  function rememberMe() {
    try {
      var v = typeof safeLocalStorageGetItem === "function" ? safeLocalStorageGetItem("vitatakip_remember_me") : localStorage.getItem("vitatakip_remember_me");
      return v === "true";
    } catch (_) { return false; }
  }

  /* Oturum belirteci deposu — SEKME BAŞINA.
     Her sekmenin oturumu kendi sessionStorage'ındadır; böylece farklı sekmelerde farklı hesaplar aynı anda çalışır
     (eskiden "Beni hatırla" açıkken tüm sekmeler tek localStorage kopyasını paylaşıyordu: son giriş yapılan hesap
     diğer sekmelerin isteklerini ele geçiriyordu). localStorage yalnız "hatırlanan hesap" kopyasıdır: yeni sekme /
     tarayıcı yeniden açılınca oradan başlanır. Aynı hesabın başka sekmede YENİLENMİŞ belirteci varsa o kullanılır
     (yenileme belirteci döndürmesinde sekmeler birbirinin eski belirtecini kullanıp oturumu düşürmesin). */
  var TAB_REMEMBER_KEY = "vitatakip-bulut-sekme-hatirla";
  function ssGet(k) { try { return sessionStorage.getItem(k); } catch (_) { return null; } }
  function ssSet(k, v) { try { sessionStorage.setItem(k, v); } catch (_) {} }
  function ssDel(k) { try { sessionStorage.removeItem(k); } catch (_) {} }
  function lsGetRaw(k) { try { return localStorage.getItem(k); } catch (_) { return null; } }
  function lsSetRaw(k, v) { try { localStorage.setItem(k, v); } catch (_) {} }
  function lsDelRaw(k) { try { localStorage.removeItem(k); } catch (_) {} }
  function sessionUid(raw) { try { var o = JSON.parse(raw); return (o && o.user && o.user.id) || null; } catch (_) { return null; } }
  /* Sunucu oturum kimliği (erişim belirtecindeki session_id). Aynı hatırlanan kopyadan açılan sekmeler aynı oturumu paylaşır. */
  function sessionIdOf(raw) {
    try {
      var t = JSON.parse(raw).access_token || "";
      var part = t.split(".")[1]; if (!part) return null;
      var json = atob(part.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((part.length + 3) % 4));
      return JSON.parse(json).session_id || null;
    } catch (_) { return null; }
  }
  function sessionExp(raw) { try { return Number(JSON.parse(raw).expires_at) || 0; } catch (_) { return 0; } }
  /* Bu sekmede girişte seçilen "Beni hatırla" (yoksa genel tercih) */
  function tabRemember() {
    var t = ssGet(TAB_REMEMBER_KEY);
    return t === "true" || t === "false" ? t === "true" : rememberMe();
  }
  function setTabRemember(on) { ssSet(TAB_REMEMBER_KEY, on ? "true" : "false"); }

  var authStorage = {
    getItem: function (k) {
      var s = ssGet(k), l = lsGetRaw(k);
      // Yeni sekme / yeniden açılış: hatırlanan hesap bu sekmeye sabitlenir. Böylece başka sekmede başka hesaba
      // girilince bu sekme kendi hesabında kalır; aynı hesaptan çıkış yapılınca da çıkış algılanır (js/bulut-giris.js)
      if (s === null) { if (l !== null) ssSet(k, l); return l; }
      if (l !== null && sessionUid(l) === sessionUid(s) && sessionExp(l) > sessionExp(s)) { ssSet(k, l); return l; }
      return s;
    },
    setItem: function (k, v) {
      ssSet(k, v);
      var l = lsGetRaw(k);
      // Hatırlanan kopya: bu sekme "hatırla" ile girdiyse ya da kopya zaten aynı hesaba aitse güncellenir
      if (tabRemember() || (l !== null && sessionUid(l) === sessionUid(v))) lsSetRaw(k, v);
    },
    removeItem: function (k) {
      var s = ssGet(k), l = lsGetRaw(k);
      ssDel(k);
      // Hatırlanan kopya yalnız AYNI hesaba aitse silinir (başka sekmede hatırlanan başka hesap etkilenmez)
      if (l !== null && (s === null || sessionUid(l) === sessionUid(s))) lsDelRaw(k);
    }
  };

  function loadLibrary() {
    if (window.supabase && typeof window.supabase.createClient === "function") return Promise.resolve(window.supabase);
    if (typeof loadVitaOptionalScript === "function") return loadVitaOptionalScript(CONFIG.libraryUrl, "supabase", 15000);
    return Promise.reject(new Error("Kütüphane yükleyici bulunamadı"));
  }

  /* Supabase istemcisi (tek örnek). İlk çağrıda kütüphane yüklenir. Bu dosyadaki giriş/kayıt/sıfırlama işlemleri
     doğrudan bunu kullanır (oturum o sırada değişebilir). */
  function rawClient() {
    if (testClient) return Promise.resolve(testClient);
    if (client) return Promise.resolve(client);
    if (!clientPromise) {
      clientPromise = loadLibrary().then(function (lib) {
        client = lib.createClient(CONFIG.url, CONFIG.publishableKey, {
          auth: { storage: authStorage, storageKey: CONFIG.sessionStorageKey, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }
        });
        return client;
      }).catch(function (e) { clientPromise = null; throw e; });
    }
    return clientPromise;
  }

  /* Uygulamadaki hesap (activeUserId) ile bu sekmedeki bulut oturumu FARKLI kişiye mi ait? (güvenlik ağı) */
  function identityMismatch() {
    var a = typeof activeUserId !== "undefined" ? activeUserId : null;
    if (!isCloudUserId(a)) return false;
    var s = storedUserId();
    return s !== null && s !== a;
  }
  /* Diğer modüllerin kullandığı istemci: istekler YANLIŞ hesap adına gitmesin diye önce kimlik eşleşmesi denetlenir;
     eşleşmezse istek yapılmaz ve "vita:cloud-identity-mismatch" olayıyla güvenli çıkış istenir (js/bulut-giris.js). */
  function getClient() {
    if (identityMismatch()) {
      try { document.dispatchEvent(new CustomEvent("vita:cloud-identity-mismatch", { detail: { appUserId: activeUserId, sessionUserId: storedUserId() } })); } catch (_) {}
      var err = new Error("Oturum bu sekmedeki hesapla eşleşmiyor."); err.code = "identity_mismatch";
      return Promise.reject(err);
    }
    return rawClient();
  }

  function normalizeUsername(u) { return String(u == null ? "" : u).trim().toLocaleLowerCase("tr-TR"); }
  function isValidUsername(u) { return USERNAME_RE.test(normalizeUsername(u)); }
  function usernameToEmail(u) {
    var n = normalizeUsername(u);
    if (!USERNAME_RE.test(n)) throw new Error("Geçersiz takma ad");
    return n + "@" + CONFIG.usernameDomain;
  }
  /* Giriş kutusu: "@" içeriyorsa e-posta, değilse takma ad. */
  function identifierToEmail(input) {
    var s = String(input == null ? "" : input).trim();
    if (s.indexOf("@") !== -1) {
      var e = s.toLowerCase();
      if (!EMAIL_RE.test(e)) throw new Error("Geçersiz e-posta");
      return e;
    }
    return usernameToEmail(s);
  }
  function isUsernameAccount(email) { return /@hesap\.vitatakip\.com\.tr$/i.test(String(email || "")); }
  /* Kullanıcının kendi e-postası olarak "@hesap.vitatakip.com.tr" yazılamaz: bu alan adı takma ad hesaplarına ayrılmıştır
     (sunucu da reddeder: supabase/migrations/20261129170000_ayrilmis_alan_adi.sql). */
  /* Yeni hesaplar yalnız gerçek e-postayla açılır (2026-12-05). Takma adla açılmış eski hesaplar (sunum hesapları)
     girişte ve kurtarma koduyla çalışmaya devam eder; yeni takma ad kaydını sunucu da reddeder (handle_new_user).
     Yalnız yerel testlerde (localhost, sahte bulut) eski kayıt yolu açıktır; __VITA_NO_ALIAS_SIGNUP onu da kapatır. */
  function aliasSignupAllowed() {
    try { return !window.__VITA_NO_ALIAS_SIGNUP && /^(localhost|127.0.0.1)$/.test(location.hostname); } catch (_) { return false; }
  }
  function isReservedEmail(input) { var s = String(input || "").trim(); return s.indexOf("@") !== -1 && isUsernameAccount(s); }

  /* E-posta yazım denetimi: "gamil.com", "hotmial.com", "gmail.con" gibi yaygın hatalarda doğru alan adını önerir.
     Bilinen sağlayıcılara 1–2 harf uzaklıktaki alan adları için öneri yapılır; listedeki gerçek alan adlarına
     (ymail.com, mail.com, gmx.com …) dokunulmaz. Takma ad girişinde ("@" yok) hiç çalışmaz. Dönüş: önerilen tam adres ya da "". */
  var KNOWN_EMAIL_DOMAINS = ["gmail.com", "googlemail.com", "hotmail.com", "hotmail.com.tr", "outlook.com", "outlook.com.tr", "live.com", "msn.com",
    "windowslive.com", "yahoo.com", "yahoo.com.tr", "ymail.com", "rocketmail.com", "icloud.com", "me.com", "mac.com", "yandex.com", "yandex.com.tr",
    "yandex.ru", "mail.com", "email.com", "gmx.com", "gmx.de", "aol.com", "protonmail.com", "proton.me", "mynet.com", "ttmail.com", "superonline.com"];
  function editDistance(a, b) { // harf ekleme / silme / değiştirme / komşu iki harfin yer değişimi (gmial ↔ gmail) = 1
    if (Math.abs(a.length - b.length) > 2) return 3;
    var d = [], i, j;
    for (i = 0; i <= a.length; i++) { d[i] = [i]; }
    for (j = 0; j <= b.length; j++) d[0][j] = j;
    for (i = 1; i <= a.length; i++) for (j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
    return d[a.length][b.length];
  }
  function emailTypoSuggestion(input) {
    var m = /^([^@\s]+)@([^@\s]+)$/.exec(String(input || "").trim().toLowerCase());
    if (!m || isUsernameAccount(m[0])) return "";
    var d = m[2];
    if (KNOWN_EMAIL_DOMAINS.indexOf(d) !== -1 || d.length < 5) return "";
    var best = "", bestD = 3;
    KNOWN_EMAIL_DOMAINS.forEach(function (k) { var x = editDistance(d, k); if (x < bestD) { bestD = x; best = k; } });
    return best && bestD <= 2 ? m[1] + "@" + best : "";
  }

  /* Supabase hata kodlarını kullanıcıya gösterilecek Türkçe iletiye çevirir. */
  function describeError(err) {
    var code = String((err && (err.code || err.error_code)) || "");
    var msg = String((err && err.message) || "");
    if (!navigator.onLine || /Failed to fetch|NetworkError|Load failed|did not initialize|could not be loaded|timed out/i.test(msg)) {
      return { code: "network", message: "Buluta ulaşılamadı. İnternet bağlantınızı kontrol edip tekrar deneyin." };
    }
    // Kayıt kancası (supabase/functions/eposta-kontrol): "VT_EPOSTA:<neden>:<Türkçe ileti>"
    var vt = /VT_EPOSTA:([a-z_]+):(.+)/.exec(msg);
    if (vt) return { code: "email_" + vt[1], message: vt[2] };
    if (code === "invalid_credentials" || /Invalid login credentials/i.test(msg)) return { code: "invalid_credentials", message: "E-posta veya şifre hatalı." };
    if (code === "user_already_exists" || code === "email_exists" || /already registered|already exists/i.test(msg)) return { code: "user_already_exists", message: "Bu e-posta ile kayıtlı bir hesap zaten var. Giriş yapmayı deneyin." };
    if (code === "identity_mismatch") return { code: code, message: "Bu sekmedeki oturum başka bir hesapla değişti. Lütfen tekrar giriş yapın." };
    if (code === "same_password" || /different from the old password/i.test(msg)) return { code: "same_password", message: "Yeni şifre eski şifrenizle aynı olamaz." };
    if (code === "weak_password" || /Password should be/i.test(msg)) return { code: "weak_password", message: "Şifre çok zayıf. En az " + MIN_PASSWORD + " karakter, harf ve rakam kullanın." };
    if (code === "email_address_invalid" || /invalid/i.test(msg) && /email/i.test(msg)) return { code: "email_address_invalid", message: "Bu e-posta adresi kabul edilmedi. Farklı bir adres deneyin." };
    if (code === "over_request_rate_limit" || code === "over_email_send_rate_limit" || /rate limit/i.test(msg)) return { code: "rate_limit", message: "Çok fazla deneme yapıldı. Birkaç dakika sonra tekrar deneyin." };
    if (code === "otp_expired" || /Email link is invalid or has expired|Token has expired or is invalid/i.test(msg)) return { code: "link_expired", message: "Sıfırlama bağlantısının süresi dolmuş ya da bağlantı daha önce kullanılmış. Lütfen yeni bağlantı isteyin." };
    if (code === "email_not_confirmed") return { code: code, message: "E-posta adresiniz henüz doğrulanmamış." };
    if (code === "signup_disabled") return { code: code, message: "Yeni hesap açma şu an kapalı." };
    if (/reserved_domain|Database error saving new user/i.test(msg)) return { code: "reserved_domain", message: "Bu adresle hesap açılamaz. Lütfen kendi e-posta adresinizi yazın." };
    if (code === "email_provider_disabled") return { code: code, message: "Bulut hesabıyla giriş şu an kapalı. Lütfen daha sonra tekrar deneyin." };
    return { code: code || "unknown", message: "İşlem tamamlanamadı. Lütfen tekrar deneyin." };
  }
  function fail(err) { var d = describeError(err); return { ok: false, error: d.message, code: d.code }; }
  /* Giriş / kayıt isteği yanıt vermezse (zayıf mobil bağlantı, kopan bağlantı) düğme sonsuza kadar "Giriş yapılıyor…"da
     kalmasın: 20 sn sonra "Buluta ulaşılamadı" (describeError: "timed out" → network). */
  var AUTH_TIMEOUT_MS = 20000;
  function authTimeout(p) {
    return Promise.race([p, new Promise(function (_, reject) { setTimeout(function () { reject(new Error("Request timed out")); }, AUTH_TIMEOUT_MS); })]);
  }

  /* Kayıttan önce e-posta ön denetimi (supabase/functions/eposta-kontrol): geçici e-posta servisi ya da posta almayan
     alan adıyla hesap açılmaz. Sunucu ulaşılamazsa engellemez (asıl zorunluluk Supabase Auth kancasındadır). */
  async function emailPrecheck(c, email) {
    try {
      var r = await Promise.race([c.functions.invoke("eposta-kontrol", { body: { email: email } }),
        new Promise(function (res) { setTimeout(function () { res(null); }, 6000); })]);
      var d = r && r.data;
      if (d && d.ok === false && d.message) return { ok: false, code: "email_" + (d.reason || "invalid"), error: String(d.message) };
    } catch (_) { /* ağ / sunucu: engelleme */ }
    return null;
  }

  /* Kayıt. kind: "username" | "email". Profil satırı veritabanı tetikleyicisiyle oluşur (full_name, username). */
  async function signUp(opts) {
    opts = opts || {};
    var fullName = String(opts.fullName || "").trim().replace(/\s+/g, " ");
    var password = String(opts.password || "");
    if (fullName.length < 2) return { ok: false, code: "full_name", error: "Lütfen adınızı en az 2 karakterle girin." };
    if (password.length < MIN_PASSWORD) return { ok: false, code: "weak_password", error: "Şifre en az " + MIN_PASSWORD + " karakter olmalıdır." };
    var email, username = null;
    try {
      if (opts.kind === "username" && !aliasSignupAllowed()) return { ok: false, code: "identifier", error: "Yeni hesaplar yalnız e-posta adresiyle açılır. Lütfen e-posta adresinizi girin." };
      if (opts.kind === "username") { username = normalizeUsername(opts.username); email = usernameToEmail(username); }
      else email = identifierToEmail(opts.email);
    } catch (e) {
      return { ok: false, code: "identifier", error: opts.kind === "username" ? "Takma ad 3-20 karakter olmalı; yalnız küçük harf, rakam ve alt çizgi (_) kullanın." : "Geçerli bir e-posta adresi girin." };
    }
    try {
      var c = await authTimeout(rawClient()); // kütüphane yüklenirken takılırsa da zaman aşımı
      // consent_at: KVKK açık rıza zamanı (kayıt ekranındaki onay kutusu); kullanıcı meta verisinde saklanır.
      var meta = { full_name: fullName, username: username };
      if (opts.consentAt) meta.consent_at = String(opts.consentAt);
      // Doktor hesabı: sunucu tetikleyicisi kod atar ve "onay bekliyor" başlatır (onayı yalnız yönetici verir)
      if (opts.accountType === "doctor") { meta.account_type = "doctor"; if (opts.doctorPledgeAt) meta.doctor_pledge_at = String(opts.doctorPledgeAt); }
      if (opts.kind !== "username") { var pre = await emailPrecheck(c, email); if (pre) return pre; }
      var res = await authTimeout(c.auth.signUp({ email: email, password: password, options: { data: meta } }));
      if (res.error) return fail(res.error);
      // Supabase, var olan bir e-postayla tekrar kayıtta (onay kapalıyken) kimlikleri boş kullanıcı döndürebilir.
      if (res.data && res.data.user && Array.isArray(res.data.user.identities) && res.data.user.identities.length === 0) {
        return { ok: false, code: "user_already_exists", error: describeError({ code: "user_already_exists" }).message };
      }
      return { ok: true, user: res.data.user, session: res.data.session, needsConfirmation: !res.data.session };
    } catch (e) { return fail(e); }
  }

  /* Giriş deneme kilidi (bu cihazda). Supabase ücretsiz planında hesap başına kilit yok (Password Verification Hook yalnız
     Team/Enterprise); sunucu yalnız IP başına sınırlar (Dashboard > Authentication > Rate Limits). Burada:
     - aynı hesaba 5 hatalı denemeden sonra 30 sn bekleme; her yeni hatada iki katı, en fazla 15 dk (1 saat hatasızsa sayaç sıfırlanır)
     - cihaz genelinde 15 dk içinde 20 hatalı deneme (farklı hesaplar dahil) → 15 dk bekleme
     - doğru şifreyle giriş o hesabın sayacını sıfırlar. Hesap adı açık saklanmaz (kısa özet). */
  var GUARD_KEY = "vita_login_guard", GUARD_FREE = 5, GUARD_BASE_MS = 30000, GUARD_MAX_MS = 15 * 60000, DEVICE_MAX = 20, DEVICE_WIN_MS = 15 * 60000;
  function guardId(email) { var h = 2166136261; for (var i = 0; i < email.length; i++) { h ^= email.charCodeAt(i); h = Math.imul(h, 16777619); } return "h" + (h >>> 0).toString(36); }
  function guardRead() { try { var g = JSON.parse(localStorage.getItem(GUARD_KEY) || "{}"); return g && typeof g === "object" ? g : {}; } catch (_) { return {}; } }
  function guardWrite(g) { try { localStorage.setItem(GUARD_KEY, JSON.stringify(g)); } catch (_) {} }
  function guardWait(email) {
    var g = guardRead(), now = Date.now(), a = g[guardId(email)] || {}, d = g.cihaz || {};
    var until = Math.max(Number(a.until) || 0, Number(d.until) || 0);
    return until > now ? Math.ceil((until - now) / 1000) : 0;
  }
  function guardFail(email) {
    var g = guardRead(), now = Date.now(), id = guardId(email);
    var a = g[id] || { n: 0 };
    if (a.last && now - a.last > 3600000) a = { n: 0 };
    a.n = (a.n || 0) + 1; a.last = now;
    if (a.n >= GUARD_FREE) a.until = now + Math.min(GUARD_MAX_MS, GUARD_BASE_MS * Math.pow(2, a.n - GUARD_FREE));
    var d = g.cihaz || {}; d.t = (Array.isArray(d.t) ? d.t : []).filter(function (t) { return now - t < DEVICE_WIN_MS; }); d.t.push(now);
    if (d.t.length >= DEVICE_MAX) d.until = now + DEVICE_WIN_MS;
    g[id] = a; g.cihaz = d;
    Object.keys(g).forEach(function (k) { if (k !== "cihaz" && g[k] && now - (g[k].last || 0) > 86400000) delete g[k]; }); // 1 günden eski kayıtlar
    guardWrite(g);
    return { failures: a.n, left: Math.max(0, GUARD_FREE - a.n), wait: guardWait(email) };
  }
  function guardOk(email) { var g = guardRead(); delete g[guardId(email)]; guardWrite(g); }
  function waitText(sec) { return sec >= 90 ? Math.ceil(sec / 60) + " dakika" : sec + " saniye"; }

  async function signIn(identifier, password) {
    var email;
    try { email = identifierToEmail(identifier); }
    catch (e) { return { ok: false, code: "identifier", error: "E-posta adresinizi kontrol edin." }; }
    var wait = guardWait(email);
    if (wait) return { ok: false, code: "locked", retryAfter: wait, error: "Çok fazla hatalı deneme yapıldı. Güvenliğiniz için " + waitText(wait) + " sonra tekrar deneyin. Şifrenizi unuttuysanız \"Şifremi unuttum\"u kullanın." };
    try {
      var c = await authTimeout(rawClient()); // kütüphane yüklenirken takılırsa da zaman aşımı
      var res = await authTimeout(c.auth.signInWithPassword({ email: email, password: String(password || "") }));
      if (res.error) {
        var f = fail(res.error);
        if (f.code === "invalid_credentials") {
          var st = guardFail(email);
          if (st.wait) return { ok: false, code: "locked", retryAfter: st.wait, error: "Çok fazla hatalı deneme yapıldı. Güvenliğiniz için " + waitText(st.wait) + " sonra tekrar deneyin. Şifrenizi unuttuysanız \"Şifremi unuttum\"u kullanın." };
          if (st.left <= 2) f.error += " " + st.left + " deneme hakkınız kaldı; sonra bir süre beklemeniz gerekecek.";
        }
        return f;
      }
      guardOk(email);
      return { ok: true, user: res.data.user, session: res.data.session };
    } catch (e) { return fail(e); }
  }

  async function signOut() {
    try {
      var c = await rawClient();
      // scope "local": yalnız bu cihazdaki oturum kapanır (diğer cihazlar açık kalır); çevrimdışıyken de yerel belirteç silinir.
      var res = await c.auth.signOut({ scope: "local" });
      if (res && res.error) return fail(res.error);
      return { ok: true };
    } catch (e) {
      authStorage.removeItem(CONFIG.sessionStorageKey);
      return fail(e);
    }
  }

  /* Bulut hesabını TAMAMEN siler (giriş kaydı + profil + buluttaki tüm veriler, cascade). Yönetici yetkisi gerektiği için
     sunucudaki "hesap-sil" Edge Function'ı çağrılır (supabase/functions/hesap-sil); fonksiyon yalnız oturum sahibini siler. */
  async function deleteAccount() {
    try {
      /* Geri alınamaz işlem: kimlik denetimli istemci (getClient). Başka sekmede "Beni hatırla" ile başka hesaba
         girildiyse bu sekmedeki istek O hesabın belirteciyle gitmesin; ayrıca oturum sahibi ekrandaki hesapla eşleşmeli. */
      var c = await getClient();
      var g = await c.auth.getSession();
      var su = g && g.data && g.data.session && g.data.session.user;
      var app = typeof activeUserId !== "undefined" ? activeUserId : null;
      if (!su || (isCloudUserId(app) && su.id !== app)) return { ok: false, code: "identity_mismatch", error: describeError({ code: "identity_mismatch" }).message };
      var res = await c.functions.invoke("hesap-sil", { method: "POST" });
      if (res.error) return fail(res.error);
      if (!res.data || res.data.ok !== true) return { ok: false, code: "delete_failed", error: "Hesap silinemedi. Lütfen tekrar deneyin." };
      authStorage.removeItem(CONFIG.sessionStorageKey); // sunucuda oturum artık yok; yerel belirteç de silinir
      return { ok: true };
    } catch (e) { return fail(e); }
  }


  /* ---------------- Şifre sıfırlama ----------------
     E-posta hesabı: Supabase sıfırlama e-postası (SMTP: Resend). E-postadaki bağlantı uygulamaya
     ?type=recovery&token_hash=… ile döner (şablon: supabase/eposta-sablonlari/sifre-sifirlama.html); kod yalnız
     kullanıcı yeni şifreyi kaydedince doğrulanır (e-posta tarayıcıları bağlantıyı önceden açsa da kod harcanmaz).
     Takma ad hesabı: kurtarma kodu. Kod sunucuda ("hesap-guvenlik", mevcut şifreyle) üretilir; yalnız SHA-256 özeti saklanır (public.recovery_codes);
     sıfırlamayı "sifre-kurtar" Edge Function yapar (deneme sınırı, kod tek kullanımlık, yenisi döner). */
  var RECOVERY_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // 32 karakter (0/O, 1/I yok) → 16 karakter = 80 bit
  var RECOVERY_PREFIX = "vitatakip-kurtarma:";
  var verifiedRecoveryToken = null; // doğrulanmış bağlantı: şifre kaydı başarısızsa (ör. aynı şifre) tekrar doğrulanmaz

  function resetRedirectUrl() { return location.origin + location.pathname; }

  async function requestPasswordReset(email) {
    email = String(email == null ? "" : email).trim().toLowerCase();
    if (!EMAIL_RE.test(email)) return { ok: false, code: "identifier", error: "Geçerli bir e-posta adresi girin." };
    if (isUsernameAccount(email)) return { ok: false, code: "username_account", error: "Bu bir takma ad hesabıdır; takma adınızı ve kurtarma kodunuzu kullanın." };
    try {
      var c = await rawClient();
      var res = await c.auth.resetPasswordForEmail(email, { redirectTo: resetRedirectUrl() });
      if (res && res.error) {
        var d = describeError(res.error);
        if (d.code !== "unknown" && d.code !== "unexpected_failure") return { ok: false, error: d.message, code: d.code };
        // Sunucu e-postayı gönderemedi (SMTP / e-posta hizmeti hatası): kullanıcıya genel hata yerine ne olduğu söylenir
        return { ok: false, code: "email_send_failed", error: "Sıfırlama e-postası şu an gönderilemedi. Lütfen biraz sonra tekrar deneyin; sorun sürerse bizimle iletişime geçin." };
      }
      return { ok: true }; // hesap olsun olmasın aynı yanıt (hangi e-postaların kayıtlı olduğu öğrenilemez)
    } catch (e) { return fail(e); }
  }

  async function completeEmailReset(tokenHash, password) {
    password = String(password || "");
    if (password.length < MIN_PASSWORD) return { ok: false, code: "weak_password", error: "Şifre en az " + MIN_PASSWORD + " karakter olmalıdır." };
    tokenHash = String(tokenHash || "");
    if (!tokenHash) return { ok: false, code: "link_expired", error: describeError({ code: "otp_expired" }).message };
    try {
      var c = await rawClient();
      var session = null, user = null;
      if (verifiedRecoveryToken !== tokenHash) {
        var v = await c.auth.verifyOtp({ token_hash: tokenHash, type: "recovery" });
        // Geçici ağ hatası "bağlantının süresi doldu" sayılmaz (belirteç atılmaz, kullanıcı tekrar deneyebilir)
        if (v.error && (v.error.status === 0 || /fetch|network|failed to/i.test(String(v.error.name || "") + " " + String(v.error.message || "")))) return fail(v.error);
        if (v.error || !v.data || !v.data.session) return { ok: false, code: "link_expired", error: describeError({ code: "otp_expired" }).message };
        verifiedRecoveryToken = tokenHash; session = v.data.session; user = v.data.user || v.data.session.user;
      }
      var u = await c.auth.updateUser({ password: password });
      if (u.error) return fail(u.error);
      if (!session) { var g = await c.auth.getSession(); session = g && g.data && g.data.session; }
      verifiedRecoveryToken = null;
      return { ok: true, user: (u.data && u.data.user) || user || (session && session.user), session: session };
    } catch (e) { return fail(e); }
  }

  /* Hesap güvenliği işlemleri sunucuda, MEVCUT ŞİFRE doğrulanarak yapılır ("hesap-guvenlik" Edge Function): tek başına
     oturum belirteci şifreyi ya da kurtarma kodunu değiştiremez. Oturum sahibi ekrandaki hesapla eşleşmelidir.
     Döner: { ok, data } ya da { ok:false, code, error }. */
  async function accountGuard(body) {
    var c = await getClient();
    var g = await c.auth.getSession();
    var su = g && g.data && g.data.session && g.data.session.user;
    var app = typeof activeUserId !== "undefined" ? activeUserId : null;
    if (!su || !su.email || (isCloudUserId(app) && su.id !== app)) return { ok: false, code: "no_session", error: "Bu işlem için hesabınızla yeniden giriş yapın." };
    var res = await c.functions.invoke("hesap-guvenlik", { method: "POST", body: body });
    var data = res.data, reason = data && data.error;
    if (res.error) {
      try { var ctx = res.error.context; if (ctx && typeof ctx.json === "function") { var b = await ctx.json(); reason = b && b.error; } } catch (_) {}
      if (!reason) return fail(res.error);
    }
    if (reason === "wrong_password") return { ok: false, code: "wrong_current", error: "Mevcut şifreniz hatalı." };
    if (reason === "too_many_attempts") return { ok: false, code: "rate_limit", error: "Çok fazla hatalı şifre denemesi yapıldı. Lütfen 15 dakika sonra tekrar deneyin." };
    if (reason === "weak_password" || reason === "same_password") return { ok: false, code: reason, error: describeError({ code: reason }).message };
    if (reason === "unauthorized") return { ok: false, code: "no_session", error: "Oturumunuzun süresi dolmuş. Lütfen yeniden giriş yapın." };
    if (!data || data.ok !== true) return { ok: false, code: reason || "unknown", error: "İşlem tamamlanamadı. Lütfen tekrar deneyin." };
    return { ok: true, data: data };
  }

  /* Giriş yapmışken şifre değiştirme: mevcut şifre sunucuda doğrulanır, yeni şifre kaydedilir ve bu cihaz dışındaki
     oturumlar kapatılır. */
  async function changePassword(current, next) {
    next = String(next || "");
    if (next.length < MIN_PASSWORD) return { ok: false, code: "weak_password", error: "Şifre en az " + MIN_PASSWORD + " karakter olmalıdır." };
    if (String(current || "") === next) return { ok: false, code: "same_password", error: describeError({ code: "same_password" }).message };
    if (!current) return { ok: false, code: "wrong_current", error: "Mevcut şifrenizi yazın." };
    try {
      var r = await accountGuard({ action: "password", password: String(current), new_password: next });
      return r.ok ? { ok: true } : r;
    } catch (e) { return fail(e); }
  }

  function normalizeRecoveryCode(code) { return String(code == null ? "" : code).toUpperCase().replace(/[^A-Z0-9]/g, ""); }
  function generateRecoveryCode() {
    var b = new Uint8Array(16); crypto.getRandomValues(b);
    var out = ""; for (var i = 0; i < b.length; i++) out += RECOVERY_ALPHABET[b[i] % 32]; // 256 % 32 = 0 → eşit dağılım
    return out.match(/.{4}/g).join("-");
  }
  async function hashRecoveryCode(code) {
    var buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(RECOVERY_PREFIX + normalizeRecoveryCode(code)));
    return Array.prototype.map.call(new Uint8Array(buf), function (x) { return ("0" + x.toString(16)).slice(-2); }).join("");
  }
  async function sessionUserId() {
    var s = await getSession();
    return s && s.user && isCloudUserId(s.user.id) ? s.user.id : null;
  }
  /* Yeni kurtarma kodu (eskisi geçersiz olur). Kod sunucuda, mevcut şifre doğrulandıktan sonra üretilir; yalnız özeti
     saklanır. Döner: { ok, code } — kod yalnız bu yanıtta görünür. */
  async function createRecoveryCode(password) {
    try {
      var uid = await sessionUserId();
      if (!uid) return { ok: false, code: "no_session", error: "Kurtarma kodu için bulut hesabıyla giriş yapmalısınız." };
      if (!password) return { ok: false, code: "wrong_current", error: "Kurtarma kodu için şifrenizi yazın." };
      var r = await accountGuard({ action: "code", password: String(password) });
      if (!r.ok) return r;
      var code = r.data && r.data.code;
      if (typeof code !== "string" || normalizeRecoveryCode(code).length !== 16) return { ok: false, code: "unknown", error: "Kurtarma kodu oluşturulamadı. Lütfen tekrar deneyin." };
      return { ok: true, code: code };
    } catch (e) { return fail(e); }
  }
  /* Kurtarma kodu var mı? Döner: { ok, exists, createdAt } */
  async function recoveryCodeStatus() {
    try {
      var uid = await sessionUserId();
      if (!uid) return { ok: false, code: "no_session" };
      var c = await rawClient();
      var res = await c.from("recovery_codes").select("created_at").eq("user_id", uid).maybeSingle();
      if (res.error) return fail(res.error);
      return { ok: true, exists: Boolean(res.data), createdAt: res.data ? res.data.created_at : null };
    } catch (e) { return fail(e); }
  }
  /* Takma ad + kurtarma kodu + yeni şifre → "sifre-kurtar". Döner: { ok, code (yeni kurtarma kodu ya da null) } */
  async function recoverWithCode(username, code, password) {
    username = normalizeUsername(username);
    if (!USERNAME_RE.test(username)) return { ok: false, code: "identifier", error: "Takma ad 3-20 karakter olmalı; yalnız küçük harf, rakam ve alt çizgi (_)." };
    if (normalizeRecoveryCode(code).length !== 16) return { ok: false, code: "recovery_code", error: "Kurtarma kodu 16 karakterdir (ör. ABCD-EFGH-JKLM-NPQR)." };
    password = String(password || "");
    if (password.length < MIN_PASSWORD) return { ok: false, code: "weak_password", error: "Şifre en az " + MIN_PASSWORD + " karakter olmalıdır." };
    try {
      var c = await rawClient();
      var res = await c.functions.invoke("sifre-kurtar", { method: "POST", body: { username: username, code: normalizeRecoveryCode(code), password: password } });
      var data = res.data, reason = data && data.error;
      if (res.error) {
        try { var ctx = res.error.context; if (ctx && typeof ctx.json === "function") { var body = await ctx.json(); reason = body && body.error; } } catch (_) {}
        if (!reason) return fail(res.error);
      }
      if (reason === "invalid") return { ok: false, code: "invalid", error: "Takma ad veya kurtarma kodu hatalı." };
      if (reason === "too_many_attempts") return { ok: false, code: "rate_limit", error: "Çok fazla hatalı deneme yapıldı. Lütfen 15 dakika sonra tekrar deneyin." };
      if (reason === "weak_password") return { ok: false, code: "weak_password", error: describeError({ code: "weak_password" }).message };
      if (!data || data.ok !== true) return { ok: false, code: reason || "unknown", error: "Şifre sıfırlanamadı. Lütfen tekrar deneyin." };
      return { ok: true, code: data.code || null };
    } catch (e) { return fail(e); }
  }

  /* Kendi profilim: hesap türü (patient/doctor), doktor kodu ve onay durumu. Sunucudan okunur ve cihazda saklanır
     (çevrimdışı açılışta da bilinsin). Döner: { account_type, doctor_code, doctor_verified, full_name } ya da önbellek/null. */
  function profileCacheKey(uid) { return "vitatakip_bulut_profil_" + uid; }
  function cachedProfile(uid) {
    try { var v = JSON.parse(localStorage.getItem(profileCacheKey(uid)) || "null"); return v && typeof v === "object" ? v : null; } catch (_) { return null; }
  }
  async function myProfile(uid) {
    try {
      var c = await rawClient();
      var res = await c.rpc("my_profile");
      if (res.error || !Array.isArray(res.data) || !res.data[0]) return cachedProfile(uid);
      var p = res.data[0];
      var out = { account_type: p.account_type === "doctor" ? "doctor" : "patient", doctor_code: p.doctor_code || null, doctor_verified: Boolean(p.doctor_verified), full_name: p.full_name || "", is_admin: p.is_admin === true };
      try { localStorage.setItem(profileCacheKey(p.id || uid), JSON.stringify(out)); } catch (_) {}
      return out;
    } catch (_) { return cachedProfile(uid); }
  }

  /* Hesap türü: sunucudan okunmuş profil, yoksa bu sekmedeki oturumun kayıt bilgisi (yeni kayıtta profil henüz gelmemiş olabilir) */
  function accountTypeOf(uid) {
    var p = cachedProfile(uid);
    if (p && p.account_type) return p.account_type;
    try {
      var raw = authStorage.getItem(CONFIG.sessionStorageKey);
      var u = raw && JSON.parse(raw).user;
      if (u && u.id === uid && u.user_metadata && u.user_metadata.account_type === "doctor") return "doctor";
    } catch (_) {}
    return null;
  }

  /* Kayıtlı oturum (ağ isteği yapmadan; çevrimdışıyken de çalışır). Yoksa null. */
  async function getSession() {
    try {
      var c = await rawClient();
      var res = await c.auth.getSession();
      return (res && res.data && res.data.session) || null;
    } catch (_) { return null; }
  }
  /* Cihazda kayıtlı bir bulut oturumu var mı? (kütüphaneyi yüklemeden hızlı kontrol) */
  function hasStoredSession() { return authStorage.getItem(CONFIG.sessionStorageKey) !== null; }
  /* Kayıtlı oturumdaki kullanıcı kimliği — kütüphane yüklenmeden, ağ isteği olmadan (çevrimdışı açılış için). */
  function storedUserId() {
    try {
      var raw = authStorage.getItem(CONFIG.sessionStorageKey);
      if (!raw) return null;
      var obj = JSON.parse(raw);
      var id = obj && obj.user && obj.user.id;
      return isCloudUserId(id) ? id : null;
    } catch (_) { return null; }
  }
  /* Bulut hesabı kimliği Supabase uuid'idir; yerel hesaplar "usr_..." biçimindedir. */
  function isCloudUserId(id) { return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(id || "")); }

  window.VitaCloud = {
    _setAuthTimeoutForTests: function (ms) { AUTH_TIMEOUT_MS = Number(ms) || 20000; },
    config: CONFIG,
    getClient: getClient,
    signUp: signUp,
    emailTypoSuggestion: emailTypoSuggestion,
    isReservedEmail: isReservedEmail,
    aliasSignupAllowed: aliasSignupAllowed,
    signIn: signIn,
    signOut: signOut,
    deleteAccount: deleteAccount,
    myProfile: myProfile,
    cachedProfile: cachedProfile,
    accountTypeOf: accountTypeOf,
    getSession: getSession,
    hasStoredSession: hasStoredSession,
    storedUserId: storedUserId,
    isCloudUserId: isCloudUserId,
    authStorage: authStorage,
    setTabRemember: setTabRemember,
    sessionIdOf: sessionIdOf,
    sessionUid: sessionUid,
    identityMismatch: identityMismatch,
    normalizeUsername: normalizeUsername,
    isValidUsername: isValidUsername,
    isValidEmail: function (e) { return EMAIL_RE.test(String(e || "").trim().toLowerCase()); },
    usernameToEmail: usernameToEmail,
    identifierToEmail: identifierToEmail,
    isUsernameAccount: isUsernameAccount,
    describeError: describeError,
    requestPasswordReset: requestPasswordReset,
    completeEmailReset: completeEmailReset,
    recoverWithCode: recoverWithCode,
    changePassword: changePassword,
    createRecoveryCode: createRecoveryCode,
    recoveryCodeStatus: recoveryCodeStatus,
    normalizeRecoveryCode: normalizeRecoveryCode,
    generateRecoveryCode: generateRecoveryCode,
    hashRecoveryCode: hashRecoveryCode,
    MIN_PASSWORD: MIN_PASSWORD,
    // Testler için: gerçek projeye bağlanmadan sahte istemci (null verilirse gerçek istemciye döner)
    setClientForTests: function (fake) { testClient = fake || null; }
  };
})();

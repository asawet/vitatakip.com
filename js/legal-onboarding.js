/* VitaTakip ilk açılış yasal onay ekranı.
   Tıbbi sorumluluk reddi ve KVKK özeti tek yerde toplanır; onay localStorage'da ("vitatakip_legal_accepted") saklanır.
   Kart index.html'de hazırdır (#vitaLegalOnboarding) ve <head>'deki küçük betik onay yoksa <html>'e "vl-pending" sınıfını
   ekler: kart ilk çizimde, uygulama JS'i inerken görünür (css/overrides.css; açılış ekranının üstünde). Bu dosya erken
   pakettedir (js/app.0.js, tools/build.mjs EARLY) ve yalnız düğmeleri bağlar. Uygulama işlevlerine yalnız düğmeye
   basılınca (typeof ile) bakar; uygulama henüz hazır değilse açılış sırasında ilk kullanım turu kendisi başlar. */
(function () {
  "use strict";
  var KEY = "vitatakip_legal_accepted";

  function accepted() {
    try { return localStorage.getItem(KEY) === "true"; } catch (_) { return false; }
  }

  function bind(root) {
    if (!root || root.dataset.bound === "1") return;
    root.dataset.bound = "1";
    // İki ayrı kutu (KVKK Kurulu 2026/347): tıbbi sorumluluk reddi kabul edilir; aydınlatma metni için yalnız "okudum ve anladım".
    var agree = root.querySelector("#vlAgree");
    var kvkk = root.querySelector("#vlKvkkRead");
    var btn = root.querySelector("#vlAccept");
    var ok = function () { return agree.checked && (!kvkk || kvkk.checked); };
    var sync = function () { btn.disabled = !ok(); };
    agree.addEventListener("change", sync);
    if (kvkk) kvkk.addEventListener("change", sync);
    sync(); // JS gelmeden işaretlendiyse düğme hemen açılır

    root.querySelector("#vlReadPolicy").addEventListener("click", function () {
      if (typeof window.openKvkkInfoModal === "function") window.openKvkkInfoModal();
    });

    btn.addEventListener("click", function () {
      if (!ok()) return;
      try { localStorage.setItem(KEY, "true"); } catch (_) {}
      root.classList.add("vl-hide");
      setTimeout(function () {
        document.documentElement.classList.remove("vl-pending");
        root.remove();
        if (typeof window.navigateToView === "function") {
          try { window.navigateToView("view-home"); } catch (_) {}
        }
        // Onay ekranı açıkken ertelenen ilk kullanım turunu şimdi başlat.
        if (typeof window.startVitaSpotlightIfFirstVisit === "function") {
          try { window.startVitaSpotlightIfFirstVisit(); } catch (_) {}
        }
      }, 380);
    });
    setTimeout(function () { try { agree.focus({ preventScroll: true }); } catch (_) {} }, 300);
  }

  function init() {
    var root = document.getElementById("vitaLegalOnboarding");
    if (accepted()) {
      document.documentElement.classList.remove("vl-pending");
      if (root) root.remove();
      return;
    }
    document.documentElement.classList.add("vl-pending");
    bind(root);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
})();

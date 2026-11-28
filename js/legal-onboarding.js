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
    var agree = root.querySelector("#vlAgree");
    var btn = root.querySelector("#vlAccept");
    var sync = function () { btn.disabled = !agree.checked; };
    agree.addEventListener("change", sync);
    sync(); // JS gelmeden işaretlendiyse düğme hemen açılır

    root.querySelector("#vlReadPolicy").addEventListener("click", function () {
      if (typeof window.openKvkkInfoModal === "function") window.openKvkkInfoModal();
    });

    btn.addEventListener("click", function () {
      if (!agree.checked) return;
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

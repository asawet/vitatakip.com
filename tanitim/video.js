/* Tanıtım videoları (tanitim/index.html #videolar): bazı tarayıcılarda (ör. Chrome) duraklatılmış videonun resmine tıklamak
   oynatmayı başlatmaz, yalnız ▶ düğmesi başlatır. Resme tıklanınca da oynat: tarayıcı zaten başlattıysa ya da tıklama alttaki
   kontrol çubuğundaysa (ilerleme/ses/tam ekran) dokunulmaz. Video preload="none": .mp4 yalnız oynatılınca iner. */
(function () {
  "use strict";
  var CONTROL_BAR = 56; // alttaki yerel kontrol çubuğu yaklaşık yüksekliği (px)
  document.querySelectorAll("#videolar video").forEach(function (v) {
    var wasPaused = true;
    v.addEventListener("pointerdown", function () { wasPaused = v.paused; });
    v.addEventListener("click", function (e) {
      var r = v.getBoundingClientRect();
      if (e.clientY > r.bottom - CONTROL_BAR) return;
      if (!wasPaused) return; // oynarken tıklandı: tarayıcının duraklatmasına karışma
      setTimeout(function () {
        if (v.paused && !v.ended) { var p = v.play(); if (p && p.catch) p.catch(function () {}); }
      }, 60);
    });
  });
})();

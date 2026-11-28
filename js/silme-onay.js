/* VitaTakip — geri alınamaz silme için sayfa içi onay (VitaDeleteConfirm).
   Tarayıcının confirm/prompt pencereleri yerine uygulamanın kendi penceresi: açıklama + "SİL" yazma kutusu.
   "Kalıcı olarak sil" düğmesi yalnız SİL yazılınca açılır ("sil", "Sil", "SIL" de kabul: klavyede İ/I farkı).
   Yönetici panelindeki silme kutusuyla aynı görünüm (css/overrides.css .vad-delete*).
   Kullanım: VitaDeleteConfirm.ask({ title, message }) → Promise<boolean>. Metinler textContent ile yazılır. */
(function () {
  "use strict";
  var modal = null, resolveFn = null, lastFocus = null;

  function normalize(v) { return String(v || "").trim().toLocaleUpperCase("tr-TR").replace(/I/g, "İ"); }

  function build() {
    if (modal) return modal;
    modal = document.createElement("div");
    modal.id = "vitaDeleteConfirm";
    modal.className = "vdc-root";
    modal.hidden = true;
    modal.setAttribute("role", "dialog");
    modal.setAttribute("aria-modal", "true");
    modal.setAttribute("aria-labelledby", "vdcTitle");
    modal.innerHTML =
      '<div class="vdc-backdrop" data-vdc-cancel></div>' +
      '<section class="vdc-card">' +
      '  <h2 class="vdc-title" id="vdcTitle"><i class="fa-solid fa-triangle-exclamation" aria-hidden="true"></i><span></span></h2>' +
      '  <div class="vad-delete">' +
      '    <p class="vad-delete-warn" data-vdc-msg></p>' +
      '    <label class="vad-delete-label" for="vdcInput">Onaylamak için <b>SİL</b> yazın:</label>' +
      '    <input class="vad-delete-input" id="vdcInput" type="text" autocomplete="off" spellcheck="false" autocapitalize="characters" maxlength="12">' +
      '  </div>' +
      '  <div class="vdc-actions">' +
      '    <button type="button" class="vdc-cancel" data-vdc-cancel>Vazgeç</button>' +
      '    <button type="button" class="vdc-ok" data-vdc-ok disabled><i class="fa-solid fa-trash-can" aria-hidden="true"></i> Kalıcı olarak sil</button>' +
      '  </div>' +
      '</section>';
    document.body.appendChild(modal);
    var input = modal.querySelector("#vdcInput"), ok = modal.querySelector("[data-vdc-ok]");
    input.addEventListener("input", function () { ok.disabled = normalize(input.value) !== "SİL"; });
    input.addEventListener("keydown", function (e) { if (e.key === "Enter" && !ok.disabled) { e.preventDefault(); finish(true); } });
    modal.addEventListener("click", function (e) {
      if (e.target.closest("[data-vdc-ok]")) { if (!ok.disabled) finish(true); return; }
      if (e.target.closest("[data-vdc-cancel]")) finish(false);
    });
    modal.addEventListener("keydown", function (e) {
      if (e.key === "Escape") { e.preventDefault(); finish(false); return; }
      if (e.key !== "Tab") return; // odak pencerede kalır
      var f = Array.prototype.filter.call(modal.querySelectorAll("input, button"), function (x) { return !x.disabled; });
      if (!f.length) return;
      var first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    });
    return modal;
  }

  function finish(result) {
    if (!modal || modal.hidden) return;
    modal.hidden = true;
    document.documentElement.classList.remove("vdc-open");
    var r = resolveFn; resolveFn = null;
    if (lastFocus && lastFocus.focus) try { lastFocus.focus(); } catch (_) {}
    if (r) r(result);
  }

  function ask(opts) {
    opts = opts || {};
    build();
    if (resolveFn) finish(false); // önceki açık pencere iptal sayılır
    modal.querySelector("#vdcTitle span").textContent = opts.title || "Kalıcı silme";
    modal.querySelector("[data-vdc-msg]").textContent = opts.message || "";
    var input = modal.querySelector("#vdcInput");
    input.value = "";
    modal.querySelector("[data-vdc-ok]").disabled = true;
    lastFocus = document.activeElement;
    modal.hidden = false;
    document.documentElement.classList.add("vdc-open");
    setTimeout(function () { try { input.focus(); } catch (_) {} }, 30);
    return new Promise(function (resolve) { resolveFn = resolve; });
  }

  window.VitaDeleteConfirm = { ask: ask, close: function () { finish(false); }, normalize: normalize };
})();

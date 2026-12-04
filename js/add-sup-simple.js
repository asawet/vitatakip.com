/* Takviye ekle penceresi: tek arama kutusu (ad veya barkod), canlı öneriler, fener düğmesi, titreşim geri bildirimi. */
(function () {
  "use strict";

  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]; }); }
  function lc(s) { return String(s || "").toLocaleLowerCase("tr-TR"); }
  /* Yalnızca TAKVİYE modülü: takviye kataloğu + takviye barkod önbelleği (Türkçe karakter duyarsız). İlaçlar burada çıkmaz. */
  var lastHits = [];

  function box() { return $("vsAddSuggest"); }
  function clearSuggest() { var b = box(); if (b) { b.classList.add("hidden"); b.innerHTML = ""; } }

  function search(value) {
    var b = box(); if (!b) return;
    var q = lc(value).trim();
    if (!q) { clearSuggest(); return; }
    var digits = q.replace(/\D/g, "");
    var rows = "";

    /* Barkod gibi görünüyorsa önce "bu barkodu ara" satırı */
    if (digits.length >= 8 && digits.length >= q.replace(/\s/g, "").length - 1) {
      rows += '<button type="button" class="vsa-sg" data-bc="' + esc(digits) + '"><span class="vsa-sg-ico"><i class="fa-solid fa-barcode"></i></span>' +
        '<span class="vsa-sg-t"><b>Barkodu ara</b><small>' + esc(digits) + '</small></span></button>';
    }
    lastHits = typeof searchVitaProducts === "function" ? searchVitaProducts("supplement", value, 6) : [];
    lastHits.forEach(function (it, i) {
      rows += '<button type="button" class="vsa-sg" data-sup-pick="' + i + '"><span class="vsa-sg-ico"><i class="fa-solid fa-capsules"></i></span>' +
        '<span class="vsa-sg-t"><b>' + esc(it.urunAdi) + '</b><small>' + esc([it.marka, it.form || it.etkenMadde].filter(Boolean).join(" · ") || (it._source === "cache" ? "Daha önce eklediğiniz" : "")) + '</small></span></button>';
    });
    if (!rows) {
      var aiOn = typeof window.vitaAiReachable === "function" && window.vitaAiReachable();
      rows = '<div class="vsa-sg-empty"><span><b>“' + esc(value.trim()) + '”</b> listede yok.</span>' +
        (aiOn ? '<button type="button" data-ai="1"><i class="fa-solid fa-wand-magic-sparkles" aria-hidden="true"></i> Yapay zekâya sor</button>' : '') +
        '<button type="button" data-own="1"><i class="fa-solid fa-pen" aria-hidden="true"></i> Bu adla elle ekle</button></div>';
    }
    b.innerHTML = rows;
    b.classList.remove("hidden");
  }

  function pick(barcode, name) {
    clearSuggest();
    if (typeof handleAddSupBarcodeDecoded === "function") handleAddSupBarcodeDecoded(barcode);
    var inp = $("addSupBarcodeInput");
    if (inp && name) inp.value = name;
  }

  /* Listeden seçilen takviye: barkodu varsa barkodla (öğrenme için), yoksa adla forma aktarılır. */
  function pickItem(index) {
    var it = lastHits[index];
    clearSuggest();
    if (!it) return;
    if (it.barcode && typeof handleAddSupBarcodeDecoded === "function") { handleAddSupBarcodeDecoded(it.barcode); return; }
    if (typeof handleAddSupBarcodeDecoded === "function") handleAddSupBarcodeDecoded(it.urunAdi);
    var inp = $("addSupBarcodeInput"); if (inp) inp.value = it.urunAdi;
  }

  /* Listede olmayan takviye adını yapay zekâya sor (js/app/18a-urun-modulleri.js askVitaAiForProductName) */
  var aiBusy = false;
  async function askAi() {
    if (aiBusy || typeof window.askVitaAiForProductName !== "function") return;
    var inp = $("addSupBarcodeInput"), typed = inp ? inp.value.trim() : "";
    clearSuggest();
    aiBusy = true;
    var fb = function (m, tone) { if (typeof showAddSupFeedback === "function") showAddSupFeedback(m, tone, true); };
    fb('<i class="fa-solid fa-circle-notch fa-spin"></i> “' + esc(typed) + '” yapay zekâya soruluyor…', "info");
    try {
      var r = await window.askVitaAiForProductName("supplement", typed);
      if (!r.ok) { fb(window.vitaAiNameAskMessage("supplement", r.reason), "warning"); return; }
      // Kart başlığı: "<etiket> tanıdı"
      var label = r.fromCatalog ? "Yapay zekâ + takviye listesi" : "Yapay zekâ (adla arama)";
      if (typeof window.applyAiBoxResultToSupplementForm === "function") window.applyAiBoxResultToSupplementForm(r.item, label, r.tur === "ilac" ? "medication" : "supplement");
    } finally { aiBusy = false; }
  }
  window.askAddSupAi = askAi;

  function useOwnName() {
    var inp = $("addSupBarcodeInput"), nm = $("manualSupName");
    if (nm && inp) { nm.value = inp.value.trim(); nm.dispatchEvent(new Event("input", { bubbles: true })); nm.focus(); }
    clearSuggest();
  }

  window.vsAddSearch = search;
  window.vsAddSearchKey = function (e) {
    if (e.key === "Escape") { clearSuggest(); return; }
    if (e.key !== "Enter") return;
    e.preventDefault();
    var first = box() && box().querySelector("[data-bc], [data-sup-pick]");
    if (first && first.hasAttribute("data-bc")) pick(first.getAttribute("data-bc"));
    else if (first) pickItem(Number(first.getAttribute("data-sup-pick")));
    else if (box() && box().querySelector("[data-own]")) useOwnName();
    else if (typeof handleAddSupBarcodeDecoded === "function") handleAddSupBarcodeDecoded(e.target.value);
  };

  document.addEventListener("click", function (e) {
    var sg = e.target.closest && e.target.closest("#vsAddSuggest [data-bc]");
    if (sg) { pick(sg.getAttribute("data-bc")); return; }
    var sp = e.target.closest && e.target.closest("#vsAddSuggest [data-sup-pick]");
    if (sp) { pickItem(Number(sp.getAttribute("data-sup-pick"))); return; }
    if (e.target.closest && e.target.closest("#vsAddSuggest [data-ai]")) { askAi(); return; }
    if (e.target.closest && e.target.closest("#vsAddSuggest [data-own]")) { useOwnName(); return; }
    if (!(e.target.closest && e.target.closest(".vsa-search, #vsAddSuggest"))) clearSuggest();
  });

  /* Barkod/ürün tanındığında: titreşim + forma kaydır */
  var origDecoded = window.handleAddSupBarcodeDecoded;
  if (typeof origDecoded === "function") {
    window.handleAddSupBarcodeDecoded = function () {
      try { if (navigator.vibrate) navigator.vibrate(60); } catch (_) {}
      var r = origDecoded.apply(this, arguments);
      setTimeout(function () {
        var nm = $("manualSupName");
        if (nm && nm.value) { try { nm.scrollIntoView({ behavior: "smooth", block: "center" }); } catch (_) {} }
      }, 250);
      return r;
    };
  }

  /* Modal her açılışında temiz başlasın */
  var origOpen = window.openAddSupplementModal;
  if (typeof origOpen === "function") {
    window.openAddSupplementModal = function () {
      var r = origOpen.apply(this, arguments);
      clearSuggest();
      var more = document.querySelector("#addSupplementModal .vsa-more"); if (more) more.open = false;
      var card = document.querySelector("#addSupplementModal .vsa-card"); if (card) card.scrollTop = 0;
      return r;
    };
  }

  /* Barkod kamerası araçları (ilaç ve takviye kamerası):
     - Kamera görüntüsü açılınca bir kez: sürekli odak + sürekli pozlama. Otomatik yakınlaştırma YOK: okuyucu kameranın
       tam çözünürlüğünde okuduğundan yakınlaştırma ayrıntı katmaz; Samsung'da 2× üstü uzak odaklı telefoto lense geçip
       bulandırıyordu (2026-11-29 cihaz videosu).
     - Fener ve yakınlaştırma (1× / 1,5× / 2×) düğmeleri: yalnız kamera destekliyorsa görünür; etiket gerçek değeri gösterir.
     - 8 sn okunmazsa ipucu: biraz uzaklaştırın / fener / fotoğrafını çekin (galeri düğmesi).
     Destek yoksa (ör. iPhone Safari odak/yakınlaştırma vermez) hiçbir şey değişmez. */
  function torchTrack(root) {
    var vids = root.querySelectorAll("video");
    for (var i = 0; i < vids.length; i++) {
      var s = vids[i].srcObject;
      if (s && s.getVideoTracks) { var t = s.getVideoTracks()[0]; if (t && t.readyState !== "ended") return t; }
    }
    return null;
  }
  var tuned = typeof WeakSet === "function" ? new WeakSet() : null;
  function capsOf(t) { try { return (t && t.getCapabilities && t.getCapabilities()) || {}; } catch (_) { return {}; } }
  function zoomSteps(c) { if (!c.zoom || !(c.zoom.max >= 1.5)) return []; var max = c.zoom.max, min = c.zoom.min || 1; return [Math.max(min, 1), Math.min(1.5, max), Math.min(2, max)].filter(function (z, i, a) { return a.indexOf(z) === i; }); }
  function zoomLabel(t) { var z = 1; try { z = (t.getSettings && t.getSettings().zoom) || 1; } catch (_) {} return (Math.round(z * 10) / 10).toString().replace(".", ",") + "×"; }
  function tune(t) {
    if (!t || (tuned && tuned.has(t))) return;
    if (tuned) tuned.add(t);
    var c = capsOf(t), adv = [];
    if (Array.isArray(c.focusMode) && c.focusMode.indexOf("continuous") > -1) adv.push({ focusMode: "continuous" });
    if (Array.isArray(c.exposureMode) && c.exposureMode.indexOf("continuous") > -1) adv.push({ exposureMode: "continuous" });
    adv.forEach(function (a) { try { t.applyConstraints({ advanced: [a] }).catch(function () {}); } catch (_) {} });
  }
  function setupScannerTools(wrapperId, boxSel, galleryBtnId) {
    var wrap = $(wrapperId); if (!wrap) return;
    var host = wrap.querySelector(boxSel) || wrap;
    var btn = host.querySelector(".vsa-torch");
    if (!btn) {
      btn = document.createElement("button");
      btn.type = "button"; btn.className = "vsa-torch hidden"; btn.setAttribute("aria-label", "Feneri aç/kapat");
      btn.innerHTML = '<i class="fa-solid fa-bolt"></i>';
      host.appendChild(btn);
      var on = false;
      btn.addEventListener("click", function () {
        var t = torchTrack(wrap); if (!t) return;
        on = !btn.classList.contains("on"); // durum düğmeden okunur: kamera kapanıp açılınca bayrak düğmeyle uyumsuz kalmasın
        t.applyConstraints({ advanced: [{ torch: on }] }).then(function () { btn.classList.toggle("on", on); }).catch(function () { on = btn.classList.contains("on"); });
      });
    }
    var zbtn = host.querySelector(".vsa-zoom");
    if (!zbtn) {
      zbtn = document.createElement("button");
      zbtn.type = "button"; zbtn.className = "vsa-zoom hidden"; zbtn.setAttribute("aria-label", "Yakınlaştırmayı değiştir");
      host.appendChild(zbtn);
      zbtn.addEventListener("click", function () {
        var t = torchTrack(wrap); if (!t) return;
        var steps = zoomSteps(capsOf(t)); if (steps.length < 2) return;
        var cur = 1; try { cur = (t.getSettings && t.getSettings().zoom) || 1; } catch (_) {}
        var i = steps.findIndex(function (z) { return Math.abs(z - cur) < 0.05; });
        var next = steps[(i + 1) % steps.length];
        t.applyConstraints({ advanced: [{ zoom: next }] }).then(function () { zbtn.textContent = zoomLabel(t); }).catch(function () {});
      });
    }
    var hint = host.querySelector(".vsa-scan-hint");
    if (!hint && galleryBtnId) {
      hint = document.createElement("p"); hint.className = "vsa-scan-hint hidden"; hint.setAttribute("role", "status");
      hint.innerHTML = '<span>Okunmuyor mu? Telefonu biraz uzaklaştırın (barkod net görünsün), ışığı artırın ya da </span>';
      var g = document.createElement("button"); g.type = "button"; g.textContent = "barkodun fotoğrafını seçin";
      g.addEventListener("click", function () { var gb = $(galleryBtnId); if (gb) gb.click(); });
      hint.appendChild(g); host.appendChild(hint);
    }
    var hintTimer = null, lastTrack = null;
    var check = function () {
      var t = torchTrack(wrap), c = capsOf(t);
      var torchOk = !!c.torch, zoomOk = zoomSteps(c).length > 1;
      if (t) tune(t);
      /* Yalnızca durum gerçekten değişirse DOM'a dokun (aksi halde gözlemci sonsuz döngüye girer) */
      if (btn.classList.contains("hidden") === torchOk) btn.classList.toggle("hidden", !torchOk);
      if (!torchOk && btn.classList.contains("on")) btn.classList.remove("on");
      if (zbtn.classList.contains("hidden") === zoomOk) zbtn.classList.toggle("hidden", !zoomOk);
      if (zoomOk) { var lab = zoomLabel(t); if (zbtn.textContent !== lab) zbtn.textContent = lab; } // her turda gerçek değer (eskiden ilk değerde takılı kalıyordu)
      if (t !== lastTrack) { // yeni kamera açıldı: 8 sn içinde okunmazsa ipucu
        lastTrack = t; clearTimeout(hintTimer);
        if (hint && !hint.classList.contains("hidden")) hint.classList.add("hidden");
        if (t && hint) hintTimer = setTimeout(function () { if (torchTrack(wrap) === t && !wrap.classList.contains("hidden")) hint.classList.remove("hidden"); }, 8000);
      }
    };
    /* Yalnızca video eklenip çıkarıldığında kontrol et; sınıf değişimlerini izleme */
    new MutationObserver(check).observe(wrap, { childList: true, subtree: true });
    setInterval(function () { if (!wrap.classList.contains("hidden")) check(); }, 1200);
  }
  function setupTorch(wrapperId, boxSel) { setupScannerTools(wrapperId, boxSel, ""); }
  function init() {
    setupScannerTools("addSupCameraViewportWrapper", ".vsa-cam-box", "btnAddSupBarcodeGallery");
    setupScannerTools("addMedCamera", ".vsa-cam-box", "btnAddMedBarcodeGallery");
    setupTorch("scannerChannelPanelCamera", "#barcodeCameraViewport");
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true }); else init();
})();

/* İlaç kontrolü çekmecesi: ad yazınca öneriler (reçeteli ilaç veritabanından) */
(function () {
  "use strict";
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]; }); }
  function lc(s) { return String(s || "").toLocaleLowerCase("tr-TR"); }
  function box() { return $("vsMedSuggest"); }
  function clear() { var b = box(); if (b) { b.classList.add("hidden"); b.innerHTML = ""; } }

  window.vsMedSearch = function (value) {
    var b = box(); if (!b) return;
    var q = lc(value).trim();
    if (q.length < 2) { clear(); return; }
    /* Yalnızca İLAÇ modülü: ilaç kataloğu + ilaç barkod önbelleği (Türkçe karakter duyarsız). Takviyeler burada çıkmaz. */
    var hits = typeof searchVitaProducts === "function" ? searchVitaProducts("medication", value, 6) : [];
    if (!hits.length) {
      b.innerHTML = '<div class="vsa-sg-empty"><span><b>“' + esc(value.trim()) + '”</b> listede yok.</span><button type="button" data-med-own="1"><i class="fa-solid fa-plus" aria-hidden="true"></i> Bu adla ekle</button></div>';
    } else {
      b.innerHTML = hits.map(function (d) {
        return '<button type="button" class="vsa-sg" data-med="' + esc(d.urunAdi) + '"><span class="vsa-sg-ico rx"><i class="fa-solid fa-prescription-bottle-medical"></i></span>' +
          '<span class="vsa-sg-t"><b>' + esc(d.urunAdi) + '</b><small>' + esc([d.etkenMadde, d.kategori].filter(Boolean).join(" · ")) + '</small></span></button>';
      }).join("");
    }
    b.classList.remove("hidden");
  };

  document.addEventListener("click", function (e) {
    var t = e.target.closest && e.target.closest("#vsMedSuggest [data-med], #vsMedSuggest [data-med-own]");
    if (t) {
      var inp = $("quickAddMedInput");
      var chosen = t.getAttribute("data-med") || (inp ? inp.value.trim() : "");
      clear();
      /* Seçim sade "İlaç ekle" penceresini açar: kullanım sıklığı seçilip "Ben bu ilacı kullanıyorum" ile kaydedilir. */
      if (typeof openAddMedicationModal === "function") {
        if (inp) inp.value = "";
        openAddMedicationModal();
        var name = $("addMedName"); if (name) name.value = chosen;
        var s = $("addMedSearchInput"); if (s) s.value = chosen;
        if (t.getAttribute("data-med") && typeof window.applyVitaMedicationCatalogName === "function") window.applyVitaMedicationCatalogName(chosen);
      } else {
        if (inp) inp.value = chosen;
        if (typeof addQuickMedicationFromInput === "function") addQuickMedicationFromInput();
      }
      return;
    }
    if (!(e.target.closest && e.target.closest(".vsd-input, #vsMedSuggest"))) clear();
  });
})();

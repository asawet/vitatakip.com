/* Pencere (diyalog) erişilebilirliği — ortak yardımcı (2026-12-04 QA: #profileModal, #eNabizModal).
   VitaDialog.opened(modal, { focus, onEscape }) : aria-hidden="false", odak pencereye (focus: öğe ya da seçici; yoksa ilk
     odaklanabilir öğe), Tab/Shift+Tab pencere içinde döner, onEscape verilmişse Escape onu çağırır (verilmezse Escape
     pencereyi kapatmaz: ör. ilk girişteki zorunlu profil sihirbazı). Açan öğe hatırlanır.
   VitaDialog.closed(modal) : aria-hidden="true", odak pencereyi açan öğeye geri döner.
   Rol/etiket (role="dialog", aria-modal, aria-labelledby) index.html'de yazılıdır; bu dosya yalnız davranışı ekler. */
(function () {
  "use strict";
  var stack = []; // { modal, opener, onEscape }
  var FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]):not([type="hidden"]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

  function visible(el) { return !!(el && el.getClientRects().length) && getComputedStyle(el).visibility !== "hidden"; }
  function focusables(modal) { return Array.prototype.filter.call(modal.querySelectorAll(FOCUSABLE), visible); }
  function top() { return stack[stack.length - 1]; }
  function indexOf(modal) { for (var i = 0; i < stack.length; i++) if (stack[i].modal === modal) return i; return -1; }

  function opened(modal, opts) {
    if (!modal) return;
    opts = opts || {};
    modal.setAttribute("aria-hidden", "false");
    var i = indexOf(modal);
    var entry = i >= 0 ? stack.splice(i, 1)[0] : { modal: modal, opener: document.activeElement };
    entry.onEscape = typeof opts.onEscape === "function" ? opts.onEscape : null;
    stack.push(entry);
    var want = opts.focus;
    setTimeout(function () {
      if (top() !== entry) return;
      if (modal.contains(document.activeElement) && document.activeElement !== modal) return; // kullanıcı zaten içeride
      var el = typeof want === "string" ? modal.querySelector(want) : want;
      if (!el || !visible(el)) el = focusables(modal)[0];
      if (!el) { if (!modal.hasAttribute("tabindex")) modal.setAttribute("tabindex", "-1"); el = modal; }
      try { el.focus({ preventScroll: true }); } catch (_) {}
    }, 60);
  }

  function closed(modal) {
    if (!modal) return;
    modal.setAttribute("aria-hidden", "true");
    var i = indexOf(modal);
    if (i < 0) return;
    var entry = stack.splice(i, 1)[0];
    var opener = entry.opener;
    if (opener && opener !== document.body && document.contains(opener) && visible(opener)) {
      setTimeout(function () { if (!top() || !top().modal.contains(document.activeElement)) try { opener.focus({ preventScroll: true }); } catch (_) {} }, 0);
    }
  }

  document.addEventListener("keydown", function (e) {
    var t = top();
    if (!t) return;
    if (!document.contains(t.modal) || getComputedStyle(t.modal).display === "none") { stack.pop(); return; }
    if (e.key === "Escape") {
      if (t.onEscape) { e.preventDefault(); e.stopPropagation(); t.onEscape(); }
      return;
    }
    if (e.key !== "Tab") return;
    var list = focusables(t.modal);
    if (!list.length) { e.preventDefault(); return; }
    var first = list[0], last = list[list.length - 1], a = document.activeElement;
    if (!t.modal.contains(a)) { e.preventDefault(); first.focus(); }
    else if (e.shiftKey && (a === first || a === t.modal)) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && a === last) { e.preventDefault(); first.focus(); }
  }, true);

  window.VitaDialog = { opened: opened, closed: closed, _stack: function () { return stack.map(function (s) { return s.modal.id; }); } };
})();

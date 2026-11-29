/* SUNUM REHBERİ (üniversite sunumu, ~10 dk): hesaba özel adım adım tanıtım kartı.
   Hangi hesap hangi rehberi görür:
   - yönetici (profiles.is_admin)            → "yonetici": boş uygulamanın tanıtımı + yönetici paneli (~2 dk)
   - demo hesap (kayıt bilgisi demo_rehber)  → "hasta1" | "hasta2" | "doktor" (hesaplar kayıtta bu bilgiyle açıldı)
   Başka hiçbir hesapta görünmez. Rehber içeriği gizli değildir (yalnız gösterim kısıtı); veri yetkisi sunucuda.
   Kart: altta küçük, katlanır. Ekranda yalnız adım adı ve tek cümle görünür; konuşma notları "Notlarım" ile açılır
   (projeksiyonda izleyici görmesin diye kapalı başlar). "Göster": ilgili ekranı açar ve yeri vurgular. */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var q = function (sel) { try { return document.querySelector(sel); } catch (_) { return null; } };
  var nav = function (v) { try { if (typeof navigateToView === "function") navigateToView(v); } catch (_) {} };
  var home = function (i) { nav("view-home"); try { if (window.VitaHomeTabs) VitaHomeTabs.show(i); } catch (_) {} };
  var shield = function () { home(0); setTimeout(function () { var d = q("#conflictShieldAlertBanner details"); if (d) { d.open = true; window.vitaShieldBannerOpen = true; } }, 250); };
  var clickPatient = function (part) {
    var b = Array.prototype.find.call(document.querySelectorAll("#vdpPatientList .vdp-patient"), function (x) { return x.textContent.indexOf(part) >= 0; });
    if (b) b.click();
  };

  var GUIDES = {
    yonetici: {
      who: "Yönetici · boş uygulama", min: 2,
      steps: [
        { title: "VitaTakip nedir?", say: "Takviye, ilaç, tahlil ve belirtiyi tek yerde izleyen ücretsiz web uygulaması.",
          go: function () { home(0); }, targets: ["#view-home h2", "#mobile-nav-view-home"], sec: 25,
          notes: ["Sorun: insanlar takviyeyi rastgele kullanıyor; tahlil sonucu, ilaç ve takviye etkileşimi kimsenin önünde birlikte durmuyor.",
            "Çözüm: telefona yüklenebilen web uygulaması (PWA). Mağaza gerekmez, çevrimdışı çalışır.",
            "Tanı koymaz; kararı hekime bırakır. Bu cümleyi altta her ekranda görüyorsunuz."] },
        { title: "Gizlilik önce", say: "Veri önce cihazda kalır; bulut hesabı isteğe bağlıdır.",
          go: function () { nav("view-settings"); }, targets: ["#view-settings h2"], sec: 20,
          notes: ["İki kullanım: hesapsız (yalnız bu cihaz) ya da bulut hesabı (cihazlar arası eşitleme, doktorla paylaşım).",
            "Takma adla kayıt: e-posta zorunlu değil; şifre unutulursa tek kullanımlık kurtarma kodu.",
            "Sunucu kuralı: herkes yalnız kendi verisini görür; doktor yalnız izin veren hastasını. 75 saldırı denemesiyle test edildi."] },
        { title: "İlk adımlar: 4 adımlık kılavuz", say: "Yeni kullanıcıyı profil → tahlil → belirti → sonuç sırasıyla yönlendirir.",
          go: function () { try { if (typeof openOnboardingModal === "function") openOnboardingModal(); } catch (_) {} }, targets: [], sec: 20,
          notes: ["Kılavuz ilerlemeyi kullanıcının kendi gezintisiyle sayar (4/4).",
            "Profil bilgisi (yaş, kilo, kronik hastalık, ilaç) su hedefini, eGFR'yi ve uyarıları kişiselleştirir.",
            "Pencereyi kapatıp sonraki adıma geçin."] },
        { title: "Takviye eklemek: barkod, katalog, yapay zekâ", say: "Kutuyu okut ya da adını yaz; bulunamazsa kutu fotoğrafından yapay zekâ bulur.",
          go: function () { try { if (typeof openAddSupplementModal === "function") openAddSupplementModal(); } catch (_) {} }, targets: ["#addSupBarcodeInput"], sec: 25,
          notes: ["Türkiye takviye kataloğu + TİTCK ruhsatlı ilaç listesi cihazda aranır (ilaç barkodu dışarı gönderilmez).",
            "Topluluk barkodları: bir kullanıcının öğrettiği barkod yapay zekâ ile kutu fotoğrafından teyit edilince herkeste tanınır.",
            "Sayfayı kapatıp devam edin."] },
        { title: "Yönetici paneli", say: "Doktor onayı, geri bildirimler, hata kayıtları ve barkod denetimi tek yerde.",
          go: function () { try { if (typeof closeAddSupplementModal === "function") closeAddSupplementModal(); } catch (_) {} nav("view-admin"); var t = q('[data-admin-tab="doctors"]'); if (t) t.click(); },
          targets: ["#vadTab-doctors", '[data-admin-tab="doctors"]'], sec: 20,
          notes: ["Doktor hesapları kimlik doğrulanınca onaylanır; onaysız doktor hasta verisi göremez, istek gönderemez.",
            "Geri bildirimler ve uygulamadaki hatalar buraya düşer (e-posta yerine).",
            "Yönetici hastaların sağlık kaydının İÇERİĞİNİ göremez; yalnız hesap bilgisi."] },
        { title: "Sıradaki: dolu bir hasta hesabı", say: "Şimdi gerçek kullanım: demo hasta hesabına geçiyoruz.",
          go: function () { home(0); }, targets: [], sec: 10,
          notes: ["Çıkış yapın (sağ üst ad → Çıkış) ve demo_ayse ile giriş yapın (şifre sunum notlarınızda).",
            "Girişten sonra alttaki 'Sunum' düğmesine dokunun: o hesabın rehberi açılır."] }
      ]
    },
    hasta1: {
      who: "Demo hasta 1 · Ayşe (takviye kullanıcısı)", min: 3,
      steps: [
        { title: "Günlük çizelge", say: "Bugün alınacak takviyeler saat sırasıyla; su hedefi kiloya göre.",
          go: function () { home(0); }, targets: ["#guideDailyProtocolTarget", "#view-home h2"], sec: 30,
          notes: ["Ayşe 29 yaşında, yorgunluk ve saç dökülmesi şikâyeti var; D vitamini, B12 ve demir kullanıyor.",
            "Aldım işaretle → kutudaki adet düşer; 5 gün kalınca 'kutu bitiyor' uyarısı ve bildirim gelir.",
            "Buzdolabı çizelgesi: tek tuşla yazdırılabilir haftalık plan."] },
        { title: "Etkileşim uyarısı", say: "Demir ile kalsiyum aynı saatte alınırsa emilim düşer; uygulama uyarır.",
          go: shield, targets: ["#conflictShieldAlertBanner details"], sec: 25,
          notes: ["Kural tabanlı uyarılar kaynaklıdır (NIH ODS vb.); her uyarının yanında kaynağı açılır.",
            "Öneri: aralarına en az 2 saat koyun; saati tek dokunuşla değiştirilebilir."] },
        { title: "Tahliller ve gidişat", say: "e-Nabız PDF'i yüklenir ya da elle yazılır; önceki sonuçla karşılaştırılır.",
          go: function () { nav("view-labs"); }, targets: ["#labSummaryHero", "#labAddChoices"], sec: 35,
          notes: ["PDF tamamen cihazda okunur; sunucuya gönderilmez.",
            "D vitamini 14 → 19: yükseliyor ama hâlâ düşük. Ferritin 9 → 14: sınırda.",
            "Referans dışı değer kaydedilince 'kontrol ölçümü hatırlatıcısı' önerilir (8–12 hafta)."] },
        { title: "NeyimVar? — belirtiden teste", say: "Seçilen belirtiler hangi tahlillere bakılması gerektiğini gösterir.",
          go: function () { nav("view-neyim"); }, targets: ["#guideNeyimTarget"], sec: 30,
          notes: ["Tanı koymaz; 'şu belirtilerle şu testlere bakılır' der.",
            "Emin olunamayan belirtide (?) düğmesi örnek görsel açar (dilde yanma gibi)."] },
        { title: "Klinik Analiz", say: "Dikkat isteyen değerler ve doktora sorulacak hazır sorular.",
          go: function () { nav("view-clinical-results"); }, targets: ["#vsHero", "#vitaSimpleHost .vs-tabs"], sec: 30,
          notes: ["Tahlil + belirti + kullanılan takviye birlikte değerlendirilir.",
            "'Doktora sorulacaklar' listesi panoya kopyalanır ya da rapora eklenir."] },
        { title: "Doktora tek sayfa rapor", say: "Yazdır, PDF kaydet, paylaşım kartı ya da HL7 FHIR dosyası.",
          go: function () { nav("view-report"); try { if (window.VitaDoctors) VitaDoctors.setReportTab("report"); } catch (_) {} }, targets: ["#reportTab-report", "#reportTabs"], sec: 25,
          notes: ["FHIR: hastane sistemlerinin okuyabildiği uluslararası sağlık veri biçimi.",
            "Sıradaki: kronik ilaç kullanan ikinci hasta (demo_mehmet)."] }
      ]
    },
    hasta2: {
      who: "Demo hasta 2 · Mehmet (kronik ilaç)", min: 2.5,
      steps: [
        { title: "İlaçlarım", say: "Reçeteli ilaçlar saatleriyle; aç/tok bilgisi ve aldım işareti.",
          go: function () { home(1); }, targets: ["#todayMedsCard", "#todayMedsList"], sec: 30,
          notes: ["Mehmet 64 yaşında: tiroit (levotiroksin), kan sulandırıcı (varfarin) ve diyabet (metformin).",
            "İlaç TİTCK listesinden barkodla eklenir; etken madde ve ilaç sınıfı (ATC) otomatik gelir.",
            "Kalem düğmesi: doz ve saat sonradan düzenlenir."] },
        { title: "İlaç–takviye çakışmaları", say: "Kan sulandırıcı + Omega-3: kanama riski. Levotiroksin + kalsiyum: 4 saat ara.",
          go: shield, targets: ["#conflictShieldAlertBanner details"], sec: 35,
          notes: ["Bu, uygulamanın en önemli güvenlik özelliği: hasta takviyeyi kendi başına eklediğinde ilacıyla çakışmayı hemen görür.",
            "Metformin uzun süre B12'yi düşürür → tahlilde B12 düşük çıktı; analiz bunu ilişkilendirir."] },
        { title: "Hatırlatma ve bildirim", say: "Uygulama kapalıyken de doz saatinde telefona bildirim gelir.",
          go: function () { home(1); }, targets: ["#todayMedsCard"], sec: 20,
          notes: ["Web Push: sunucudaki zamanlayıcı her dakika saati gelen dozları bulur, şifreli bildirim yollar.",
            "Kutu bitiyor, kontrol tahlili ve doktor notu da bildirim olarak gelir."] },
        { title: "Doktorum", say: "Doktora izin kodla verilir; doktorun notu ve hastanın yanıtı burada.",
          go: function () { try { if (window.VitaDoctors) VitaDoctors.open(); } catch (_) {} }, targets: ["#doctorList", "#doctorNotesList", "#doctorNotesMirrorBox"], sec: 35,
          notes: ["İzin istendiğinde geri alınır; geri alınınca doktor hiçbir veriyi göremez.",
            "'Doktoruma notlarım': hasta yazar, doktora bildirim gider ('yeni not' rozeti).",
            "Sıradaki: doktorun gözünden (demo_drzeynep)."] }
      ]
    },
    doktor: {
      who: "Demo doktor · Dr. Zeynep", min: 2.5,
      steps: [
        { title: "Doktor paneli", say: "Onaylı doktor rozeti ve doktor kodu: hasta bu kodla izin verir.",
          go: function () { nav("view-doctor"); }, targets: ["#vdpVerifiedBadge", "#vdpDoctorCode"], sec: 25,
          notes: ["Doktor hesabı yönetici onayından sonra çalışır; onaysız doktor hasta göremez.",
            "Doktor da takma adla hastaya erişim isteği gönderebilir; hasta kabul ederse bağlanır."] },
        { title: "Hasta listesi", say: "İzin veren hastalar; yeni not ve yanıtlar rozetle görünür.",
          go: function () { nav("view-doctor"); }, targets: ["#vdpPatientList"], sec: 20,
          notes: ["Liste yalnız izin veren hastalardan oluşur (sunucu kuralı; arayüz gizlemesi değil).",
            "İki hasta: Ayşe (takviye) ve Mehmet (kronik ilaç)."] },
        { title: "Hastanın verisi", say: "Profil, takviye, ilaç ve önceki değerle karşılaştırmalı tahlil tablosu.",
          go: function () { nav("view-doctor"); clickPatient("Mehmet"); }, targets: ["#vdpDetail", "#vdpDetailPanel"], sec: 35,
          notes: ["Doktor hastanın verisini yalnız okur; değiştiremez.",
            "B12 düşüklüğü + metformin: muayenede sorulacak konu hazır."] },
        { title: "Not yazma ve yazışma", say: "Doktor not yazar, hasta yanıtlar; ikisine de bildirim gider.",
          go: function () { nav("view-doctor"); clickPatient("Mehmet"); }, targets: ["#vdpNoteForm", "#vdpNoteList"], sec: 30,
          notes: ["Canlı deneme: kısa bir not yazıp kaydedin; Mehmet'in telefonuna bildirim düşer.",
            "Kapanış: VitaTakip hastayı bilinçlendirir, doktora düzenli veri getirir; tanı ve tedavi hekimdedir. Teşekkürler!"] }
      ]
    }
  };

  var key = null, idx = 0, open = false, notesOpen = false, lastUid = null, hlEls = [];
  var store = function () { return "vitatakip_sunum_" + key + "_" + (lastUid || ""); };
  function save() { try { localStorage.setItem(store(), JSON.stringify({ i: idx })); } catch (_) {} }
  function restore() { try { var v = JSON.parse(localStorage.getItem(store()) || "null"); idx = v && v.i >= 0 && v.i < GUIDES[key].steps.length ? v.i : 0; } catch (_) { idx = 0; } }

  function clearHl() { hlEls.forEach(function (e) { e.classList.remove("vsr-hl"); }); hlEls = []; }
  function highlight(step) {
    clearHl();
    var first = null;
    (step.targets || []).forEach(function (sel) { var e = q(sel); if (e && e.getClientRects().length) { e.classList.add("vsr-hl"); hlEls.push(e); if (!first) first = e; } });
    if (first) try { first.scrollIntoView({ behavior: "smooth", block: "center" }); } catch (_) {}
  }

  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function render() {
    var host = $("vitaSunumCard");
    if (!key) { if (host) host.remove(); var nb = $("drawer-nav-sunum"); if (nb) nb.classList.add("hidden"); clearHl(); return; }
    var nb2 = $("drawer-nav-sunum"); if (nb2) nb2.classList.remove("hidden");
    if (!host) { host = el("div", "vsr"); host.id = "vitaSunumCard"; host.setAttribute("role", "region"); host.setAttribute("aria-label", "Sunum rehberi"); document.body.appendChild(host); }
    host.textContent = "";
    var g = GUIDES[key], st = g.steps[idx];
    host.classList.toggle("is-min", !open);
    if (!open) {
      var pill = el("button", "vsr-pill"); pill.type = "button";
      pill.appendChild(el("i", "fa-solid fa-microphone")); pill.appendChild(el("span", null, " Sunum " + (idx + 1) + "/" + g.steps.length));
      pill.addEventListener("click", function () { open = true; render(); });
      host.appendChild(pill); return;
    }
    var head = el("div", "vsr-head");
    head.appendChild(el("span", "vsr-who", g.who + " · ~" + String(g.min).replace(".", ",") + " dk"));
    var mn = el("button", "vsr-x", "–"); mn.type = "button"; mn.title = "Küçült"; mn.setAttribute("aria-label", "Sunum kartını küçült");
    mn.addEventListener("click", function () { open = false; clearHl(); render(); });
    head.appendChild(mn); host.appendChild(head);
    var dots = el("div", "vsr-dots"); g.steps.forEach(function (_, i) { var d = el("span", i === idx ? "is-on" : i < idx ? "is-done" : ""); dots.appendChild(d); }); host.appendChild(dots);
    host.appendChild(el("strong", "vsr-title", (idx + 1) + ". " + st.title));
    host.appendChild(el("p", "vsr-say", st.say));
    var nt = el("button", "vsr-notes-btn", (notesOpen ? "▾ " : "▸ ") + "Notlarım (~" + st.sec + " sn)"); nt.type = "button";
    nt.setAttribute("aria-expanded", String(notesOpen));
    nt.addEventListener("click", function () { notesOpen = !notesOpen; render(); });
    host.appendChild(nt);
    if (notesOpen) { var ul = el("ul", "vsr-notes"); st.notes.forEach(function (n) { ul.appendChild(el("li", null, n)); }); host.appendChild(ul); }
    var row = el("div", "vsr-row");
    var prev = el("button", "vsr-btn", "‹ Geri"); prev.type = "button"; prev.disabled = idx === 0;
    prev.addEventListener("click", function () { go(idx - 1); });
    var show = el("button", "vsr-btn is-main", "Göster"); show.type = "button";
    show.addEventListener("click", function () { run(); });
    var next = el("button", "vsr-btn", idx === g.steps.length - 1 ? "Bitti ✓" : "İleri ›"); next.type = "button";
    next.addEventListener("click", function () { if (idx === g.steps.length - 1) { open = false; clearHl(); idx = 0; save(); render(); } else go(idx + 1); });
    row.appendChild(prev); row.appendChild(show); row.appendChild(next); host.appendChild(row);
  }
  function run() { var st = GUIDES[key].steps[idx]; try { st.go(); } catch (_) {} setTimeout(function () { highlight(st); }, 450); setTimeout(function () { highlight(st); }, 1400); }
  function go(i) { var n = GUIDES[key].steps.length; idx = Math.max(0, Math.min(n - 1, i)); save(); render(); run(); }

  async function detect() {
    var uid = typeof activeUserId !== "undefined" ? activeUserId : null;
    var cloud = window.VitaCloud && uid && VitaCloud.isCloudUserId && VitaCloud.isCloudUserId(uid);
    var k = null;
    if (cloud) {
      var p = VitaCloud.cachedProfile ? VitaCloud.cachedProfile(uid) : null;
      if (p && p.is_admin) k = "yonetici";
      else {
        try { var s = await VitaCloud.getSession(); var md = s && s.user && s.user.id === uid ? s.user.user_metadata || {} : {}; if (GUIDES[md.demo_rehber] && md.demo_rehber !== "yonetici") k = md.demo_rehber; } catch (_) {}
      }
    }
    if (k !== key || uid !== lastUid) { key = k; lastUid = uid; open = false; notesOpen = false; clearHl(); if (key) restore(); render(); }
  }

  window.VitaSunum = {
    open: function () { if (!key) return false; open = true; render(); run(); return true; },
    current: function () { return key; },
    step: function () { return idx; },
    go: function (i) { if (key) { open = true; go(i); } },
    guides: GUIDES,
    _detect: detect
  };
  document.addEventListener("vita:cloud-session", function () { setTimeout(detect, 300); });
  document.addEventListener("vita:cloud-profile", function () { setTimeout(detect, 100); });
  function start() { detect(); setInterval(function () { var uid = typeof activeUserId !== "undefined" ? activeUserId : null; if (uid !== lastUid) detect(); }, 2500); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();

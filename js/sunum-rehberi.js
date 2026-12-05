/* HESABA ÖZEL REHBER KARTI (adım adım, altta küçük katlanır kart). Hangi hesap hangi rehberi görür:
   - yönetici (profiles.is_admin)          → "tanitim": Uygulama Tanıtımı — bölüm bölüm uygulamanın ne yaptığı
                                              (tahlil PDF/elle, belirtiler ve görsel örnekler, analiz, rapor, ayarlar…)
   - HER doktor hesabı (account_type)      → "doktor": Doktor Rehberi — doktor panelinin kullanımı (kalıcı özellik)
   - demo hasta (kayıt bilgisi demo_rehber) → "hasta1" | "hasta2": Vaka Rehberi — O HASTAYA özgü "neden?":
                                              uygulama neden bu uyarıyı verdi, neden bu testleri önerdi. Gerekçeler
                                              uygulamanın o hasta için ürettiği metinlerden alındı (2026-11-29).
   Başka hesapta görünmez (sıradan hasta: yok). İçerik gizli değildir; veri yetkisi sunucuda.
   Ekranda adım adı + tek cümle görünür; ayrıntı/konuşma notları "Notlarım"/"Ayrıntı" ile açılır (kapalı başlar).
   "Göster": önceki adımın açtığı pencereleri kapatır, ilgili ekranı açar ve yeri vurgular. */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var q = function (sel) { try { return document.querySelector(sel); } catch (_) { return null; } };
  var visible = function (id) { var e = $(id); return !!e && !e.classList.contains("hidden") && e.getClientRects().length > 0; };
  var nav = function (v) { try { if (typeof navigateToView === "function") navigateToView(v); } catch (_) {} };
  var home = function (i) { nav("view-home"); try { if (window.VitaHomeTabs) VitaHomeTabs.show(i); } catch (_) {} };
  var shield = function () { home(0); setTimeout(function () { var d = q("#conflictShieldAlertBanner details"); if (d) { d.open = true; window.vitaShieldBannerOpen = true; } }, 250); };
  var clinical = function (tabText) {
    nav("view-clinical-results");
    setTimeout(function () {
      var t = Array.prototype.find.call(document.querySelectorAll("#vitaSimpleHost .vs-tabs button, #vitaSimpleHost [role=tab]"), function (b) { return b.textContent.trim().indexOf(tabText) === 0; });
      if (t) t.click();
    }, 200);
  };
  var labs = function () { nav("view-labs"); };
  var openLater = function (sel, startsWith) { setTimeout(function () { document.querySelectorAll(sel).forEach(function (d) { var sm = d.querySelector("summary"); if (!startsWith || (sm && sm.textContent.trim().indexOf(startsWith) === 0)) d.open = true; }); }, 450); };
  var doctors = function () { try { if (window.VitaDoctors) VitaDoctors.open(); } catch (_) {} };
  var doctorView = function (firstPatient) {
    nav("view-doctor");
    if (firstPatient) setTimeout(function () { var b = q("#vdpPatientList .vdp-patient"); if (b && !b.classList.contains("is-active")) b.click(); }, 300);
  };
  // Önceki adımın açtığı pencereler kapanır (görsel örnek, kılavuz, ekleme sayfaları, e-Nabız penceresi)
  function cleanup() {
    try { var c = q(".vita-visual-overlay:not([hidden]) .vita-visual-close"); if (c) c.click(); } catch (_) {}
    try { if (visible("onboardingModal") && typeof closeOnboardingModal === "function") closeOnboardingModal(); } catch (_) {}
    try { if (visible("eNabizModal") && typeof closeENabizModal === "function") closeENabizModal(); } catch (_) {}
    try { if (visible("view-add-supplement") && typeof closeAddSupplementModal === "function") closeAddSupplementModal(); } catch (_) {}
    try { if (visible("view-add-medication") && typeof closeAddMedicationModal === "function") closeAddMedicationModal(); } catch (_) {}
  }

  var GUIDES = {
    /* ---------- Uygulama Tanıtımı (yalnız yönetici hesabı; uygulama boşken anlatılır) ---------- */
    tanitim: {
      label: "Uygulama Tanıtımı", icon: "fa-microphone", who: "Uygulama Tanıtımı · bölüm bölüm", min: 4, notesLabel: "Notlarım",
      steps: [
        { title: "Ana sayfa", say: "Günün özeti: takviye ve ilaç çizelgesi, su hedefi, belirti takibi.",
          go: function () { home(0); }, targets: ["#view-home h2", "#mobile-nav-view-home"], sec: 25,
          notes: ["VitaTakip; takviye, ilaç, tahlil ve belirtileri tek yerde toplayan, telefona yüklenebilen ücretsiz web uygulaması (PWA).",
            "Üstte selamlama, yaş evresi ve VKİ; altında günlük su hedefi (kiloya göre 35 ml/kg + takviye payı).",
            "Altta her ekranda: 'Tanı koymaz; karar hekiminizindir.'"] },
        { title: "Profil", say: "Yaş, boy, kilo, kronik hastalık ve ilaçlar: bütün hesaplar buna göre kişiselleşir.",
          go: function () { home(0); }, targets: ["#headerProfileButton"], sec: 20,
          notes: ["Sağ üstteki ad → profil. Yaş evresi besin hedeflerini, kilo su hedefini, kreatinin + yaş + cinsiyet eGFR'yi belirler.",
            "Kronik hastalık/ilaç (kan sulandırıcı, metformin, levotiroksin…) seçilince ilaç–takviye uyarıları açılır."] },
        { title: "Takviye eklemek", say: "Kutunun barkodunu okut, adını yaz ya da kutu fotoğrafından yapay zekâ bulsun.",
          go: function () { try { if (typeof openAddSupplementModal === "function") openAddSupplementModal(); } catch (_) {} }, targets: ["#addSupBarcodeInput"], sec: 30,
          notes: ["Barkod: kamera ya da galeriden; Türkiye takviye kataloğu cihazda aranır. Bulunamazsa açık ürün kataloğu, o da yoksa kutu fotoğrafı (yapay zekâ).",
            "Doz, saat (sabah/öğle/akşam), aç-tok ve kutudaki adet girilir: kutu bitmeden 5 gün önce uyarı gelir.",
            "Topluluk barkodları: bir kullanıcının öğrettiği barkod, yapay zekâ kutu fotoğrafıyla teyit edince herkeste tanınır."] },
        { title: "İlaç eklemek", say: "Reçeteli ilaç TİTCK listesinden barkodla bulunur; saat ve aç/tok bilgisi girilir.",
          go: function () { try { if (typeof openAddMedicationModal === "function") openAddMedicationModal(); } catch (_) {} }, targets: ["#addMedFindSection", "#addMedSearchInput"], sec: 25,
          notes: ["Ruhsatlı ilaç listesi (TİTCK) cihazda; ilaç barkodu sağlık verisi olduğu için dışarı gönderilmez.",
            "Etken madde ve ilaç sınıfı (ATC) otomatik gelir → takviyelerle çakışma kontrolü buradan beslenir.",
            "Günde 1–3 kez, belirli günler ya da gerektiğinde; eklenen ilaç sonradan kalem düğmesiyle düzenlenir."] },
        { title: "Emniyet Kalkanı", say: "İlaç ile takviye çakışırsa ana sayfada kırmızı uyarı çıkar; nedeni ve çözümü yazar.",
          go: function () { home(0); }, targets: ["#guideDailyProtocolTarget", "#view-home h2"], sec: 20,
          notes: ["Uygulama boşken görünmez; ilk çakışan ilaç/takviye eklenince belirir (demo hastalarda göstereceğiz).",
            "Örnek: levotiroksin + kalsiyum (4 saat ara), kan sulandırıcı + Omega-3 (kanama), demir + kalsiyum (emilim).",
            "'Akşam dilimine taşı' gibi tek dokunuşla çözüm; kaynakları (NIH ODS vb.) açılabilir."] },
        { title: "Tahliller: e-Nabız PDF", say: "e-Nabız'dan indirilen tahlil PDF'i yüklenir; değerler otomatik okunur.",
          go: labs, targets: ["#labAddChoices"], sec: 30,
          notes: ["e-Nabız → Tahlillerim → ilgili tarih → PDF indir; uygulamada 'e-Nabız PDF yükle'.",
            "PDF tamamen cihazda okunur, sunucuya gönderilmez. Laboratuvarın kendi referans aralıkları da alınır.",
            "Hangi değerler okunduysa kaydetmeden önce gösterilir; yanlış okunan düzeltilebilir."] },
        { title: "Tahliller: elle giriş", say: "PDF yüklenemezse değerler tarihleriyle elle yazılır.",
          go: function () { labs(); setTimeout(function () { var m = $("labManualEntry"); if (m) { m.open = true; m.classList.add("lab-manual-on"); } }, 250); }, targets: ["#labManualEntry"], sec: 20,
          notes: ["D vitamini, B12, ferritin, hemoglobin, kreatinin, TSH… ve daha fazlası; tahlil tarihi seçilir.",
            "Her kayıt 'Geçmiş'e eklenir; 'Grafik' sekmesi değerin zaman içindeki gidişatını çizer.",
            "Referans dışı değer kaydedilince 8–12 hafta sonrası için kontrol ölçümü hatırlatıcısı önerilir."] },
        { title: "NeyimVar? — belirtiler", say: "Şikâyetler kısa adımlarla seçilir; tahlillerle birlikte değerlendirilir.",
          go: function () { nav("view-neyim"); }, targets: ["#guideNeyimTarget"], sec: 25,
          notes: ["Belirtiler gruplu: yorgunluk, saç-tırnak, sinir sistemi, ağız-dil, kas-kemik…",
            "Tanı koymaz; 'bu belirtilerle şu testlere bakılır' der ve acil durum belirtilerinde (ani tek taraflı uyuşma gibi) 112'yi hatırlatır."] },
        { title: "Görsel örnekler", say: "Emin olunamayan belirtide (?) düğmesi örnek fotoğraf ve açıklama açar.",
          go: function () { nav("view-neyim"); setTimeout(function () { try { if (window.showVitaVisualReference) showVitaVisualReference("tongue"); } catch (_) {} }, 300); },
          targets: ["#vitaVisualReferenceImage"], sec: 20,
          notes: ["Örnek: dilde yanma ve kızarıklık (glossit) → B12, folat, demir eksikliğiyle ilişkili olabilir.",
            "Ağız kenarı çatlakları, tırnak değişiklikleri gibi görsellerle kullanıcı belirtiyi doğru seçer."] },
        { title: "Klinik Analiz", say: "Tahlil + belirti + kullanılan takviye birlikte yorumlanır: Özet, Testler, Destek.",
          go: function () { clinical("Özet"); }, targets: ["#vsHero", "#vitaSimpleHost .vs-tabs", "#view-clinical-results h2", "#mobile-nav-view-clinical-results"], sec: 30,
          notes: ["Özet: dikkat isteyen değerler ve tahliller arası ilişkiler (örn. düşük hemoglobin + düşük ferritin).",
            "Testler: neden hangi ek testin konuşulabileceği (gerekçesiyle) + kan verme öncesi hazırlık.",
            "Destek: besin kaynakları; takviye formu ve dozu otomatik verilmez, hekimle belirlenir.",
            "'Doktora sorulacaklar': görüşmeye hazır soru listesi. (Boşken dolu değil; demo hastada göstereceğiz.)"] },
        { title: "Rapor ve Doktorum", say: "Tek sayfa doktor raporu; doktora kodla izin verilir, doktor not yazar.",
          go: function () { nav("view-report"); try { if (window.VitaDoctors) VitaDoctors.setReportTab("report"); } catch (_) {} }, targets: ["#reportTabs", "#reportTab-report"], sec: 25,
          notes: ["Rapor: yazdır / PDF, paylaşım kartı ve HL7 FHIR dosyası (hastane sistemlerinin okuyabildiği biçim).",
            "Doktorum: hasta onaylı doktorun kodunu girer → doktor kayıtları salt okur, not yazar; izin istenince geri alınır.",
            "'Doktoruma notlarım': hastanın doktora yazdıkları; doktora bildirim gider."] },
        { title: "Ayarlar ve gizlilik", say: "Bulut hesabı, yedek, bildirimler, tema ve yazı boyutu.",
          go: function () { nav("view-settings"); }, targets: ["#settingsSectionAccount", "#settingsSectionBackup", "#settingsSectionNotifications"], sec: 25,
          notes: ["Hesap gerekli: kayıtlar önce cihaza yazılır (internetsiz de çalışır), hesapla AB'deki (Frankfurt) buluta eşitlenir; telefon ve bilgisayarda aynı kayıtlar (iki cihazda aynı anda eklenenler birleşir).",
            "Gerçek e-postayla kayıt; şifre unutulursa e-postaya sıfırlama bağlantısı gelir. Sunucuda herkes yalnız kendi verisini görür.",
            "Bildirimler açıksa ilaç saati, kutu bitiyor ve kontrol tahlili uygulama kapalıyken de gelir."] },
        { title: "Yönetici paneli", say: "Doktor onayı, kullanıcılar, geri bildirim, hata kayıtları ve barkod denetimi.",
          go: function () { nav("view-admin"); var t = q('[data-admin-tab="doctors"]'); if (t) t.click(); }, targets: ['[data-admin-tab="doctors"]', "#vadTab-doctors"], sec: 25,
          notes: ["Doktor hesabı kimlik doğrulanınca onaylanır; onaysız doktor hasta göremez.",
            "Geri bildirimler ve uygulamadaki hatalar buraya düşer; yönetici sağlık kayıtlarının İÇERİĞİNİ göremez.",
            "Sıradaki: dolu bir hasta hesabında gerçek bir vaka (demo_ayse)."] }
      ]
    },

    /* ---------- Vaka Rehberi: Ayşe (demo_ayse) ---------- */
    hasta1: {
      label: "Vaka: Ayşe", icon: "fa-comment-medical", who: "Vaka Rehberi · Ayşe Yılmaz, 29", min: 3.5, notesLabel: "Notlarım",
      steps: [
        { title: "Vaka: Ayşe, 29 yaşında", say: "Yorgunluk, saç dökülmesi, üşüme ve tırnak kırılması; dört takviye kullanıyor.",
          go: function () { home(0); }, targets: ["#symptomDailyCheck", "#view-home h2"], sec: 25,
          notes: ["Takviyeler: D3 1000 IU, B12 1000 mcg, Demir 80 mg, Kalsiyum 600 mg — hepsi sabah 09:00'da.",
            "Belirtiler: sabah yorgunluğu, saç dökülmesi, el-ayak üşümesi, tırnak kırılması.",
            "Uygulama her gün 'Belirtileriniz hâlâ var mı?' diye sorar; geçen belirti kayıttan düşer."] },
        { title: "Neden kırmızı uyarı?", say: "Demir ile kalsiyum aynı sabah dilimindeler: kalsiyum demirin emilimini azaltır.",
          go: shield, targets: ["#conflictShieldAlertBanner details"], sec: 30,
          notes: ["Gerekçe: kalsiyum, demirin bağırsaktaki taşıyıcısını (DMT1) ortak kullanır; aynı öğünde demir emilimi düşer.",
            "Çözüm önerisi: ikisini en az 3–4 saat ayırmak — 'Akşam dilimine taşı' tek dokunuşla yapar.",
            "Ferritini zaten düşük bir hastada bu, demir takviyesinin boşa gitmesi demek."] },
        { title: "Tahlil gidişatı", say: "Ağustos'ta 5 değer referans dışıydı, Kasım'da 3: iyileşiyor ama bitmedi.",
          go: labs, targets: ["#labSummaryHero", "#labAddChoices"], sec: 25,
          notes: ["D vitamini 14 → 19 ng/mL, ferritin 9 → 14 ng/mL, hemoglobin 11,4 → 11,9 g/dL: hepsi yükseliyor, hâlâ düşük.",
            "B12 180 → 240 pg/mL: referansa girdi ama alt sınıra yakın (sınırda).",
            "'Grafik' sekmesi gidişatı çizer; önceki değer her satırda yanında görünür."] },
        { title: "Neden bu değerler 'dikkat'?", say: "Düşük hemoglobin + düşük ferritin birlikte: erken demir eksikliği düşündürür.",
          go: function () { clinical("Özet"); }, targets: ["#vsHero", "#vitaSimpleHost .vs-tabs"], sec: 30,
          notes: ["Dikkat isteyen 4 değer: D vitamini 19 (düşük), ferritin 14 (düşük), hemoglobin 11,9 (düşük), B12 240 (sınırda).",
            "Tahliller arası ilişki: hemoglobin düşük, MCV normal, ferritin düşük → 'erken ya da karma demir eksikliği olabilir'.",
            "B12 sınırda + folat normal: folat B12 eksikliğinin kansızlık bulgusunu maskeleyebilir → folat takviyesinden önce B12 hekimle değerlendirilir.",
            "D düşük ama kalsiyum normal: kalsiyum kanda sıkı düzenlenir; normal olması D düşüklüğünü önemsiz yapmaz."] },
        { title: "Neden bu testler öneriliyor?", say: "Her ek test bir soruya yanıt arar; gerekçesi testin yanında yazar.",
          go: function () { clinical("Testler"); openLater("#vsTests details", "Belirtilerinize"); }, targets: ["#vsTests"], sec: 40,
          notes: ["Ferritin düşük + saç dökülmesi → serum demiri ve TIBC (demir eksikliğini doğrulamak için).",
            "Ferritin düşük → CRP: iltihap ferritini yükseltip eksikliği gizleyebilir; CRP bunu ayırır.",
            "Hemoglobin düşük → retikülosit (kemik iliği yanıtı). D vitamini düşük → PTH ve ALP (kemik metabolizması).",
            "B12 sınırda → metilmalonik asit ve homosistein (doku düzeyinde B12 eksikliğini gösterir).",
            "Belirtilerden: yorgunluk + saç dökülmesi + üşüme → TSH ve serbest T4 (tiroit); tırnak kırılması → çinko."] },
        { title: "Neden 8–12 hafta sonra kontrol?", say: "Takviyenin etkisi haftalar içinde görülür; uygulama tarih önerir ve hatırlatır.",
          go: function () { clinical("Testler"); openLater("#vsRecheck"); }, targets: ["#vsRecheck", "#vitaRecheckCard"], sec: 20,
          notes: ["D vitamini, B12, ferritin ve hemoglobin için kontrol genellikle 8–12 hafta sonra; zamanı hekim belirler.",
            "'Hatırlatıcı kur': hesapta saklanır, günü gelince bildirim gelir; takvime eklenebilir (sonuç değerleri yazılmaz)."] },
        { title: "Destek ve doktora sorulacaklar", say: "Besinle destek seçenekleri; doz otomatik verilmez, hekimle konuşulacak sorular hazır.",
          go: function () { clinical("Destek"); }, targets: ["#vitaSimpleHost .vs-tabs", "#vsHero"], sec: 25,
          notes: ["Demir: kırmızı et, baklagil; bitkisel demir C vitaminiyle daha iyi emilir, çay-kahve yemekten 1–2 saat sonra.",
            "D vitamini: asıl kaynak güneş; besin tek başına düzeltmeyebilir.",
            "'Doktora sorulacaklar' (9 soru) panoya kopyalanır ya da rapora eklenir."] },
        { title: "Doktor ne dedi?", say: "Dr. Zeynep'in notu uygulamanın uyarısıyla örtüşüyor: demiri ayır, 8 hafta sonra kontrol.",
          go: doctors, targets: ["#doctorNotesList", "#doctorNotesMirrorBox"], sec: 25,
          notes: ["Ayşe'nin sorusu: 'Demiri kalsiyumla aynı anda içmem sorun olur mu?' ('Doktoruma notlarım').",
            "Doktorun notu: demiri kalsiyumdan en az 2 saat ayrı, C vitaminli içecekle; 8 hafta sonra ferritin ve hemogram.",
            "Mesaj: uygulama hekimin yerini almaz; hastayı muayeneye hazırlıklı ve doğru soruyla gönderir."] }
      ]
    },

    /* ---------- Vaka Rehberi: Mehmet (demo_mehmet) ---------- */
    hasta2: {
      label: "Vaka: Mehmet", icon: "fa-comment-medical", who: "Vaka Rehberi · Mehmet Kaya, 64", min: 3.5, notesLabel: "Notlarım",
      steps: [
        { title: "Vaka: Mehmet, 64 yaşında", say: "Tiroit, kan sulandırıcı ve diyabet ilacı kullanıyor; üç takviye de almış.",
          go: function () { home(1); }, targets: ["#todayMedsCard", "#todayMedsList"], sec: 25,
          notes: ["İlaçlar: Levotiron 100 mcg (07:00, aç), Coumadin 5 mg (20:00), Glifor 1000 mg (08:30 ve 20:00, tok).",
            "Takviyeler: Omega-3 (09:00), Kalsiyum + D3 (08:00), Magnezyum (21:00).",
            "Belirtiler: el-ayak uyuşması, unutkanlık, denge güçlüğü."] },
        { title: "Neden kritik uyarı: tiroit ilacı", say: "Kalsiyum, levotiroksinle aynı sabah diliminde: ilacın emilimini düşürür.",
          go: shield, targets: ["#conflictShieldAlertBanner details"], sec: 30,
          notes: ["Gerekçe: kalsiyum, magnezyum, demir gibi metal iyonları levotiroksini bağırsakta bağlar → emilim azalır, tiroit kontrolü bozulabilir.",
            "Çözüm önerisi: takviyeleri ilaçtan en az 4 saat sonra — 'Öğle dilimine taşı'. Magnezyum akşamda: uygun.",
            "Toplam 7 uyarı, 1'i kritik."] },
        { title: "Neden kanama uyarısı?", say: "Coumadin + Omega-3: kanama süresi uzayabilir; K vitamini takviyesi ise INR'yi bozar.",
          go: shield, targets: ["#conflictShieldAlertBanner details"], sec: 25,
          notes: ["Gerekçe: yüksek doz EPA/DHA trombosit kümelenmesini azaltır; kan sulandırıcıyla birlikte kanama riski artar.",
            "Öneri: Omega-3 dozunu hekime danışmadan artırmamak, morarma/kanamayı izlemek.",
            "Varfarinde K vitamini (K2), yüksek doz E vitamini, Q10, sarımsak/ginkgo da etkileşir — uygulama bunları da yakalar."] },
        { title: "Neden B12 düştü?", say: "Uzun süreli metformin B12 emilimini azaltır: B12 245'ten 190'a düşmüş.",
          go: labs, targets: ["#labSummaryHero"], sec: 25,
          notes: ["Uygulama 'Metformin kullanıyorsunuz ama günlük planınızda B12 yok' uyarısını tahlilden ÖNCE de verir.",
            "Tahlil bunu doğruladı: B12 4 ayda 245 → 190 pg/mL (düşük). D vitamini 18 → 24: yükseliyor, hâlâ düşük.",
            "50 yaş sonrası mide asidi azalır; B12 emilimi zaten düşebilir."] },
        { title: "Neden acil uyarısı çıktı?", say: "Uyuşma ve denge güçlüğü: ani başlarsa inme olabilir, 112. Yavaş seyirse B12 ilişkisi.",
          go: function () { clinical("Özet"); openLater("#vsSafety .vs-safety-urgent details"); }, targets: ["#vsSafety .vs-safety-urgent", "#vsSafety .vs-safety-box"], sec: 30,
          notes: ["Ani ya da tek taraflı uyuşma, konuşma/görme bozukluğu → 112 (inme). Yavaş seyreden uyuşma → hekim muayenesi.",
            "Denge güçlüğü + düşük B12: ağır B12 eksikliği omuriliği etkileyebilir (subakut kombine dejenerasyon) → takviyeyle izlenmez, nöroloji muayenesi gerekir.",
            "Kan sulandırıcı kullanıldığı için 'antikoagülan güvenlik filtresi': sistem D3/K2 formu veya doz seçmez."] },
        { title: "Neden bu testler öneriliyor?", say: "B12 düşüklüğünü doğrulamak, uyuşmanın diğer nedenlerini ayırmak için.",
          go: function () { clinical("Testler"); openLater("#vsTests details", "Belirtilerinize"); }, targets: ["#vsTests"], sec: 35,
          notes: ["B12 düşük → metilmalonik asit (MMA) ve homosistein: eksikliğin doku düzeyinde olup olmadığını gösterir.",
            "Uyuşma → açlık kan şekeri / HbA1c: diyabetik sinir hasarıyla (nöropati) B12 eksikliğini ayırmak için.",
            "Unutkanlık → TSH ve serbest T4: levotiroksin dozu yeterli mi? Ayrıca ferritin.",
            "D vitamini düşük → PTH ve ALP. Kontrol ölçümü 8–12 hafta sonra."] },
        { title: "Doktorla yazışma", say: "Mehmet sorusunu yazdı, doktor uygulamanın uyarılarıyla aynı noktaya dikkat çekti.",
          go: doctors, targets: ["#doctorNotesList", "#doctorNotesMirrorBox"], sec: 30,
          notes: ["Mehmet: 'Akşamları ayaklarımda uyuşma oluyor. Balık yağını Coumadin ile kullanmamda sakınca var mı?'",
            "Dr. Zeynep: B12 düşmüş, metformin emilimi azaltabilir; Omega-3 + Coumadin kanama eğilimini artırabilir, önce INR.",
            "Mehmet'in yanıtı: perşembe INR'ye gidecek, balık yağını bırakmış. Her mesajda karşı tarafa bildirim gider."] }
      ]
    },

    /* ---------- Doktor Rehberi (HER doktor hesabı) ---------- */
    doktor: {
      label: "Doktor Rehberi", icon: "fa-user-doctor", who: "Doktor Rehberi · paneli kullanmak", min: 3, notesLabel: "Ayrıntı",
      steps: [
        { title: "Doktor paneli", say: "Hastalarınızın paylaştığı takviye, ilaç, tahlil ve belirtileri buradan okursunuz.",
          go: function () { doctorView(false); }, targets: ["#vdpTitle", "#vdpDoctorName"], sec: 20,
          notes: ["Hasta kayıtları salt okunur; değiştiremezsiniz. Tanı ve tedavi kararı sizdedir.",
            "Hastalar yalnız izin verdikleri kayıtları paylaşır; izin geri alınınca erişim hemen biter."] },
        { title: "Hesap onayı", say: "Doktor hesabı kimlik doğrulandıktan sonra onaylanır; onaysız hesap hasta göremez.",
          go: function () { doctorView(false); }, targets: ["#vdpVerifiedBadge", "#vdpPendingNote"], sec: 20,
          notes: ["Onay beklerken bu ekranda 'Hesabınız onay bekliyor' yazar; onay yöneticiden gelir.",
            "Onaylanınca 'Onaylı' rozeti görünür ve hastalar sizi onaylı doktor listesinde bulur."] },
        { title: "Doktor kodunuz", say: "Kodu hastanıza verin: hasta Rapor > Doktorum'da girince size izin vermiş olur.",
          go: function () { doctorView(false); }, targets: ["#vdpDoctorCode", "#vdpCopyCode"], sec: 20,
          notes: ["Kopyala düğmesiyle kodu mesajla gönderebilirsiniz.",
            "Hasta sizi adınızla 'Onaylı doktorlar' listesinden de bulup izin verebilir."] },
        { title: "Hastayı davet etmek", say: "Hastanın e-posta adresini yazın; hasta kabul edince listeye eklenir.",
          go: function () { doctorView(false); }, targets: ["#vdpInviteBox", "#vdpInviteInput"], sec: 20,
          notes: ["Hasta kabul edene kadar hiçbir kaydını göremezsiniz; reddederse istek düşer.",
            "Gönderdiğiniz istekler 'Gönderilen istekler' altında bekler; isterseniz geri çekersiniz."] },
        { title: "Hasta listesi", say: "İzin veren hastalarınız; yeni not ve yanıtlar rozetle görünür.",
          go: function () { doctorView(false); }, targets: ["#vdpPatientList", "#vdpRefreshBtn"], sec: 20,
          notes: ["Liste sunucu kuralıyla oluşur: başka hiçbir hastanın kaydı size gelmez.",
            "Hasta 'Doktoruma notlarım'ı güncelleyince 'yeni not' rozeti ve bildirim gelir."] },
        { title: "Hastanın kayıtları", say: "Profil, takviye, ilaç, belirtiler ve önceki değerle karşılaştırmalı tahlil tablosu.",
          go: function () { doctorView(true); }, targets: ["#vdpDetail", "#vdpDetailPanel"], sec: 30,
          notes: ["Tahlilde parantez içi 'önceki' değer gidişatı gösterir; referans laboratuvarın raporundan, yoksa genel aralık.",
            "'Hastanın doktora notları': hastanın size yazdığı şikâyet ve sorular.",
            "Takviye ve ilaç listesi saatleriyle: çakışmaları muayenede konuşabilirsiniz."] },
        { title: "Not yazmak ve yazışma", say: "Hastaya not yazın; hasta yanıtlar, ikinize de bildirim gider.",
          go: function () { doctorView(true); }, targets: ["#vdpNoteForm", "#vdpNoteList"], sec: 25,
          notes: ["Örnek: kontrol tarihi, tahlil isteği, doz konuşması. Hasta notu Rapor > Doktorum'da görür.",
            "Notunuzu düzenleyebilir ya da silebilirsiniz; hastanın yanıtları notun altında görünür."] },
        { title: "Bildirimler ve gizlilik", say: "Bildirimleri açın: yeni not, yanıt ve izin değişikliklerinden haberdar olun.",
          go: function () { nav("view-settings"); }, targets: ["#settingsSectionNotifications"], sec: 20,
          notes: ["Ayarlar > Bildirimler: uygulama kapalıyken de telefona gelir.",
            "Veri yetkisi sunucudadır; yönetici bile hastaların sağlık kaydı içeriğini göremez."] }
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
    var nl = $("drawer-nav-sunum-label"); if (nl) nl.textContent = GUIDES[key].label;
    if (!host) { host = el("div", "vsr"); host.id = "vitaSunumCard"; host.setAttribute("role", "region"); host.setAttribute("aria-label", "Rehber"); document.body.appendChild(host); }
    host.textContent = "";
    var g = GUIDES[key], st = g.steps[idx];
    host.classList.toggle("is-min", !open);
    if (!open) {
      var pill = el("button", "vsr-pill"); pill.type = "button";
      pill.appendChild(el("i", "fa-solid " + g.icon)); pill.appendChild(el("span", null, " " + g.label + " " + (idx + 1) + "/" + g.steps.length));
      pill.addEventListener("click", function () { open = true; render(); });
      host.appendChild(pill); return;
    }
    var head = el("div", "vsr-head");
    head.appendChild(el("span", "vsr-who", g.who + " · ~" + String(g.min).replace(".", ",") + " dk"));
    var mn = el("button", "vsr-x", "–"); mn.type = "button"; mn.title = "Küçült"; mn.setAttribute("aria-label", "Rehber kartını küçült");
    mn.addEventListener("click", function () { open = false; clearHl(); render(); });
    head.appendChild(mn); host.appendChild(head);
    var dots = el("div", "vsr-dots"); g.steps.forEach(function (_, i) { var d = el("span", i === idx ? "is-on" : i < idx ? "is-done" : ""); dots.appendChild(d); }); host.appendChild(dots);
    host.appendChild(el("strong", "vsr-title", (idx + 1) + ". " + st.title));
    host.appendChild(el("p", "vsr-say", st.say));
    var nt = el("button", "vsr-notes-btn", (notesOpen ? "▾ " : "▸ ") + g.notesLabel + " (~" + st.sec + " sn)"); nt.type = "button";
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
  function run() { var st = GUIDES[key].steps[idx]; cleanup(); try { st.go(); } catch (_) {} setTimeout(function () { highlight(st); }, 450); setTimeout(function () { highlight(st); }, 1400); }
  function go(i) { var n = GUIDES[key].steps.length; idx = Math.max(0, Math.min(n - 1, i)); save(); render(); run(); }

  async function detect() {
    var uid = typeof activeUserId !== "undefined" ? activeUserId : null;
    var cloud = window.VitaCloud && uid && VitaCloud.isCloudUserId && VitaCloud.isCloudUserId(uid);
    var k = null;
    if (cloud) {
      var p = VitaCloud.cachedProfile ? VitaCloud.cachedProfile(uid) : null;
      if (p && p.is_admin) k = "tanitim";                          // Uygulama Tanıtımı: yalnız yönetici
      else if (p && p.account_type === "doctor") k = "doktor";     // Doktor Rehberi: her doktor hesabı
      else {                                                       // Vaka Rehberi: yalnız demo hastalar
        try { var s = await VitaCloud.getSession(); var md = s && s.user && s.user.id === uid ? s.user.user_metadata || {} : {}; if (md.demo_rehber === "hasta1" || md.demo_rehber === "hasta2") k = md.demo_rehber; } catch (_) {}
      }
    }
    if (k !== key || uid !== lastUid) {
      key = k; lastUid = uid; open = false; notesOpen = false; clearHl();
      if (key) {
        restore();
        // Bu cihazda bu hesapta ilk kez: kart açık gelir (yerini aramak gerekmesin); sonra küçük düğme olarak kalır
        var seenKey = "vitatakip_sunum_goruldu_" + key + "_" + (uid || "");
        try { if (!localStorage.getItem(seenKey) && localStorage.getItem("vitatakip_rehber_otomatik") !== "kapali") { open = true; localStorage.setItem(seenKey, "1"); } } catch (_) {}
      }
      render();
    }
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

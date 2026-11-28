window.VitaAIChat = VitaAIChat;
    VitaAIChat.setRuntimeStatus((typeof isVitaAIAvailable === "function" ? isVitaAIAvailable() : Boolean(getGeminiApiKey())) ? "UNVERIFIED" : "CONFIGURATION_REQUIRED");
    window.addEventListener("offline", () => VitaAIChat.setRuntimeStatus("OFFLINE"));
    window.addEventListener("online", () => VitaAIChat.setRuntimeStatus((typeof isVitaAIAvailable === "function" ? isVitaAIAvailable() : Boolean(getGeminiApiKey())) ? "UNVERIFIED" : "CONFIGURATION_REQUIRED"));
    document.addEventListener("keydown", event => {
      if (event.key === "Escape" && !document.getElementById("doctorQuestionsModal")?.classList.contains("hidden")) {
        VitaAIChat.closeDoctorQuestions();
      }
    });
    window.setAIProvider = setAIProvider;

    window.updateAIProviderUI = updateAIProviderUI;
    window.startBarcodeCameraScan = startBarcodeCameraScan;
    window.stopBarcodeCameraScan = stopBarcodeCameraScan;
    window.handleBarcodePhotoSelected = handleBarcodePhotoSelected;
    window.decodeBarcodeFromPhoto = decodeBarcodeFromPhoto;
    window.analyzeMedicationPhotoWithAI = analyzeMedicationPhotoWithAI;
    window.showLabReferenceGuide = showLabReferenceGuide;
    window.closeLabReferenceGuide = closeLabReferenceGuide;
    window.toggleCompactMode = toggleCompactMode;
    window.setCDSSScheduleDays = setCDSSScheduleDays;
    window.setBarcodeScheduleDays = setBarcodeScheduleDays;

    /* NEYİMVAR? SAYFASINDAKİ YAPAY ZEKA KLİNİK SENTEZ RAPORU FONKSİYONU */
    async function generateAIClinicalSummary() {
      const card = document.getElementById("aiClinicalSummaryCard");
      const textContainer = document.getElementById("aiSummaryTextContainer");
      const btn = document.getElementById("btnGenerateAiSummary");
      if (!card || !textContainer) return;

      const origBtnHtml = btn ? btn.innerHTML : "";
      if (btn) {
        btn.disabled = true;
        btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> <span>Klinik Sentez Üretiliyor...</span>`;
      }

      card.classList.remove("hidden");
      card.style.display = "block";
      textContainer.innerHTML = `<span class="text-teal-300 animate-pulse"><i class="fa-solid fa-circle-notch fa-spin mr-1.5"></i> VitaAI laboratuvar, eGFR ve anamnez verilerinizi sentezliyor...</span>`;
      let usedLocalFallback = false;

      try {
        const prompt = "Hastanın profilini, CKD-EPI eGFR sonucunu, girilen TÜM tahlillerini (ALT dahil) birbirleriyle ilişkilendirerek ve varsa önceki ölçümlerle karşılaştırarak, ilaçlarını ve semptom anamnezini EN FAZLA 4 kısa paragrafta özetle. Tam olarak şu üç başlığı kullan: 1. Durum Tespiti 2. Önerilen Form & Saat Optimizasyonu 3. Zorunlu Hekim Uyarısı. Doz reçete etme; yalnızca hekimle görüşülebilecek form ve zamanlama başlıklarını belirt. ALT > 50 U/L ise hepatik güvenlik uyarısını açıkça ekle. Tanı ve tedavi kararlarının uzman hekim tarafından verileceğini açıkça vurgula.";
        let htmlResult = "";
        try {
          htmlResult = await VitaAIChat.callSelectedAI(prompt, false);
        } catch (e) {
          usedLocalFallback = true;
          const p = state.user || defaultUserProfile;
          const findings = state.lastCDSS?.findings || [];
          const egfr = state.lastCDSS?.egfrResult;
          const labs = state.labValues || {};
          const altWarning = Number(labs.alt) > 50 ? `<p class="rounded-lg bg-amber-50 border border-amber-200 p-2 text-amber-900"><strong>⚠️ Hepatik Güvenlik Uyarısı:</strong> ALT ${labs.alt} U/L. Hekim değerlendirmesi gereklidir.</p>` : "";
          const fallbackReason = e && e.aiPrivacyDeclined
            ? "Veri paylaşım onayı verilmedi; sağlık verileri Google'a gönderilmedi. Yerel klinik sentez devreye girdi."
            : "Yerel klinik sentez hazırlandı.";
          htmlResult = `<div class="mb-2 rounded-xl border border-sky-200 bg-sky-50 p-2.5 text-sky-900"><strong><i class="fa-solid fa-arrows-rotate"></i> Otomatik yerel yanıt</strong><p>${escapeHtmlText(fallbackReason)}</p></div><p><strong>1. Durum Tespiti:</strong> <strong>${escapeHtmlText(p.name || 'Hasta')}</strong> (${escapeHtmlText(p.age)} yaş, ${p.gender === 'E' ? 'Erkek' : 'Kadın'}, ${escapeHtmlText(p.weight)} kg, VKİ: ${escapeHtmlText(p.bmi)}) için yerel sentez hazırlanmıştır. ${egfr ? `CKD-EPI eGFR: ${escapeHtmlText(egfr.egfr)} mL/dk/1.73m² (Evre ${escapeHtmlText(egfr.stage)}). ` : ''}${findings.length ? findings.map(f => escapeHtmlText(f.title)).join('; ') + '. ' : ''}Mevcut veriler klinik öyküyle birlikte yorumlanmalıdır.</p>${window.VitaLabInsights && VitaLabInsights.hasAnyLab() ? `<div class="mt-1"><strong>Girilen tüm tahliller:</strong>${VitaLabInsights.labsHtml()}${VitaLabInsights.relationsHtml() ? `<div class="mt-1"><strong>Tahliller arası ilişkiler ve değişim:</strong>${VitaLabInsights.relationsHtml()}</div>` : ""}</div>` : ""}<p><strong>2. Önerilen Form &amp; Saat Optimizasyonu:</strong> Takviyelerin formu ve zamanlaması; tahliller, ilaçlar, böbrek/karaciğer işlevleri ve ürün etiketi incelenerek hekim veya eczacıyla kararlaştırılmalıdır. Kendi kendinize doz değiştirmeyin.</p>${altWarning}<p><strong>3. Zorunlu Hekim Uyarısı:</strong> Bu yerel özet tanı ya da reçete değildir. Takviye başlatma, bırakma veya doz değiştirme kararını uzman hekimle verin.</p>`;
        }

        textContainer.innerHTML = htmlResult;

        const repAiCard = document.getElementById("repHekimAiSummaryCard");
        const repAiText = document.getElementById("repHekimAiSummaryText");
        if (repAiCard && repAiText) {
          repAiText.innerHTML = htmlResult;
          const repAiMeta = document.getElementById("repHekimAiSummaryMeta");
          if (repAiMeta) repAiMeta.textContent = `${new Date().toLocaleString("tr-TR")} tarihinde ${usedLocalFallback ? "VitaTakip yerel motoru" : "yapay zekâ"} tarafından, girilen verilerden üretilmiştir. Tanı veya tedavi önerisi değildir; hekim doğrulaması gerekir.`;
          repAiCard.classList.remove("hidden");
          repAiCard.style.display = "block";
        }
        if (window.SoundEffects) SoundEffects.playSuccess();
        if (usedLocalFallback) {
          showToast("Yerel Sentez Hazır", "VitaTakip yerel klinik motoru kullanıldı.", "info");
        } else {
          showToast("AI Sentezi Hazır", "Klinik doğal dil özeti oluşturuldu.", "success");
        }
      } catch (err) {
        textContainer.innerHTML = `<span class="text-rose-400 font-bold">⚠️ Sentez Hatası:</span> ${escapeHtmlText(err && err.message ? err.message : "Bilinmeyen hata")}`;
        showToast("Hata", "Sentez oluşturulamadı.", "error");
      } finally {
        if (btn) {
          btn.disabled = false;
          btn.innerHTML = origBtnHtml;
        }
      }
    }

    function installVitaUsabilityEnhancements() {
      // Dinamik olarak oluşturulan butonlar dahil tüm dokunma hedeflerine hafif basılma geri bildirimi.
      document.addEventListener("pointerdown", event => {
        const target = event.target && event.target.closest ? event.target.closest("button, [role='button'], .anamnesis-card") : null;
        if (target && !target.disabled) target.classList.add("vita-is-pressed");
      }, { passive: true });
      // Bırakma düğmenin dışında olabilir (basılı sürükleme): basılı görünen her öğe temizlenir
      // (pointerleave kabarcıklanmadığı için document üzerinde hiç tetiklenmiyordu)
      ["pointerup", "pointercancel"].forEach(type => {
        document.addEventListener(type, () => {
          document.querySelectorAll(".vita-is-pressed").forEach(el => el.classList.remove("vita-is-pressed"));
        }, { passive: true });
      });

      // Tahlil alanları yazıldıkça yalnızca oturum açmış kullanıcının taslağı ve gelişim grafiği güncellenir.
      document.addEventListener("input", event => {
        const target = event.target;
        if (target && VITATAKIP_LAB_DRAFT_FIELDS.some(([id]) => id === target.id)) {
          saveLabDraft();
          if (window.VitaRechartsDashboard && typeof window.VitaRechartsDashboard.renderAll === "function") {
            window.VitaRechartsDashboard.renderAll();
          }
        }
        if (target && target.closest && target.closest("#profileModal") && target.id !== "btnProfileModalClose") saveProfileDraft();
        if (target && target.closest && target.closest("#authForm")) {
          const err = document.getElementById("authErrorMsg");
          if (err && !err.classList.contains("hidden")) { err.classList.add("hidden"); err.textContent = ""; }
        }
      });

      document.addEventListener("change", event => {
        const target = event.target;
        if (target && target.closest && target.closest("#profileModal")) saveProfileDraft();
      });

      // Ekran okuyucular için mevcut mobil sayfayı güncel tut.
      updateMobileNavigation(state.activeTab || "view-home");

      // Kaçış tuşu çekmeceyi ve AI penceresini kapatır; kimlik doğrulama zorunluluğunu atlatmaz.
      document.addEventListener("keydown", event => {
        if (event.key !== "Escape") return;
        closeAppDrawer();
        if (window.VitaAIChat) VitaAIChat.toggle(false);
        closeVitaFeedback();
        const onboarding = document.getElementById("onboardingModal");
        if (onboarding && !onboarding.classList.contains("hidden")) closeOnboardingModal();
      });

      const feedbackMessage = document.getElementById("vitaFeedbackMessage");
      const feedbackCount = document.getElementById("vitaFeedbackCount");
      if (feedbackMessage && feedbackCount) feedbackMessage.addEventListener("input", () => { feedbackCount.textContent = `${feedbackMessage.value.length}/800`; });

      // Form gönderiminden sonra klavye üstünde kalan alanları görünür alana getir.
      if (window.visualViewport) {
        window.visualViewport.addEventListener("resize", () => {
          const focused = document.activeElement;
          if (focused && focused.matches && focused.matches("input, select, textarea")) {
            window.setTimeout(() => focused.scrollIntoView({ block: "nearest", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }), 40);
          }
        });
      }
    }

    /* ==========================================================================
       GÖREV 1: BARKOD OKUMA VE YAPAY ZEKA İLE İLAÇ / TAKVİYE TANIMA ENTEGRASYONU
       - Mod 1 ('supplement'): "Bugün Alınması Gereken İlaçlar" -> "Takviye Ekle"
         Yalnızca VİTAMİNLER ve GIDA TAKVİYELERİ listelenir / eşleştirilir.
       - Mod 2 ('medication'): "İlaç Seç ve Denetle" (Modal Olarak)
         Genel İLAÇLAR (reçeteli/reçetesiz) aranır ve denetleme mekanizmasına aktarılır.
       - Türkiye EAN-13 (869...) yerel JSON veritabanı (yalnızca cihazdaki listeler; dış katalog sorgusu yok)
       - Kamera (BarcodeDetector / HTML5-QRCode / ZXing) + Fotoğraf Yükleme & AI Tanıma
       ========================================================================== */
    let vitaBarcodeStream = null;
    let vitaBarcodeDetector = null;
    let vitaBarcodeScanActive = false;
    let vitaBarcodeScanTimer = null;
    let vitaBarcodeZXingReader = null;
    let vitaBarcodeZXingControls = null;
    let vitaHtml5QrCodeScanner = null;
    let vitaBarcodePhotoFile = null;
    let vitaBarcodePhotoObjectUrl = null;
    let vitaZXingLoadPromise = null;
    let vitaHtml5QrLoadPromise = null;
    let currentBarcodeScannerMode = "supplement"; // 'supplement' | 'medication'
    let lastScannedProductRecord = null;

    /* Türkiye'de Kayıtlı Yaygın EAN-13 (869...) Vitamin/Takviye ve İlaç Veritabanı */
    const VITA_TR_PRODUCT_BARCODE_DB = [
      // --- VİTAMİNLER VE GIDA TAKVİYELERİ (type: 'supplement') ---
      {
        barcode: "8697595870112",
        name: "Ocean Vitamin D3 K2 Damla 20 mL",
        brand: "Orzax Ocean",
        type: "supplement",
        form: "Damla",
        dozaj: "1000 IU (25 mcg) D3 + 11.25 mcg K2",
        kutuAdedi: 400,
        gunlukDoz: 1,
        categoryLabel: "Vitamin & Gıda Takviyesi",
        ingredients: "Her damlada 1000 IU (25 mcg) Vitamin D3 (Kolekalsiferol) + 11.25 mcg Vitamin K2 (MK-7)",
        suggestedDose: "Günde 1 damla (Yağlı öğünle birlikte / tok)",
        suggestedTime: "13:00"
      },
      {
        barcode: "8697595870242",
        name: "Ocean Methyl B12 1000 mcg Dilaltı Sprey",
        brand: "Orzax Ocean",
        type: "supplement",
        form: "Dilaltı Sprey",
        dozaj: "1000 mcg Metilkobalamin",
        kutuAdedi: 60,
        gunlukDoz: 1,
        categoryLabel: "Vitamin & Gıda Takviyesi",
        ingredients: "Her püskürtmede 1000 mcg Metilkobalamin (Aktif Koenzim B12)",
        suggestedDose: "Günde 1 puf dilaltına (Sabah aç veya öğün arası)",
        suggestedTime: "08:00"
      },
      {
        barcode: "8697595871058",
        name: "Ocean Microfer Lipozomal Demir 30 Kapsül",
        brand: "Orzax Ocean",
        type: "supplement",
        form: "Kapsül",
        dozaj: "17 mg Lipozomal Demir",
        kutuAdedi: 30,
        gunlukDoz: 1,
        categoryLabel: "Mineral & Gıda Takviyesi",
        ingredients: "17 mg Lipozomal Demir Pirofosfat (Lipofer)",
        suggestedDose: "Günde 1 kapsül (Süt ürünleri ve çay/kahveden 2 saat uzakta)",
        suggestedTime: "08:00"
      },
      {
        barcode: "8697595870082",
        name: "Ocean Plus 1200 mg Omega-3 50 Kapsül",
        brand: "Orzax Ocean",
        type: "supplement",
        form: "Yumuşak Kapsül",
        dozaj: "1200 mg Balık Yağı (780 mg Omega-3)",
        kutuAdedi: 50,
        gunlukDoz: 1,
        categoryLabel: "Gıda Takviyesi (Balık Yağı)",
        ingredients: "780 mg Toplam Omega-3 (384 mg EPA + 252 mg DHA Trigliserid Form)",
        suggestedDose: "Günde 1-2 yumuşak kapsül (Tok karnına)",
        suggestedTime: "13:00"
      },
      {
        barcode: "8697595872192",
        name: "Ocean Extramag Üçlü Magnezyum Kompleks 60 Tablet",
        brand: "Orzax Ocean",
        type: "supplement",
        form: "Tablet",
        dozaj: "200 mg Elementel Magnezyum",
        kutuAdedi: 60,
        gunlukDoz: 1,
        categoryLabel: "Mineral & Gıda Takviyesi",
        ingredients: "200 mg Elementel Magnezyum (Sitrat + Malat + Bisglisinat)",
        suggestedDose: "Günde 1 tablet (Akşam yatmadan önce veya tok)",
        suggestedTime: "21:30"
      },
      {
        barcode: "8699546010110",
        name: "Supradyn All Day Koenzim Q10 30 Film Tablet",
        brand: "Bayer",
        type: "supplement",
        form: "Film Tablet",
        dozaj: "Multivitamin + Mineral + CoQ10",
        kutuAdedi: 30,
        gunlukDoz: 1,
        categoryLabel: "Multivitamin & Mineral Takviyesi",
        ingredients: "13 Vitamin + 9 Mineral + Koenzim Q10 (B Kompleks, C, D3, Demir, Çinko, Magnezyum)",
        suggestedDose: "Günde 1 tablet (Kahvaltıdan sonra tok)",
        suggestedTime: "08:00"
      },
      {
        barcode: "8699546020256",
        name: "Redoxon Üçlü Etki (C Vitamini + D3 + Çinko) 15 Efervesan",
        brand: "Bayer",
        type: "supplement",
        form: "Efervesan Tablet",
        dozaj: "1000 mg C + 400 IU D3 + 10 mg Çinko",
        kutuAdedi: 15,
        gunlukDoz: 1,
        categoryLabel: "Vitamin & Mineral Takviyesi",
        ingredients: "1000 mg C Vitamini + 400 IU D Vitamini + 10 mg Çinko",
        suggestedDose: "Günde 1 efervesan tablet (1 bardak suda eritilerek tok)",
        suggestedTime: "08:00"
      },
      {
        barcode: "VT-CAT-01",
        name: "Venatura Magnezyum Bisglisinat & P5P 60 Kapsül",
        brand: "Venatura",
        type: "supplement",
        form: "Kapsül",
        dozaj: "Magnezyum Bisglisinat + B6 (P5P)",
        kutuAdedi: 60,
        gunlukDoz: 1,
        categoryLabel: "Mineral & Vitamin Takviyesi",
        ingredients: "Magnezyum Bisglisinat + Piridoksal 5'-Fosfat (Aktif B6 Vitamini)",
        suggestedDose: "Günde 1-2 kapsül (Akşam saatlerinde)",
        suggestedTime: "21:30"
      },
      {
        barcode: "VT-CAT-02",
        name: "Venatura Çinko Pikolinat 15 mg 60 Kapsül",
        brand: "Venatura",
        type: "supplement",
        form: "Kapsül",
        dozaj: "15 mg Çinko Pikolinat",
        kutuAdedi: 60,
        gunlukDoz: 1,
        categoryLabel: "Mineral Gıda Takviyesi",
        ingredients: "15 mg Çinko (Çinko Pikolinat)",
        suggestedDose: "Günde 1 kapsül (Demir ve kalsiyumdan en az 2 saat ayrı)",
        suggestedTime: "13:00"
      },
      {
        barcode: "VT-CAT-03",
        name: "Venatura Metilfolat (Quatrefolic 5-MTHF) 400 mcg",
        brand: "Venatura",
        type: "supplement",
        form: "Tablet",
        dozaj: "400 mcg 5-MTHF Aktif Folat",
        kutuAdedi: 30,
        gunlukDoz: 1,
        categoryLabel: "Vitamin Gıda Takviyesi",
        ingredients: "400 mcg Folat (6S-5-Metiltetrahidrofolik asit, glukozamin tuzu)",
        suggestedDose: "Günde 1 tablet (Sabah)",
        suggestedTime: "08:00"
      },
      {
        barcode: "033984017603",
        name: "Solgar Methylcobalamin 1000 mcg 30 Dilaltı Tablet",
        brand: "Solgar",
        type: "supplement",
        form: "Dilaltı Tablet",
        dozaj: "1000 mcg Metilkobalamin",
        kutuAdedi: 30,
        gunlukDoz: 1,
        categoryLabel: "Vitamin Gıda Takviyesi",
        ingredients: "1000 mcg Vitamin B12 (Metilkobalamin)",
        suggestedDose: "Günde 1 dilaltı tablet",
        suggestedTime: "08:00"
      },
      {
        barcode: "VT-CAT-04",
        name: "Nature's Supreme Hidrolize Kolajen Peptit + C Vitamini",
        brand: "Nature's Supreme",
        type: "supplement",
        form: "Saşe",
        dozaj: "10.000 mg Kolajen Peptit + 100 mg C Vitamini",
        kutuAdedi: 30,
        gunlukDoz: 1,
        categoryLabel: "Gıda Takviyesi",
        ingredients: "Tip 1 ve Tip 3 Hidrolize Kolajen Peptitleri + C Vitamini + Hyaluronik Asit",
        suggestedDose: "Günde 1 saşe",
        suggestedTime: "21:30"
      },

      // --- GENEL İLAÇLAR (REÇETELİ / REÇETESİZ - type: 'medication') ---
      {
        barcode: "VT-CAT-05",
        name: "Euthyrox 100 mcg 50 Tablet",
        brand: "Merck İlaç",
        type: "medication",
        form: "Tablet",
        dozaj: "100 mcg",
        kutuAdedi: 50,
        gunlukDoz: 1,
        chronicCode: "levothyroxine",
        categoryLabel: "Reçeteli İlaç (Tiroid Hormon Preperatı)",
        ingredients: "100 mcg Levotiroksin Sodyum",
        interactionWarning: "Demir, Kalsiyum ve Magnezyum takviyeleri Levotiroksin emilimini %40'a kadar düşürür. Takviyelerle arasında en az 4 saat boşluk bırakılmalıdır."
      },
      {
        barcode: "8699514010050",
        name: "Levotiron 100 mcg 100 Tablet",
        brand: "Abdi İbrahim",
        type: "medication",
        form: "Tablet",
        dozaj: "100 mcg",
        kutuAdedi: 100,
        gunlukDoz: 1,
        chronicCode: "levothyroxine",
        categoryLabel: "Reçeteli İlaç (Tiroid Hormonu)",
        ingredients: "Levotiroksin Sodyum",
        interactionWarning: "Sabah aç karnına alınır; Demir, Kalsiyum, Çinko ve Magnezyum takviyeleriyle arasında en az 4 saat mesafe olmalıdır."
      },
      {
        barcode: "8699525090454",
        name: "Pantpas 40 mg 28 Enterik Kaplı Tablet",
        brand: "Takeda / Nycomed",
        type: "medication",
        form: "Enterik Kaplı Tablet",
        dozaj: "40 mg",
        kutuAdedi: 28,
        gunlukDoz: 1,
        chronicCode: "ppi",
        categoryLabel: "Reçeteli İlaç (Mide Koruyucu / PPI)",
        ingredients: "40 mg Pantoprazol (Proton Pompa İnhibitörü)",
        interactionWarning: "Mide asidini baskıladığı için B12, Demir, Kalsiyum ve Magnezyum emilimini azaltabilir. Dilaltı B12 veya şelatlı/sitrat formlar tercih edilmelidir."
      },
      {
        barcode: "VT-CAT-06",
        name: "Nexium 40 mg 28 Enterik Kaplı Pellet Tablet",
        brand: "AstraZeneca",
        type: "medication",
        form: "Enterik Kaplı Tablet",
        dozaj: "40 mg",
        kutuAdedi: 28,
        gunlukDoz: 1,
        chronicCode: "ppi",
        categoryLabel: "Reçeteli İlaç (Mide Koruyucu / PPI)",
        ingredients: "40 mg Esomeprazol",
        interactionWarning: "Uzun süreli PPI kullanımı B12, Demir ve Magnezyum depolarını azaltabilir."
      },
      {
        barcode: "VT-CAT-07",
        name: "Glucophage 1000 mg 100 Film Tablet",
        brand: "Merck İlaç",
        type: "medication",
        form: "Film Tablet",
        dozaj: "1000 mg",
        kutuAdedi: 100,
        gunlukDoz: 2,
        chronicCode: "metformin",
        categoryLabel: "Reçeteli İlaç (Oral Antidiyabetik)",
        ingredients: "1000 mg Metformin Hidroklorür",
        interactionWarning: "Metformin, ileumdan B12 vitamini ve Folat emilimini azaltabilir; yıllık B12 ve Homosistein/MCV takibi önerilir."
      },
      {
        barcode: "8699569090328",
        name: "Glifor 1000 mg 100 Film Tablet",
        brand: "Bilim İlaç",
        type: "medication",
        form: "Film Tablet",
        dozaj: "1000 mg",
        kutuAdedi: 100,
        gunlukDoz: 2,
        chronicCode: "metformin",
        categoryLabel: "Reçeteli İlaç (Oral Antidiyabetik)",
        ingredients: "1000 mg Metformin HCl",
        interactionWarning: "B12 vitamini emilimini azaltabilir; nöropati belirtileri (el-ayak uyuşması) açısından B12 düzeyi izlenmelidir."
      },
      {
        barcode: "8699502010123",
        name: "Coumadin 5 mg 28 Tablet",
        brand: "Zentiva / Eczacıbaşı",
        type: "medication",
        form: "Tablet",
        dozaj: "5 mg",
        kutuAdedi: 28,
        gunlukDoz: 1,
        chronicCode: "blood_thinner",
        categoryLabel: "Reçeteli İlaç (Oral Antikoagülan / Kan Sulandırıcı)",
        ingredients: "5 mg Varfarin Sodyum",
        interactionWarning: "KRİTİK ETKİLEŞİM: K2 Vitamini (MK-7) içeren takviyeler Coumadin (Varfarin) etkisini doğrudan antagonize eder; yüksek doz Omega-3 ve E vitamini kanama riskini artırabilir."
      },
      {
        barcode: "8699546080106",
        name: "Coraspin 100 mg 30 Enterik Kaplı Tablet",
        brand: "Bayer",
        type: "medication",
        form: "Enterik Kaplı Tablet",
        dozaj: "100 mg",
        kutuAdedi: 30,
        gunlukDoz: 1,
        chronicCode: "blood_thinner",
        categoryLabel: "Antiagregan / Kan Sulandırıcı İlaç",
        ingredients: "100 mg Asetilsalisilik Asit",
        interactionWarning: "Yüksek doz Omega-3 (>2000 mg) ile birlikte kullanımda kanama eğilimi açısından hekim kontrolü önerilir."
      },
      {
        barcode: "8699546090426",
        name: "Cipro 500 mg 14 Film Tablet",
        brand: "Biofarma / Bayer",
        type: "medication",
        form: "Film Tablet",
        dozaj: "500 mg",
        kutuAdedi: 14,
        gunlukDoz: 2,
        chronicCode: "antibiotic",
        categoryLabel: "Reçeteli İlaç (Florokinolon Grubu Antibiyotik)",
        ingredients: "500 mg Siprofloksasin",
        interactionWarning: "Demir, Magnezyum, Kalsiyum ve Çinko ile şelat oluşturarak antibiyotiğin emilimini %70'e kadar düşürür. Antibiyotikten 2 saat önce veya 6 saat sonra alınmalıdır."
      },
      {
        barcode: "8699522010158",
        name: "Monodoks 100 mg 14 Kapsül",
        brand: "Deva İlaç",
        type: "medication",
        form: "Kapsül",
        dozaj: "100 mg",
        kutuAdedi: 14,
        gunlukDoz: 2,
        chronicCode: "antibiotic",
        categoryLabel: "Reçeteli İlaç (Tetrasiklin Grubu Antibiyotik)",
        ingredients: "100 mg Doksisiklin",
        interactionWarning: "Kalsiyum, Demir, Magnezyum ve Çinko takviyeleri Doksisiklin emilimini bozar; en az 3-4 saat ara bırakılmalıdır."
      },
      {
        barcode: "VT-CAT-08",
        name: "Fosamax 70 mg 4 Tablet",
        brand: "MSD",
        type: "medication",
        form: "Tablet",
        dozaj: "70 mg",
        kutuAdedi: 4,
        gunlukDoz: 1,
        chronicCode: "bisphosphonate",
        categoryLabel: "Reçeteli İlaç (Bisfosfonat / Osteoporoz)",
        ingredients: "70 mg Alendronat Sodyum",
        interactionWarning: "Kalsiyum, Magnezyum ve Demir takviyeleri Alendronat emilimini tamamen engelleyebilir; ilaçtan sonra en az 60 dakika beklenmelidir."
      },
      {
        barcode: "8699809010109",
        name: "Lasix 40 mg 12 Tablet",
        brand: "Sanofi",
        type: "medication",
        form: "Tablet",
        dozaj: "40 mg",
        kutuAdedi: 12,
        gunlukDoz: 1,
        chronicCode: "diuretic",
        categoryLabel: "Reçeteli İlaç (Loop Diüretik / İdrar Söktürücü)",
        ingredients: "40 mg Furosemid",
        interactionWarning: "İdrarla Magnezyum, Potasyum, Çinko ve B1/B6 vitamini kaybını artırabilir; elektrolit ve eGFR takibi gerektirir."
      },
      {
        barcode: "8699514090120",
        name: "Ator 20 mg 30 Film Tablet (Atorvastatin)",
        brand: "Abdi İbrahim",
        type: "medication",
        form: "Film Tablet",
        dozaj: "20 mg",
        kutuAdedi: 30,
        gunlukDoz: 1,
        chronicCode: "statin",
        categoryLabel: "Reçeteli İlaç (Statin / Kolesterol Düşürücü)",
        ingredients: "20 mg Atorvastatin Kalsiyum",
        interactionWarning: "Statin türevleri vücutta endojen Koenzim Q10 (CoQ10) sentezini baskılayabilir; kas ağrısı/halsizlik gelişirse D3 vitamini ve CoQ10 değerlendirilmelidir."
      },
      {
        barcode: "8699809010451",
        name: "Delix 5 mg 28 Çentikli Tablet (Ramipril)",
        brand: "Sanofi",
        type: "medication",
        form: "Tablet",
        dozaj: "5 mg",
        kutuAdedi: 28,
        gunlukDoz: 1,
        chronicCode: "ace_arb",
        categoryLabel: "Reçeteli İlaç (ACE İnhibitörü / Antihipertansif)",
        ingredients: "5 mg Ramipril",
        interactionWarning: "ACE inhibitörleri uzun süreli kullanımda idrarla Çinko (Zn) atılımını artırabilir ve serum potasyum dengesini etkileyebilir."
      },
      {
        barcode: "8699508090112",
        name: "Arveles 25 mg 20 Film Tablet",
        brand: "Menarini",
        type: "medication",
        form: "Film Tablet",
        dozaj: "25 mg",
        kutuAdedi: 20,
        gunlukDoz: 1,
        chronicCode: "kidney",
        categoryLabel: "NSAİİ Ağrı Kesici & Antiinflamatuar İlaç",
        ingredients: "25 mg Deksketoprofen",
        interactionWarning: "NSAİİ grubu ağrı kesiciler böbrek perfüzyonunu (eGFR) düşürebilir ve mide mukozasını tahriş edebilir; eGFR <60 ise dikkatli olunmalıdır."
      }
    ];

    function classifyScannedProductCategory(rawText = "") {
      const text = String(rawText || "").toLocaleLowerCase("tr-TR");
      const medPattern = /euthyrox|levotiron|levotiroksin|tefor|coumadin|varfarin|warfarin|coraspin|ecopirin|eliquis|xarelto|pradaxa|plavix|pantpas|nexium|lansor|omeprol|pulcet|gaviscon|rennie|glucophage|glifor|matofin|diaformin|metformin|cipro|siprofloksasin|monodoks|doksisiklin|tetradox|avelox|tavanic|augmentin|klamoks|fosamax|alendronat|actonel|bonviva|lasix|furosemid|fludex|desal|aldactone|ator|atorvastatin|rosuvastatin|simvastatin|lipitor|crestor|delix|ramipril|enalapril|valsartan|losartan|diovan|cozaar|arveles|majezik|apranax|voltaren|dikloron|brufen|nurofen|parol|minoset|tylol|antibiyotik|antikoagülan|antidiyabetik|bisfosfonat|diüretik|reçeteli ilaç|film tablet.*mg.*ilaç/i;
      const supPattern = /vitamin|d3|k2|kolekalsiferol|b12|metilkobalamin|kobalamin|omega[\s-]*3|balık yağı|balik yagi|epa|dha|magnezyum|magnesium|bisglisinat|sitrat|malat|taurat|treonat|demir|lipofer|microfer|ferro|folat|folik asit|metilfolat|5-mthf|çinko|cinko|pikolinat|kolajen|collagen|kreatin|creatine|koenzim q10|coq10|ubiquinol|probiyotik|multivitamin|supradyn|redoxon|ocean|venatura|solgar|nature's supreme|youplus|pharmaton|osteocare|gıda takviyesi|takviye edici gıda/i;

      if (medPattern.test(text)) return "medication";
      if (supPattern.test(text)) return "supplement";
      return "unknown";
    }

    function getCombinedTurkishBarcodeDb() {
      const rxList = (Array.isArray(window.VITA_PRESCRIPTION_DRUG_DB) ? window.VITA_PRESCRIPTION_DRUG_DB : []).map(rx => ({
        barcode: rx.barcode,
        name: rx.urunAdi,
        brand: rx.kategori,
        type: "medication",
        form: "Film Tablet / Kapsül",
        dozaj: rx.urunAdi.replace(/^[^\d]*/, "") || "1 Tablet",
        kutuAdedi: rx.kutuAdedi || 30,
        gunlukDoz: rx.gunlukDoz || 1,
        zamanBloku: rx.zamanBloku || "Sabah",
        aclikDurumu: rx.aclikDurumu || "Tok Karnına",
        categoryLabel: `${rx.kategori} (${rx.etkenMadde})`,
        ingredients: rx.etkenMadde,
        chronicCode: typeof window.mapPrescriptionDrugToChronicCode === "function" ? window.mapPrescriptionDrugToChronicCode(rx) : null,
        interactionWarning: rx.etkilesimKurali,
        tuketilenBesinler: Array.isArray(rx.tuketilenBesinler) ? rx.tuketilenBesinler : [],
        klinikUyari: rx.klinikUyari || "",
        prescriptionDbRecord: rx
      }));

      const supList = (Array.isArray(window.VITA_SUPPLEMENT_DB) ? window.VITA_SUPPLEMENT_DB : []).map(s => ({
        barcode: s.barcode,
        name: s.urunAdi,
        brand: s.marka,
        type: "supplement",
        form: s.form,
        dozaj: s.dozaj,
        kutuAdedi: s.kutuAdedi || 30,
        gunlukDoz: s.gunlukDoz || 1,
        zamanBloku: s.zamanBloku || "Sabah",
        aclikDurumu: s.aclikDurumu || "Tok",
        categoryLabel: "Vitamin & Gıda Takviyesi",
        ingredients: s.etkenMadde,
        suggestedDose: `${s.dozaj} (${s.aclikDurumu})`,
        suggestedTime: s.zamanBloku === "Sabah" ? "09:00" : s.zamanBloku === "Öğle" ? "13:00" : s.zamanBloku === "Akşam" ? "19:30" : "22:00",
        supplementDbRecord: s
      }));

      const seenBarcodes = new Set();
      const merged = [];
      [...rxList, ...supList, ...VITA_TR_PRODUCT_BARCODE_DB].forEach(item => {
        if (item && item.barcode && !seenBarcodes.has(item.barcode)) {
          seenBarcodes.add(item.barcode);
          merged.push(item);
        }
      });
      return merged;
    }

    function populateBarcodeTrQuickSelect(mode = currentBarcodeScannerMode) {
      const selectEl = document.getElementById("barcodeTrDatabaseQuickSelect");
      const labelEl = document.getElementById("barcodeTrDatabaseQuickSelectLabel");
      const countBadge = document.getElementById("barcodeTrDbCountBadge");
      if (!selectEl) return;

      const combinedDb = getCombinedTurkishBarcodeDb();
      const filtered = combinedDb.filter(item => item.type === mode);
      if (labelEl) {
        labelEl.textContent = mode === "medication"
          ? "Türkiye'de Kayıtlı Reçeteli / Reçetesiz Genel İlaçlardan Hızlı Seç (EAN-13):"
          : "Türkiye'de Kayıtlı Yaygın Vitamin & Gıda Takviyelerinden Hızlı Seç (EAN-13):";
      }
      if (countBadge) {
        countBadge.textContent = mode === "medication"
          ? `${filtered.length} TR İlaç Kaydı Aktif`
          : `${filtered.length} TR Takviye Kaydı Aktif`;
      }
      selectEl.innerHTML = `<option value="">— ${mode === "medication" ? "Türkiye İlaç Veritabanından Seçin" : "Türkiye Vitamin/Takviye Veritabanından Seçin"} veya Barkod Girin —</option>` +
        filtered.map(item => `<option value="${escapeHtmlText(item.barcode)}">[${escapeHtmlText(item.barcode)}] ${escapeHtmlText(item.name)} (${escapeHtmlText(item.brand)})</option>`).join("");
      onScannerNameSearchInput(document.getElementById("barcodeNameAutocompleteInput")?.value || "");
    }

    /* Misantha 3 Kanallı Arama ve Tarama Seçici (a: Adıyla Arama, b: Barkod/Karekod Elle Girme, c: Kamerayla Tarama) */
    function switchScannerChannel(channel = "name") {
      const btnName = document.getElementById("btnScannerChannelName");
      const btnManual = document.getElementById("btnScannerChannelManual");
      const btnCamera = document.getElementById("btnScannerChannelCamera");
      const panelName = document.getElementById("scannerChannelPanelName");
      const panelManual = document.getElementById("scannerChannelPanelManual");
      const panelCamera = document.getElementById("scannerChannelPanelCamera");

      const activeBtnClass = "py-2 px-2.5 rounded-xl text-[11px] font-black transition flex items-center justify-center gap-1.5 cursor-pointer bg-navy-900 text-white shadow-xs";
      const idleBtnClass = "py-2 px-2.5 rounded-xl text-[11px] font-bold transition flex items-center justify-center gap-1.5 cursor-pointer bg-white text-slate-700 border border-slate-200 hover:bg-slate-50";

      if (btnName) btnName.className = channel === "name" ? activeBtnClass : idleBtnClass;
      if (btnManual) btnManual.className = channel === "manual" ? activeBtnClass : idleBtnClass;
      if (btnCamera) btnCamera.className = channel === "camera" ? activeBtnClass : idleBtnClass;

      if (panelName) panelName.classList.toggle("hidden", channel !== "name");
      if (panelManual) panelManual.classList.toggle("hidden", channel !== "manual");
      if (panelCamera) panelCamera.classList.toggle("hidden", channel !== "camera");

      if (channel !== "camera" && vitaBarcodeScanActive) {
        stopBarcodeCameraScan(false);
      }
      if (channel === "name") {
        onScannerNameSearchInput(document.getElementById("barcodeNameAutocompleteInput")?.value || "");
      }
    }

    function onScannerNameSearchInput(rawQuery = "") {
      const resultsBox = document.getElementById("barcodeNameAutocompleteResults");
      if (!resultsBox) return;
      const q = String(rawQuery || "").trim().toLocaleLowerCase("tr-TR");
      const combinedDb = getCombinedTurkishBarcodeDb();
      const modeItems = combinedDb.filter(item => item.type === currentBarcodeScannerMode);
      const matches = q
        ? modeItems.filter(item =>
            item.name.toLocaleLowerCase("tr-TR").includes(q) ||
            item.brand.toLocaleLowerCase("tr-TR").includes(q) ||
            item.ingredients.toLocaleLowerCase("tr-TR").includes(q) ||
            item.barcode.includes(q)
          )
        : modeItems.slice(0, 8);

      if (!matches.length) {
        resultsBox.innerHTML = `
          <div class="p-3 text-xs text-slate-600 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <span><strong>"${escapeHtmlText(rawQuery)}"</strong> için yerel veritabanında kayıt bulunamadı.</span>
            <button type="button" onclick="triggerAiPhotoBoxFallback()" class="px-3 py-1.5 rounded-lg bg-indigo-700 text-white font-bold text-[11px] cursor-pointer shrink-0">
              <i class="fa-solid fa-camera mr-1"></i>Barkodu fotoğraftan oku
            </button>
          </div>
        `;
        return;
      }

      resultsBox.innerHTML = matches.map(item => `
        <button type="button" onclick="if(window.SoundEffects) SoundEffects.playClick(); handleBarcodeDetected(${safeJsStringAttribute(item.barcode)}, 'Adıyla Arama / Otomatik Tamamlama')" class="w-full text-left px-3 py-2 hover:bg-teal-50/80 transition flex items-center justify-between gap-2 cursor-pointer">
          <div class="min-w-0">
            <div class="text-xs font-black text-navy-900 truncate">${escapeHtmlText(item.name)}</div>
            <div class="text-[10px] text-slate-500 truncate">${escapeHtmlText(item.brand)} · ${escapeHtmlText(item.ingredients || item.form || 'Tablet/Kapsül')} · Kutu: ${escapeHtmlText(item.kutuAdedi || 30)} adet</div>
          </div>
          <span class="shrink-0 font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">${escapeHtmlText(item.barcode)}</span>
        </button>
      `).join("");
    }

    async function triggerBarcodeModalPhotoInput() {
      stopBarcodeCameraScan(false);
      if (typeof window.ensureCameraPermissionForFeature === "function") {
        const hasPerm = await window.ensureCameraPermissionForFeature("ai_photo", {
          sourceModal: "barcodeScannerModal"
        });
        if (!hasPerm) {
          if (typeof window.updateCameraPermissionUI === "function") window.updateCameraPermissionUI();
          setBarcodeCameraStatus("Kamera izni kapalı veya reddedildi. Ayarlar > İzinler > Kamera Erişim Onayı menüsünden izni etkinleştirin.", true);
          return;
        }
      }
      const fileInput = document.getElementById("barcodePhotoFile");
      if (fileInput) {
        fileInput.value = "";
        fileInput.click();
      }
    }

    async function triggerAiPhotoBoxFallback() {
      stopBarcodeCameraScan(false);
      if (typeof window.ensureCameraPermissionForFeature === "function") {
        const hasPerm = await window.ensureCameraPermissionForFeature("ai_photo", {
          sourceModal: "barcodeScannerModal"
        });
        if (!hasPerm) {
          if (typeof window.updateCameraPermissionUI === "function") window.updateCameraPermissionUI();
          setBarcodeCameraStatus("Kamera izni kapalı veya reddedildi. Ayarlar > İzinler > Kamera Erişim Onayı menüsünden izni etkinleştirin.", true);
          return;
        }
      }
      const fileInput = document.getElementById("barcodePhotoFile");
      if (fileInput) {
        try {
          fileInput.scrollIntoView({ behavior: "smooth", block: "center" });
        } catch (_) {}
        fileInput.click();
      }
    }

    function openBarcodeScannerModalForAIPhoto(mode = "supplement") {
      openBarcodeScannerModal(mode, "name");
      window.setTimeout(() => {
        const photoSection = document.getElementById("barcodePhotoFile")?.closest("section");
        if (photoSection) {
          try { photoSection.scrollIntoView({ behavior: "smooth", block: "center" }); } catch (_) {}
        }
      }, 80);
    }

    function syncFormFieldsToManualAddModal(fields = {}) {
      const { urunAdi, etkenMadde, form, dozaj, kutuAdedi, gunlukDoz } = fields;
      const catalogSelect = document.getElementById("modalCatalogSelect");
      if (catalogSelect && urunAdi) {
        catalogSelect.value = "custom";
        if (typeof onCatalogSelectChange === "function") onCatalogSelectChange("custom");
      }
      const manualName = document.getElementById("manualSupName");
      const manualDose = document.getElementById("manualSupDose");
      const manualForm = document.getElementById("manualSupFormText");
      const manualBox = document.getElementById("manualSupBoxCount");
      const manualRem = document.getElementById("manualSupRemainingCount");
      const manualDaily = document.getElementById("manualSupDailyDose");

      if (manualName && urunAdi) manualName.value = String(urunAdi).trim();
      if (manualForm && form) manualForm.value = String(form).trim();
      const combinedDose = [dozaj, etkenMadde].filter(Boolean).join(" · ");
      if (manualDose && combinedDose) manualDose.value = combinedDose;
      if (manualBox && Number(kutuAdedi) > 0) {
        manualBox.value = String(Math.round(Number(kutuAdedi)));
        if (manualRem) manualRem.value = String(Math.round(Number(kutuAdedi)));
      }
      if (manualDaily && Number(gunlukDoz) > 0) {
        manualDaily.value = String(Math.round(Number(gunlukDoz)));
      }
      if (typeof updateManualModalStockPreview === "function") {
        updateManualModalStockPreview(false);
      }
    }

    window.switchScannerChannel = switchScannerChannel;
    window.onScannerNameSearchInput = onScannerNameSearchInput;
    window.triggerBarcodeModalPhotoInput = triggerBarcodeModalPhotoInput;
    window.triggerAiPhotoBoxFallback = triggerAiPhotoBoxFallback;
    window.openBarcodeScannerModalForAIPhoto = openBarcodeScannerModalForAIPhoto;
    window.syncFormFieldsToManualAddModal = syncFormFieldsToManualAddModal;

    function switchBarcodeScannerMode(mode = "supplement") {
      currentBarcodeScannerMode = mode === "medication" ? "medication" : "supplement";
      const modal = document.getElementById("barcodeScannerModal");
      if (modal) modal.dataset.scannerMode = currentBarcodeScannerMode;

      const tabSup = document.getElementById("btnScannerTabSupplement");
      const tabMed = document.getElementById("btnScannerTabMedication");
      const badge = document.getElementById("barcodeScannerModeBadge");
      const title = document.getElementById("barcodeScannerTitle");
      const subtitle = document.getElementById("barcodeScannerSubtitle");
      const headerBar = document.getElementById("barcodeScannerHeaderBar");
      const supPanel = document.getElementById("barcodeAddSchedulePanel");
      const medPanel = document.getElementById("barcodeMedicationInspectPanel");
      const filterAlert = document.getElementById("barcodeCategoryFilterAlert");
      const lookupStatus = document.getElementById("barcodeProductLookupStatus");

      if (filterAlert) { filterAlert.classList.add("hidden"); filterAlert.innerHTML = ""; }
      if (lookupStatus) { lookupStatus.classList.add("hidden"); lookupStatus.innerHTML = ""; }
      if (supPanel) supPanel.classList.add("hidden");
      if (medPanel) medPanel.classList.add("hidden");

      if (currentBarcodeScannerMode === "medication") {
        if (tabMed) tabMed.className = "py-2 px-3 rounded-xl text-xs font-black transition flex items-center justify-center gap-1.5 cursor-pointer bg-indigo-600 text-white shadow-xs";
        if (tabSup) tabSup.className = "py-2 px-3 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer bg-white text-slate-700 hover:bg-slate-50";
        if (badge) {
          badge.textContent = "Mod: İlaç Seç ve Denetle";
          badge.className = "inline-flex items-center gap-1 rounded-full bg-indigo-400/25 border border-indigo-300/50 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-indigo-100";
        }
        if (title) title.innerHTML = `<i class="fa-solid fa-prescription-bottle-medical mr-2 text-indigo-200"></i>İlaç ekle`;
        if (subtitle) subtitle.textContent = "Adını yazın veya barkodunu okutun; takviyelerinizle çakışma kontrol edilir.";
        if (headerBar) headerBar.className = "flex items-center justify-between gap-3 rounded-t-3xl bg-gradient-to-r from-navy-900 via-indigo-950 to-indigo-700 px-5 py-4 text-white";
      } else {
        if (tabSup) tabSup.className = "py-2 px-3 rounded-xl text-xs font-black transition flex items-center justify-center gap-1.5 cursor-pointer bg-teal-600 text-white shadow-xs";
        if (tabMed) tabMed.className = "py-2 px-3 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer bg-white text-slate-700 hover:bg-slate-50";
        if (badge) {
          badge.textContent = "Mod: Vitamin & Gıda Takviyesi";
          badge.className = "inline-flex items-center gap-1 rounded-full bg-teal-400/20 border border-teal-300/40 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-teal-100";
        }
        if (title) title.innerHTML = `<i class="fa-solid fa-barcode mr-2 text-teal-200"></i>Takviye ekle`;
        if (subtitle) subtitle.textContent = "Adını yazın veya barkodunu okutun.";
        if (headerBar) headerBar.className = "flex items-center justify-between gap-3 rounded-t-3xl bg-gradient-to-r from-navy-900 to-medTeal-700 px-5 py-4 text-white";
      }

      populateBarcodeTrQuickSelect(currentBarcodeScannerMode);
    }

    function setBarcodeCameraStatus(message, isError = false) {
      const el = document.getElementById("barcodeCameraStatus");
      if (el) {
        el.textContent = message;
        el.className = `mt-2 text-[10px] ${isError ? "text-rose-300" : "text-slate-300"}`;
      }
    }

    function openBarcodeScannerModal(mode = "medication", initialChannel = "all") {
      // "Takviye Ekle" ile "İlaç Ekle ve Denetle" birbirinden tamamen ayrı iki sayfada açılır:
      // mode === 'supplement' çağrıldığında doğrudan Takviye Ekle sayfasını (#addSupplementModal) aç.
      if (mode === "supplement" && typeof openAddSupplementModal === "function") {
        openAddSupplementModal();
        return;
      }
      const modal = document.getElementById("barcodeScannerModal");
      if (!modal) return;
      stopBarcodeCameraScan(false);
      lastScannedProductRecord = null;
      const codeInput = document.getElementById("barcodeManualValue");
      const nameSearchInput = document.getElementById("barcodeNameAutocompleteInput");
      const nameInput = document.getElementById("barcodeSupplementName");
      const formInput = document.getElementById("barcodeSupplementForm");
      const doseInput = document.getElementById("barcodeSupplementDose");
      const boxCountInput = document.getElementById("barcodeSupplementBoxCount");
      const dailyDoseInput = document.getElementById("barcodeSupplementDailyDose");
      const timeInput = document.getElementById("barcodeScheduleTime");
      const medNameInput = document.getElementById("barcodeDetectedMedicationName");
      const medActiveInput = document.getElementById("barcodeDetectedMedicationActive");
      const result = document.getElementById("barcodeDecodedResult");
      const panel = document.getElementById("barcodeAddSchedulePanel");
      const medPanel = document.getElementById("barcodeMedicationInspectPanel");
      const filterAlert = document.getElementById("barcodeCategoryFilterAlert");
      if (codeInput) codeInput.value = "";
      if (nameSearchInput) nameSearchInput.value = "";
      if (nameInput) nameInput.value = "";
      if (formInput) formInput.value = "";
      if (doseInput) doseInput.value = "";
      if (boxCountInput) boxCountInput.value = "30";
      if (dailyDoseInput) dailyDoseInput.value = "1";
      if (medNameInput) medNameInput.value = "";
      if (medActiveInput) medActiveInput.value = "";
      if (timeInput) { timeInput.value = ""; timeInput.dataset.userEdited = ""; }
      if (typeof updateBarcodeModalStockPreview === "function") updateBarcodeModalStockPreview();
      const scheduleNote = document.getElementById("barcodeScheduleSuggestionNote");
      if (scheduleNote) scheduleNote.textContent = "Ürün adı girildiğinde uygun bir hatırlatma saati taslak olarak önerilebilir. Etiket/hekim/eczacı talimatı önceliklidir.";
      if (result) { result.classList.add("hidden"); result.textContent = ""; }
      if (panel) panel.classList.add("hidden");
      if (medPanel) medPanel.classList.add("hidden");
      if (filterAlert) { filterAlert.classList.add("hidden"); filterAlert.innerHTML = ""; }
      document.querySelectorAll('input[name="barcodeScheduleDay"]').forEach(input => { input.checked = true; });
      switchBarcodeScannerMode("medication");
      if (initialChannel === "name" || initialChannel === "manual" || initialChannel === "camera") {
        switchScannerChannel(initialChannel);
      } else {
        ["scannerChannelPanelName", "scannerChannelPanelManual", "scannerChannelPanelCamera"].forEach(id => {
          document.getElementById(id)?.classList.remove("hidden");
        });
      }
      modal.classList.remove("hidden"); modal.style.display = "flex"; modal.setAttribute("aria-hidden", "false");
      if (typeof window.updateCameraPermissionUI === "function") {
        window.updateCameraPermissionUI();
      }
      setBarcodeCameraStatus("Kamera başlatılmadı. Barkod okutmak için 'Kamerayı Aç ve Barkod / Karekod Oku' düğmesine dokunun veya listeden seçin.");
    }


    function closeBarcodeScannerModal() {
      stopBarcodeCameraScan(false);
      const modal = document.getElementById("barcodeScannerModal");
      if (modal) { modal.classList.add("hidden"); modal.style.display = "none"; modal.setAttribute("aria-hidden", "true"); }
    }

    async function loadHtml5QrCodeLibrary() {
      if (window.Html5Qrcode) return window.Html5Qrcode;
      if (vitaHtml5QrLoadPromise) return vitaHtml5QrLoadPromise;
      vitaHtml5QrLoadPromise = new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = "./vendor/html5-qrcode/html5-qrcode.min.js";
        script.async = true;
        script.onload = () => window.Html5Qrcode ? resolve(window.Html5Qrcode) : reject(new Error("HTML5-QRCode kütüphanesi yüklenemedi."));
        script.onerror = () => reject(new Error("HTML5-QRCode kütüphanesi indirilemedi."));
        document.head.appendChild(script);
      }).catch(err => { vitaHtml5QrLoadPromise = null; throw err; });
      return vitaHtml5QrLoadPromise;
    }

    async function loadZXingBrowser() {
      if (window.ZXingBrowser && window.ZXingBrowser.BrowserMultiFormatReader) return window.ZXingBrowser;
      if (vitaZXingLoadPromise) return vitaZXingLoadPromise;
      vitaZXingLoadPromise = new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = "./vendor/zxing/zxing-browser.min.js";
        script.async = true;
        script.onload = () => window.ZXingBrowser?.BrowserMultiFormatReader ? resolve(window.ZXingBrowser) : reject(new Error("Barkod kütüphanesi yüklendi ancak okuyucu bulunamadı."));
        script.onerror = () => reject(new Error("Yedek barkod okuyucu indirilemedi. İnternet bağlantısını kontrol edin veya kodu elle girin."));
        document.head.appendChild(script);
      }).catch(error => { vitaZXingLoadPromise = null; throw error; });
      return vitaZXingLoadPromise;
    }

    function getBarcodeFormatsForNativeDetector() {
      return ["qr_code", "data_matrix", "ean_13", "ean_8", "upc_a", "upc_e", "code_128", "code_39", "itf", "pdf417", "aztec"];
    }

    async function createVitaBarcodeDetector() {
      if (!("BarcodeDetector" in window)) return null;
      try {
        let formats = getBarcodeFormatsForNativeDetector();
        if (typeof BarcodeDetector.getSupportedFormats === "function") {
          const supported = await BarcodeDetector.getSupportedFormats();
          formats = formats.filter(format => supported.includes(format));
        }
        return formats.length ? new BarcodeDetector({ formats }) : new BarcodeDetector();
      } catch (_) { return null; }
    }

    function enforceInlineMutedVideoAttributes(rootEl) {
      const container = rootEl || document.getElementById("barcodeCameraViewport") || document;
      container.querySelectorAll("video").forEach(v => {
        v.setAttribute("playsinline", "true");
        v.setAttribute("webkit-playsinline", "true");
        v.setAttribute("muted", "true");
        v.playsInline = true;
        v.muted = true;
      });
    }

    async function startBarcodeCameraScan() {
      if (vitaBarcodeScanActive) return;
      const video = document.getElementById("barcodeCameraVideo");
      const html5QrContainer = document.getElementById("html5QrCodeReaderContainer");
      const placeholder = document.getElementById("barcodeCameraPlaceholder");
      const aim = document.getElementById("barcodeCameraAim");
      const startButton = document.getElementById("barcodeStartCameraBtn");
      const stopButton = document.getElementById("barcodeStopCameraBtn");
      if (!video) return;

      if (typeof window.ensureCameraPermissionForFeature === "function") {
        const hasPerm = await window.ensureCameraPermissionForFeature("barcode", {
          sourceModal: "barcodeScannerModal"
        });
        if (!hasPerm) {
          if (typeof window.updateCameraPermissionUI === "function") window.updateCameraPermissionUI();
          setBarcodeCameraStatus("Kamera erişim onayı kapalı veya reddedildi. Ayarlar > İzinler > Kamera Erişim Onayı menüsünden izni etkinleştirin.", true);
          return;
        }
      }

      if (!navigator.mediaDevices?.getUserMedia) {
        setBarcodeCameraStatus("Bu ortam kamera erişimini desteklemiyor. Yukarıdaki Türkiye EAN-13 veritabanından seçebilir veya kutu fotoğrafı yükleyebilirsiniz.", true);
        showToast("Kamera erişilemiyor", "Tarayıcı kamera API'si yok veya izin verilmedi. Fotoğraf yükleme veya barkod arama alanını kullanabilirsiniz.", "warning");
        return;
      }

      try {
        if (startButton) startButton.disabled = true;
        setBarcodeCameraStatus("Kamera izni bekleniyor…");
        if (placeholder) placeholder.classList.add("hidden");
        if (aim) aim.classList.remove("hidden");
        enforceInlineMutedVideoAttributes();

        // 1. Öncelik: HTML5-QRCode Kütüphanesi ({ fps: 10, qrbox: { width: 250, height: 250 } }, playsinline, muted)
        try {
          const Html5QrcodeClass = await loadHtml5QrCodeLibrary();
          if (Html5QrcodeClass && html5QrContainer) {
            html5QrContainer.classList.remove("hidden");
            vitaHtml5QrCodeScanner = new Html5QrcodeClass("html5QrCodeReaderContainer");
            vitaBarcodeScanActive = true;
            if (stopButton) stopButton.classList.remove("hidden");
            await vitaHtml5QrCodeScanner.start(
              { facingMode: "environment" },
              { fps: 10, qrbox: { width: 250, height: 250 } },
              (decodedText) => {
                if (decodedText && vitaBarcodeScanActive) {
                  handleBarcodeDetected(decodedText, "HTML5-QRCode (EAN-13 / DataMatrix)");
                  stopBarcodeCameraScan(false);
                }
              },
              () => {}
            );
            enforceInlineMutedVideoAttributes(html5QrContainer);
            if (typeof window.updateCameraPermissionUI === "function") window.updateCameraPermissionUI();
            setBarcodeCameraStatus("HTML5-QRCode kamera okuyucu aktif (250×250). Barkodu veya karekodu çerçeveye hizalayın…");
            return;
          }
        } catch (_) {
          if (html5QrContainer) html5QrContainer.classList.add("hidden");
        }

        // 2. Öncelik: Yerleşik BarcodeDetector API
        vitaBarcodeDetector = await createVitaBarcodeDetector();
        if (vitaBarcodeDetector) {
          video.classList.remove("hidden");
          enforceInlineMutedVideoAttributes();
          vitaBarcodeStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
          if (typeof window.updateCameraPermissionUI === "function") window.updateCameraPermissionUI();
          video.srcObject = vitaBarcodeStream;
          await video.play();
          vitaBarcodeScanActive = true;
          if (stopButton) stopButton.classList.remove("hidden");
          setBarcodeCameraStatus("Kamera açık. EAN-13 barkodu veya karekodu çerçevenin içine yerleştirin…");
          let detecting = false;
          const scanFrame = async () => {
            if (!vitaBarcodeScanActive || detecting) return;
            detecting = true;
            try {
              if (video.readyState >= 2) {
                const codes = await vitaBarcodeDetector.detect(video);
                if (codes && codes.length && codes[0].rawValue) {
                  handleBarcodeDetected(codes[0].rawValue, codes[0].format || "EAN-13 / Kamera");
                  stopBarcodeCameraScan(false);
                  detecting = false;
                  return;
                }
              }
            } catch (_) {}
            detecting = false;
            if (vitaBarcodeScanActive) vitaBarcodeScanTimer = window.setTimeout(scanFrame, 240);
          };
          scanFrame();
          return;
        }

        // 3. Öncelik: ZXing Çoklu Format Okuyucu
        video.classList.remove("hidden");
        enforceInlineMutedVideoAttributes();
        const zxing = await loadZXingBrowser();
        vitaBarcodeZXingReader = new zxing.BrowserMultiFormatReader();
        vitaBarcodeScanActive = true;
        if (stopButton) stopButton.classList.remove("hidden");
        setBarcodeCameraStatus("Uyumluluk okuyucusu yükleniyor; kamera iznini onaylayın…");
        vitaBarcodeZXingControls = await vitaBarcodeZXingReader.decodeFromVideoDevice(undefined, video, (result) => {
          if (result && result.getText && vitaBarcodeScanActive) {
            handleBarcodeDetected(result.getText(), result.getBarcodeFormat ? result.getBarcodeFormat() : "ZXing");
            stopBarcodeCameraScan(false);
          }
        });
        setBarcodeCameraStatus("Kamera açık. Barkodu çerçevenin içine yerleştirin…");
      } catch (error) {
        stopBarcodeCameraScan(false);
        const message = error?.name === "NotAllowedError" ? "Kamera izni reddedildi. Tarayıcı izinlerinden kamerayı açın veya fotoğraf yükleyin." : (error?.message || "Kamera başlatılamadı.");
        setBarcodeCameraStatus(message, true);
        showToast("Barkod taraması başlatılamadı", message, "warning");
      } finally {
        if (startButton) startButton.disabled = false;
      }
    }

    function stopBarcodeCameraScan(updateStatus = true) {
      const wasScanning = vitaBarcodeScanActive || Boolean(vitaBarcodeStream) || Boolean(vitaBarcodeZXingControls) || Boolean(vitaHtml5QrCodeScanner);
      vitaBarcodeScanActive = false;
      if (vitaBarcodeScanTimer !== null) { clearTimeout(vitaBarcodeScanTimer); vitaBarcodeScanTimer = null; }

      // Tüm video elementlerindeki aktif MediaStream track'lerini arkada açık kalmayacak şekilde tamamen sonlandır
      const viewport = document.getElementById("barcodeCameraViewport") || document;
      viewport.querySelectorAll("video").forEach(v => {
        try {
          const stream = v.srcObject;
          if (stream && typeof stream.getTracks === "function") {
            stream.getTracks().forEach(t => { try { t.stop(); } catch (_) {} });
          }
          v.pause();
          v.srcObject = null;
        } catch (_) {}
      });

      if (vitaHtml5QrCodeScanner) {
        try {
          const qr = vitaHtml5QrCodeScanner; // aşağıda null yapılıyor: clear() aynı örnekte çalışsın
          qr.stop().then(() => { try { qr.clear(); } catch (_) {} }).catch(() => {});
        } catch (_) {}
        vitaHtml5QrCodeScanner = null;
      }
      const html5QrContainer = document.getElementById("html5QrCodeReaderContainer");
      if (html5QrContainer) html5QrContainer.classList.add("hidden");
      try { if (vitaBarcodeZXingControls?.stop) vitaBarcodeZXingControls.stop(); } catch (_) {}
      vitaBarcodeZXingControls = null;
      try { if (vitaBarcodeZXingReader?.reset) vitaBarcodeZXingReader.reset(); } catch (_) {}
      vitaBarcodeZXingReader = null;
      if (vitaBarcodeStream) {
        try { vitaBarcodeStream.getTracks().forEach(t => t.stop()); } catch (_) {}
      }
      vitaBarcodeStream = null;
      const video = document.getElementById("barcodeCameraVideo");
      if (video) { try { video.pause(); } catch (_) {} video.srcObject = null; video.classList.add("hidden"); }
      const placeholder = document.getElementById("barcodeCameraPlaceholder");
      const aim = document.getElementById("barcodeCameraAim");
      const startButton = document.getElementById("barcodeStartCameraBtn");
      const stopButton = document.getElementById("barcodeStopCameraBtn");
      if (placeholder) placeholder.classList.remove("hidden");
      if (aim) aim.classList.add("hidden");
      if (startButton) startButton.disabled = false;
      if (stopButton) stopButton.classList.add("hidden");
      if (updateStatus && wasScanning) setBarcodeCameraStatus("Barkod taraması ve kamera akışı tamamen durduruldu.");
    }

    /* İlaç karekodu (GS1 DataMatrix) ham metni: "]d2" sembol öneki, FNC1/GS (\x1d) ayıracı ve AI 01 (GTIN, sabit 14 hane)
       ardından seri no (21), son kullanma (17), parti (10) gelir: "01086995140100502112345..." → GTIN 08699514010050.
       Eski çözüm GTIN'den sonra rakamla devam eden seri numarasında GTIN'i bulamıyordu. */
    function extractGs1Gtin(value) {
      const raw = String(value || "").replace(/^\](?:d2|Q3|C1|e0)/, "").replace(/^[\x1dè]+/, "");
      let m = raw.match(/^01(\d{14})/);                       // ham GS1 dizisi
      if (!m) m = raw.match(/\(01\)\s*(\d{14})/);            // insan okunur biçim: (01)08699...
      if (!m) m = raw.match(/[\x1d]01(\d{14})/);             // GTIN ortada (GS ayracından sonra)
      if (!m) m = raw.match(/(?:^|\D)01(\d{14})(?:\D|$)/);   // eski biçim
      return m ? m[1] : "";
    }
    window.extractGs1Gtin = extractGs1Gtin;

    /* İlaç karekodu (GS1 DataMatrix, İTS): (01) GTIN 14 · (17) son kullanma YYAAGG · (10) parti · (21) seri.
       Ham biçimde değişken uzunluklu alanlar GS (\x1d) ile biter; insan okunur biçim "(01)…(17)…(10)…".
       Son kullanma günü "00" ise ayın son günüdür (GS1 kuralı). Seri numarası saklanmaz (kişiye özgü kutu kimliği). */
    function vitaGs1Expiry(yymmdd) {
      const m = String(yymmdd || "").match(/^(\d{2})(\d{2})(\d{2})$/);
      if (!m) return "";
      const year = 2000 + Number(m[1]), month = Number(m[2]);
      if (month < 1 || month > 12) return "";
      const last = new Date(year, month, 0).getDate();
      const day = Number(m[3]) === 0 ? last : Math.min(Number(m[3]), last);
      return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    }
    function parseVitaGs1(value) {
      const raw = String(value || "").replace(/^\](?:d2|Q3|C1|e0)/, "").replace(/^[\x1dè]+/, "");
      const out = { gtin: "", expiry: "", lot: "" };
      if (/\(\d{2,4}\)/.test(raw)) { // insan okunur
        raw.replace(/\((\d{2,4})\)\s*([^()]*)/g, (_, ai, v) => {
          v = v.trim();
          if (ai === "01") out.gtin = v.replace(/\D/g, "").slice(0, 14);
          else if (ai === "17") out.expiry = vitaGs1Expiry(v.slice(0, 6));
          else if (ai === "10") out.lot = v.slice(0, 20);
          return "";
        });
        return out;
      }
      const FIXED = { "01": 14, "11": 6, "15": 6, "17": 6 };
      let i = 0, guard = 0;
      while (i < raw.length && guard++ < 12) {
        if (raw[i] === "\x1d") { i++; continue; }
        const ai = raw.slice(i, i + 2);
        if (FIXED[ai]) {
          const v = raw.slice(i + 2, i + 2 + FIXED[ai]);
          if (ai === "01") out.gtin = v; else if (ai === "17") out.expiry = vitaGs1Expiry(v);
          i += 2 + FIXED[ai];
        } else if (ai === "10" || ai === "21") {
          const end = raw.indexOf("\x1d", i + 2);
          const v = raw.slice(i + 2, end < 0 ? Math.min(raw.length, i + 22) : Math.min(end, i + 22));
          if (ai === "10") out.lot = v;
          i = end < 0 ? i + 2 + v.length : end + 1;
        } else break; // bilinmeyen alan: güvenli tarafta dur
      }
      if (out.lot && !/^[\x21-\x7e]{1,20}$/.test(out.lot)) out.lot = "";
      return out;
    }
    window.parseVitaGs1 = parseVitaGs1;
    function normalizeBarcodeForMatch(value) {
      const digits = String(value || "").replace(/\D/g, "");
      const gs1 = extractGs1Gtin(value);
      const candidate = gs1 || digits;
      if (![8, 12, 13, 14].includes(candidate.length)) return "";
      return candidate.replace(/^0+/, "") || "0";
    }

    function findTurkishDatabaseMatch(rawQuery) {
      const q = String(rawQuery || "").trim();
      if (!q) return null;
      // Modül izolasyonu: barkod okuyucu hangi modda açıldıysa yalnızca o türdeki ürünlerde arar (ilaç ↔ takviye karışmaz).
      const combinedDb = getCombinedTurkishBarcodeDb().filter(item => (item.type || (item.prescriptionDbRecord ? "medication" : "supplement")) === currentBarcodeScannerMode);
      const normCode = normalizeBarcodeForMatch(q);

      if (normCode) {
        // 1. ÖNCE VITA_PRESCRIPTION_DRUG_DB'de ara
        const rxByCode = combinedDb.find(item => item.prescriptionDbRecord && normalizeBarcodeForMatch(item.barcode) === normCode);
        if (rxByCode) return { ...rxByCode, source: "Türkiye Reçeteli İlaç Klinik Veritabanı (VITA_PRESCRIPTION_DRUG_DB)" };

        // 2. Bulunamazsa VITA_SUPPLEMENT_DB ve genel TR veritabanında ara
        const byCode = combinedDb.find(item => normalizeBarcodeForMatch(item.barcode) === normCode);
        if (byCode) return { ...byCode, source: "Türkiye EAN-13 Takviye & İlaç Veritabanı" };
      }

      const lowerQ = q.toLocaleLowerCase("tr-TR");
      const rxByName = combinedDb.find(item =>
        item.prescriptionDbRecord && (
          item.name.toLocaleLowerCase("tr-TR").includes(lowerQ) ||
          item.brand.toLocaleLowerCase("tr-TR").includes(lowerQ) ||
          item.ingredients.toLocaleLowerCase("tr-TR").includes(lowerQ)
        )
      );
      if (rxByName) return { ...rxByName, source: "Türkiye Reçeteli İlaç Klinik Veritabanı (VITA_PRESCRIPTION_DRUG_DB)" };

      const byName = combinedDb.find(item =>
        item.name.toLocaleLowerCase("tr-TR").includes(lowerQ) ||
        item.brand.toLocaleLowerCase("tr-TR").includes(lowerQ) ||
        item.ingredients.toLocaleLowerCase("tr-TR").includes(lowerQ)
      );
      if (byName) return { ...byName, source: "Türkiye EAN-13 Takviye & İlaç Veritabanı" };
      return null;
    }

    function setBarcodeLookupStatus(html, kind = "info") {
      const box = document.getElementById("barcodeProductLookupStatus");
      if (!box) return;
      box.className = `rounded-xl border p-3 text-xs ${kind === "success" ? "border-teal-200 bg-teal-50 text-teal-950" : kind === "warning" ? "border-amber-200 bg-amber-50 text-amber-950" : "border-slate-200 bg-white text-slate-700"}`;
      box.innerHTML = html;
      box.classList.remove("hidden");
    }



    function renderMedicationLiveAuditPreview(product) {
      const auditBox = document.getElementById("barcodeMedicationLiveAuditText");
      if (!auditBox) return;
      const medName = product?.name || document.getElementById("barcodeDetectedMedicationName")?.value || "";
      const currentSupps = Array.isArray(state.supplements) && state.supplements.length
        ? state.supplements.map(s => s.name).join(", ")
        : "Henüz çizelgede kayıtlı takviye yok (Eklendiğinde otomatik denetlenir)";

      let interactionHtml = "";
      if (product?.interactionWarning) {
        const depletionBadges = Array.isArray(product.tuketilenBesinler) && product.tuketilenBesinler.length > 0
          ? `<div class="mt-1.5 flex flex-wrap items-center gap-1"><span class="text-[10px] font-black text-amber-950">Tüketilen Besinler:</span>${product.tuketilenBesinler.map(n => `<span class="px-2 py-0.5 rounded-full bg-amber-200/80 border border-amber-400 text-[10px] font-black text-amber-950">${escapeHtmlText(n)}</span>`).join("")}<span class="px-2 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-black">Tahlil Takibi Önerilir</span></div>`
          : "";
        const clinicalWarn = product?.klinikUyari
          ? `<div class="mt-1 font-bold text-rose-800"><i class="fa-solid fa-bell mr-1"></i>Klinik Uyarı: ${escapeHtmlText(product.klinikUyari)}</div>`
          : "";
        interactionHtml = `<div class="mt-1.5 p-2.5 rounded-lg bg-amber-50 border border-amber-300 text-amber-950 text-[11px] leading-relaxed"><strong><i class="fa-solid fa-triangle-exclamation text-rose-600 mr-1"></i>Klinik Etkileşim Kuralı:</strong> ${escapeHtmlText(product.interactionWarning)}${clinicalWarn}${depletionBadges}</div>`;
      } else if (typeof evaluateClinicalDrugNutrientInteractions === "function" && state.supplements?.length) {
        const customAlerts = evaluateClinicalDrugNutrientInteractions(state.supplements, [], [medName]);
        if (customAlerts.length > 0) {
          interactionHtml = `<div class="mt-1.5 p-2.5 rounded-lg bg-amber-50 border border-amber-300 text-amber-950 text-[11px] leading-relaxed"><strong><i class="fa-solid fa-triangle-exclamation text-rose-600 mr-1"></i>Tespit Edilen Çakışma (${customAlerts.length}):</strong> ${escapeHtmlText(customAlerts[0].mechanism || customAlerts[0].separationRule || "")}</div>`;
        }
      }
      if (!interactionHtml) {
        interactionHtml = `<div class="mt-1.5 p-2 rounded-lg bg-teal-50 border border-teal-200 text-teal-900 text-[11px]">İlaç denetleme mekanizmasına aktarıldığında Demir, Kalsiyum, Magnezyum, D3/K2, B12 ve Çinko ile tüm zamanlama/emilim çakışmaları canlı denetlenecektir.</div>`;
      }

      auditBox.innerHTML = `
        <div><strong>İlaç:</strong> ${escapeHtmlText(medName)}</div>
        <div class="mt-0.5"><strong>Mevcut Takviyeleriniz:</strong> ${escapeHtmlText(currentSupps)}</div>
        ${interactionHtml}
      `;
    }

    function applyBarcodeCatalogueMatch(product, barcode) {
      lastScannedProductRecord = product;
      const detectedType = product.type || classifyScannedProductCategory(`${product.name} ${product.productType || ""} ${product.ingredients || ""}`);
      const filterAlert = document.getElementById("barcodeCategoryFilterAlert");
      const supPanel = document.getElementById("barcodeAddSchedulePanel");
      const medPanel = document.getElementById("barcodeMedicationInspectPanel");

      if (filterAlert) { filterAlert.classList.add("hidden"); filterAlert.innerHTML = ""; }
      if (supPanel) supPanel.classList.add("hidden");
      if (medPanel) medPanel.classList.add("hidden");

      // KATEGORİ FİLTRESİ 1: "Takviye Ekle" modunda reçeteli/genel ilaç okutulduysa engelle ve İlaç Denetleme moduna yönlendir
      if (currentBarcodeScannerMode === "supplement" && detectedType === "medication") {
        if (filterAlert) {
          filterAlert.classList.remove("hidden");
          filterAlert.innerHTML = `
            <div class="flex items-start gap-2.5">
              <i class="fa-solid fa-ban text-rose-600 text-base mt-0.5"></i>
              <div class="space-y-1.5">
                <div class="font-black text-rose-900">Filtre Kısıtlaması: Bu Ürün Bir İlaçtır (${escapeHtmlText(product.name)})</div>
                <p class="text-[11px] leading-relaxed text-rose-800"><strong>"Takviye Ekle"</strong> alanında yalnızca <strong>vitaminler ve gıda takviyeleri</strong> listelenebilir ve günlük takviye çizelgesine eklenebilir. Reçeteli veya genel ilaçları etkileşim kontrolü için <strong>"İlaç Seç ve Denetle"</strong> modülüne aktarabilirsiniz.</p>
                <button type="button" onclick="if(window.SoundEffects) SoundEffects.playClick(); switchBarcodeScannerMode('medication'); applyBarcodeCatalogueMatch(lastScannedProductRecord, ${safeJsStringAttribute(barcode)});" class="mt-1 px-3.5 py-2 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer">
                  <i class="fa-solid fa-shield-halved"></i>
                  <span>"İlaç Seç ve Denetle" Moduna Geç ve Bu İlacı Denetle</span>
                </button>
              </div>
            </div>`;
        }
        setBarcodeLookupStatus(`<strong>${escapeHtmlText(product.name)}</strong> reçeteli/genel ilaç olarak sınıflandırıldığı için Takviye Ekle listesine alınmadı.`, "warning");
        showToast("Takviye Filtresi Devrede", "Bu alanda yalnızca vitamin ve gıda takviyeleri eşleştirilir.", "warning");
        return;
      }

      // KATEGORİ FİLTRESİ 2: "İlaç Seç ve Denetle" modunda vitamin/gıda takviyesi okutulduysa uyar ve Takviye Ekle moduna yönlendir
      if (currentBarcodeScannerMode === "medication" && detectedType === "supplement") {
        if (filterAlert) {
          filterAlert.classList.remove("hidden");
          filterAlert.innerHTML = `
            <div class="flex items-start gap-2.5">
              <i class="fa-solid fa-circle-info text-indigo-700 text-base mt-0.5"></i>
              <div class="space-y-1.5">
                <div class="font-black text-navy-900">Kategori Uyarısı: Bu Ürün Bir Vitamin / Gıda Takviyesidir (${escapeHtmlText(product.name)})</div>
                <p class="text-[11px] leading-relaxed text-slate-700"><strong>"İlaç Seç ve Denetle"</strong> modalı reçeteli/reçetesiz genel ilaçları denetlemek içindir. Bu vitamin/takviyeyi günlük çizelgenize eklemek için <strong>"Takviye Ekle"</strong> moduna geçebilirsiniz.</p>
                <button type="button" onclick="if(window.SoundEffects) SoundEffects.playClick(); switchBarcodeScannerMode('supplement'); applyBarcodeCatalogueMatch(lastScannedProductRecord, ${safeJsStringAttribute(barcode)});" class="mt-1 px-3.5 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer">
                  <i class="fa-solid fa-capsules"></i>
                  <span>"Takviye Ekle" Moduna Geç ve Çizelgeye Ekle</span>
                </button>
              </div>
            </div>`;
        }
        setBarcodeLookupStatus(`<strong>${escapeHtmlText(product.name)}</strong> bir gıda takviyesidir; İlaç Seç ve Denetle alanında yalnızca genel ilaçlar denetlenir.`, "warning");
        showToast("İlaç Denetleme Filtresi", "Bu ürün bir gıda takviyesidir. Takviye Ekle moduna geçebilirsiniz.", "info");
        return;
      }

      const infoParts = [
        product.brand ? `Marka / Ruhsat: ${escapeHtmlText(product.brand)}` : "",
        product.form ? `Farmasötik Form: ${escapeHtmlText(product.form)}` : "",
        product.dozaj ? `Birim Dozaj: ${escapeHtmlText(product.dozaj)}` : "",
        product.kutuAdedi ? `Kutu Adedi: ${escapeHtmlText(product.kutuAdedi)} adet` : "",
        product.ingredients ? `İçerik / Etken Madde: ${escapeHtmlText(product.ingredients).slice(0, 320)}` : "",
        product.categoryLabel || product.productType ? `Kategori: ${escapeHtmlText(product.categoryLabel || product.productType).slice(0, 160)}` : ""
      ].filter(Boolean);

      setBarcodeLookupStatus(
        `<div class="flex items-start gap-2"><i class="fa-solid fa-circle-check text-lg text-teal-700 mt-0.5"></i><div><strong>${currentBarcodeScannerMode === "medication" ? "İlaç Eşleşmesi Bulundu" : "Vitamin / Gıda Takviyesi Eşleşmesi Bulundu"}</strong><div class="mt-1 text-sm font-black">${escapeHtmlText(product.name)}</div><div class="mt-1 text-[10px] text-slate-600">Kaynak: ${escapeHtmlText(product.source || "Türkiye Veritabanı")} · Barkod: ${escapeHtmlText(barcode || product.barcode || "-")}</div>${infoParts.length ? `<div class="mt-2 space-y-1 text-[10px]">${infoParts.map(x => `<div>${x}</div>`).join("")}</div>` : ""}</div></div>`,
        "success"
      );

      // Aynı zamanda arkadaki #addSupplementModal alanlarını da doldur
      syncFormFieldsToManualAddModal({
        urunAdi: product.name,
        etkenMadde: product.ingredients || "",
        form: product.form || "",
        dozaj: product.dozaj || product.suggestedDose || "",
        kutuAdedi: product.kutuAdedi || 30,
        gunlukDoz: product.gunlukDoz || 1
      });

      if (currentBarcodeScannerMode === "medication") {
        const medNameEl = document.getElementById("barcodeDetectedMedicationName");
        const medActiveEl = document.getElementById("barcodeDetectedMedicationActive");
        if (medNameEl) medNameEl.value = product.name.slice(0, 120);
        if (medActiveEl) medActiveEl.value = (product.ingredients || product.categoryLabel || "Reçeteli / Genel İlaç").slice(0, 140);
        renderMedicationLiveAuditPreview(product);
        if (medPanel) {
          medPanel.classList.remove("hidden");
          medPanel.scrollIntoView({ behavior: "smooth", block: "nearest" });
        }
        setBarcodeCameraStatus("İlaç eşleşmesi bulundu; denetleme mekanizmasına aktarmaya hazır.");
        showToast("İlaç Tespit Edildi", `${product.name} etkileşim denetimine aktarılmaya hazır.`, "success");
      } else {
        const nameField = document.getElementById("barcodeSupplementName");
        const formField = document.getElementById("barcodeSupplementForm");
        const noteField = document.getElementById("barcodeSupplementDose");
        const boxCountField = document.getElementById("barcodeSupplementBoxCount");
        const dailyDoseField = document.getElementById("barcodeSupplementDailyDose");
        const timeField = document.getElementById("barcodeScheduleTime");
        if (nameField) { nameField.value = product.name.slice(0, 120); nameField.dataset.catalogueMatch = "true"; }
        if (formField) formField.value = (product.form || "Tablet / Kapsül").slice(0, 60);
        if (noteField) noteField.value = product.dozaj || product.suggestedDose || product.ingredients || "";
        if (boxCountField) boxCountField.value = String(product.kutuAdedi && Number(product.kutuAdedi) > 0 ? product.kutuAdedi : 30);
        if (dailyDoseField) dailyDoseField.value = String(product.gunlukDoz && Number(product.gunlukDoz) > 0 ? product.gunlukDoz : 1);
        if (typeof updateBarcodeModalStockPreview === "function") updateBarcodeModalStockPreview();
        if (timeField) {
          delete timeField.dataset.userEdited;
          if (product.suggestedTime) timeField.value = product.suggestedTime;
        }
        suggestBarcodeScheduleFromName();
        setBarcodeScheduleDays(true);
        if (supPanel) {
          supPanel.classList.remove("hidden");
          supPanel.scrollIntoView({ behavior: "smooth", block: "nearest" });
        }
        setBarcodeCameraStatus("Tam barkod eşleşmesi bulundu; isim, doz, form ve kutu adedi forma otomatik aktarıldı.");
        showToast("Takviye Bulundu", `${product.name} form alanlarına (isim, doz, form, kutu adedi) otomatik dolduruldu.`, "success");
      }
    }

    function transferScannedMedicationToInspector() {
      const medNameEl = document.getElementById("barcodeDetectedMedicationName");
      const rawName = String(medNameEl?.value || lastScannedProductRecord?.name || "").trim();
      if (!rawName) {
        showToast("İlaç Adı Gerekli", "Lütfen barkod okutun veya denetlenecek ilaç adını girin.", "warning");
        medNameEl?.focus();
        return;
      }

      if (!state.user) state.user = { ...defaultUserProfile };
      if (!Array.isArray(state.user.chronic)) state.user.chronic = [];
      if (!Array.isArray(state.user.medications)) state.user.medications = [];

      const rxRecord = lastScannedProductRecord?.prescriptionDbRecord ||
        (typeof window.findPrescriptionDrugInDb === "function" ? window.findPrescriptionDrugInDb(rawName) : null);

      if (rxRecord && typeof window.registerPrescriptionDrugToShield === "function") {
        window.registerPrescriptionDrugToShield(rxRecord, { openDrawer: true });
        closeBarcodeScannerModal();
        if (typeof navigateToView === "function") navigateToView("view-home");
        return;
      }

      const chronicCode = lastScannedProductRecord?.chronicCode;
      if (chronicCode && !state.user.chronic.includes(chronicCode)) {
        state.user.chronic.push(chronicCode);
      }

      const quickInput = document.getElementById("quickAddMedInput");
      if (quickInput && typeof addQuickMedicationFromInput === "function") {
        quickInput.value = rawName;
        addQuickMedicationFromInput();
      } else {
        if (typeof addVitaMedication === "function") addVitaMedication({ name: rawName }, { noRefresh: true });
        else if (!state.user.medications.some(m => m.toLocaleLowerCase("tr-TR") === rawName.toLocaleLowerCase("tr-TR"))) {
          state.user.medications.push(rawName);
        }
        if (typeof saveState === "function") saveState();
        if (typeof detectSupplementConflicts === "function") detectSupplementConflicts();
      }

      closeBarcodeScannerModal();
      if (typeof navigateToView === "function") navigateToView("view-home");
      if (typeof toggleMedShieldDrawer === "function") toggleMedShieldDrawer(true);

      showToast(
        "İlaç Denetleme Mekanizmasına Aktarıldı",
        `${rawName} İlaç–Besin Etkileşim Kalkanına eklendi ve mevcut takviyelerinizle karşılaştırıldı.`,
        "success"
      );
    }

    async function lookupBarcodeProduct(rawValue) {
      const code = String(rawValue || "").trim();
      const supPanel = document.getElementById("barcodeAddSchedulePanel");
      const medPanel = document.getElementById("barcodeMedicationInspectPanel");
      if (supPanel) supPanel.classList.add("hidden");
      if (medPanel) medPanel.classList.add("hidden");

      // 1. Adım: Önce VITA_PRESCRIPTION_DRUG_DB ve VITA_SUPPLEMENT_DB dahil Türkiye EAN-13 Veritabanında Ara
      const trMatch = findTurkishDatabaseMatch(code);
      if (trMatch) {
        applyBarcodeCatalogueMatch(trMatch, trMatch.barcode || code);
        return trMatch;
      }

      const norm = normalizeBarcodeForMatch(code);
      if (!norm && code.length >= 3) {
        const guessedType = classifyScannedProductCategory(code);
        const manualProduct = {
          name: code,
          brand: "Kullanıcı Girişi / Manuel Arama",
          type: guessedType === "unknown" ? currentBarcodeScannerMode : guessedType,
          form: "Tablet / Kapsül",
          dozaj: "",
          kutuAdedi: 30,
          gunlukDoz: 1,
          categoryLabel: guessedType === "medication" ? "Genel / Reçeteli İlaç" : "Vitamin & Gıda Takviyesi",
          ingredients: "",
          source: "Akıllı Ürün & İlaç Eşleştirici"
        };
        applyBarcodeCatalogueMatch(manualProduct, "Manuel Arama");
        return manualProduct;
      }

      if (!norm) {
        setBarcodeLookupStatus(
          `<div class="space-y-2"><strong class="block text-amber-950">Ürün bu cihazdaki listede bulunamadı.</strong><p class="text-[11px] text-amber-900">Ürün adını elle yazarak ekleyebilirsiniz${typeof getGeminiApiKey === "function" && getGeminiApiKey() ? " ya da kutunun fotoğrafını yapay zekâ ile tanıtabilirsiniz" : ""}.</p>${typeof getGeminiApiKey === "function" && getGeminiApiKey() ? `<button type="button" onclick="triggerAiPhotoBoxFallback()" class="rounded-xl bg-indigo-700 hover:bg-indigo-800 px-3.5 py-2 text-xs font-black text-white inline-flex items-center gap-1.5 cursor-pointer"><i class="fa-solid fa-camera"></i><span>Kutu fotoğrafını yapay zekâ ile tanı</span></button>` : ""}</div>`,
          "warning"
        );
        return null;
      }

      /* Barkod yalnızca cihazdaki yerel ürün listelerinde aranır; hiçbir dış kataloğa sorgu gönderilmez. */
      setBarcodeLookupStatus(
        `<div class="space-y-2"><strong class="block text-amber-950"><i class="fa-solid fa-circle-question mr-1"></i>Ürün yerel listede bulunamadı.</strong><p class="text-[11px] text-amber-900">Barkod (<strong>${escapeHtmlText(code)}</strong>) cihazdaki ürün listesinde yer almıyor. Ürün adını elle yazarak ekleyebilirsiniz.</p></div>`,
        "warning"
      );
      return null;
    }

    function setBarcodeScheduleDays(selectAll) {
      document.querySelectorAll('input[name="barcodeScheduleDay"]').forEach(el => { el.checked = Boolean(selectAll); });
    }

    function handleBarcodeDetected(rawValue, format = "bilinmiyor") {
      const value = String(rawValue || "").trim();
      if (!value) return;
      const input = document.getElementById("barcodeManualValue");
      if (input) input.value = value;
      const result = document.getElementById("barcodeDecodedResult");
      if (result) {
        result.classList.remove("hidden");
        result.innerHTML = `<div class="font-black text-sky-900"><i class="fa-solid fa-circle-check mr-1 text-teal-700"></i>Barkod / Ürün Kodu Okundu (${escapeHtmlText(format)})</div><code class="mt-1 block break-all rounded-lg bg-white p-2 font-mono text-[11px]">${escapeHtmlText(value)}</code>`;
      }
      if (window.SoundEffects) SoundEffects.playSuccess();
      lookupBarcodeProduct(value).catch(error => {
        console.warn("Barkod sorgu akışında beklenmeyen hata:", error);
      });
    }

    function useManualBarcodeValue() {
      if (window.SoundEffects) SoundEffects.playClick();
      const value = String(document.getElementById("barcodeManualValue")?.value || "").trim();
      if (!value) { showToast("Barkod veya ürün adı girilmedi", "Lütfen EAN-13 barkod numarasını veya ürün adını girin.", "warning"); return; }
      handleBarcodeDetected(value, "Manuel / TR Veritabanı");
    }

    async function handleBarcodePhotoSelected(event) {
      const file = event?.target?.files?.[0];
      if (!file) return;
      if (typeof window.ensureCameraPermissionForFeature === "function") {
        const hasPerm = await window.ensureCameraPermissionForFeature("ai_photo", {
          sourceModal: "barcodeScannerModal"
        });
        if (!hasPerm) {
          if (event?.target) event.target.value = "";
          if (typeof window.updateCameraPermissionUI === "function") window.updateCameraPermissionUI();
          return;
        }
      }
      if (!file.type || !file.type.startsWith("image/")) { showToast("Dosya türü desteklenmiyor", "Lütfen geçerli bir kutu fotoğrafı seçin.", "warning"); return; }
      if (file.size > 15 * 1024 * 1024) { showToast("Fotoğraf çok büyük", "Lütfen 15 MB altında bir fotoğraf seçin.", "warning"); event.target.value = ""; return; }
      vitaBarcodePhotoFile = file;
      if (vitaBarcodePhotoObjectUrl) URL.revokeObjectURL(vitaBarcodePhotoObjectUrl);
      vitaBarcodePhotoObjectUrl = URL.createObjectURL(file);
      const preview = document.getElementById("barcodePhotoPreview");
      if (preview) { preview.src = vitaBarcodePhotoObjectUrl; preview.classList.remove("hidden"); }
      const aiResult = document.getElementById("barcodeAiResult");
      if (aiResult) aiResult.classList.add("hidden");
      /* Fotoğraf seçilince barkod hemen okunur (ayrı bir düğmeye basmak gerekmez). */
      decodeBarcodeFromPhoto();
    }

    async function decodeBarcodeFromPhoto() {
      if (window.SoundEffects) SoundEffects.playClick();
      if (typeof window.ensureCameraPermissionForFeature === "function") {
        const hasPerm = await window.ensureCameraPermissionForFeature("ai_photo", {
          sourceModal: "barcodeScannerModal"
        });
        if (!hasPerm) {
          if (typeof window.updateCameraPermissionUI === "function") window.updateCameraPermissionUI();
          return;
        }
      }
      const preview = document.getElementById("barcodePhotoPreview");
      if (!vitaBarcodePhotoFile || !preview || !preview.src) { showToast("Fotoğraf seçilmedi", "Önce kutu fotoğrafı çekin veya seçin.", "warning"); return; }
      try {
        await preview.decode();
        const detector = await createVitaBarcodeDetector();
        if (detector) {
          const codes = await detector.detect(preview);
          if (codes?.length && codes[0].rawValue) { handleBarcodeDetected(codes[0].rawValue, codes[0].format || "Fotoğraf Barkodu"); return; }
        }
        const zxing = await loadZXingBrowser();
        const reader = new zxing.BrowserMultiFormatReader();
        const decoded = await reader.decodeFromImageElement(preview);
        if (decoded?.getText) handleBarcodeDetected(decoded.getText(), decoded.getBarcodeFormat ? decoded.getBarcodeFormat() : "Fotoğraf Barkodu");
        else throw new Error("Fotoğrafta barkod bulunamadı. Barkodu yakından, net ve düz çekin veya ürün adını yazın.");
      } catch (error) {
        const message = /NotFound|No MultiFormat|not found/i.test(String(error?.message || error?.name || "")) || !error?.message ? "Fotoğrafta barkod bulunamadı. Barkodu yakından, net ve düz çekin veya ürün adını yazın." : error.message;
        setBarcodeCameraStatus(message, true);
        showToast("Barkod okunamadı", message, "warning");
      }
    }

    async function imageFileToJpegBase64(file) {
      return new Promise((resolve, reject) => {
        const objectUrl = URL.createObjectURL(file);
        const image = new Image();
        image.onload = () => {
          try {
            const maxSide = 1400;
            const scale = Math.min(1, maxSide / Math.max(image.naturalWidth, image.naturalHeight));
            const canvas = document.createElement("canvas");
            canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
            canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
            const ctx = canvas.getContext("2d");
            if (!ctx) throw new Error("Fotoğraf işlenemedi.");
            ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
            const dataUrl = canvas.toDataURL("image/jpeg", 0.84);
            URL.revokeObjectURL(objectUrl);
            resolve({ base64: dataUrl.split(",")[1], mimeType: "image/jpeg" });
          } catch (error) { URL.revokeObjectURL(objectUrl); reject(error); }
        };
        image.onerror = () => { URL.revokeObjectURL(objectUrl); reject(new Error("Fotoğraf tarayıcıda açılamadı. JPEG veya PNG dosyası deneyin.")); };
        image.src = objectUrl;
      });
    }

    /* =========================================================================
       SİSTEM 4: YAPAY ZEKA (AI) İLE KUTUYU TANIMA VE OTOMATİK FORM DOLDURMA
       (Çalışır Gemini Vision Entegrasyonu — gemini-1.5-flash)
       ========================================================================= */
    /* Kutu fotoğrafı istemi: "İlaç ekle" ve "Takviye ekle" pencereleri aynı istemi ve aynı alanları kullanır.
       Alanlar Takviye ekle formuna (ad, marka/etken, form, birim doz, kutu adedi, günlük doz, zaman, aç/tok) birebir karşılık gelir. */
    const MISANTHA_GEMINI_VISION_BOX_PROMPT =
      'Fotoğraftaki ilaç veya gıda takviyesi kutusunu incele. Yalnızca kutuda okunabilen bilgileri yaz; okuyamadığın alanı boş bırak ("" veya 0). Tahmin etme, doz veya kullanım önerisi üretme. ' +
      'Şu JSON nesnesini döndür: {"urunAdi": "marka dahil tam ürün adı", "marka": "", "etkenMadde": "etken madde(ler)", "form": "tablet, kapsül, saşe, damla, şurup, sprey vb.", "dozaj": "birim doz, ör. 1000 IU veya 500 mg", "kutuAdedi": 0, "gunlukDoz": 0, "zamanBloku": "kutuda yazıyorsa Sabah, Öğle, Akşam veya Gece; yoksa boş", "aclikDurumu": "kutuda yazıyorsa Aç karnına veya Tok karnına; yoksa boş", "tur": "ilac veya takviye"}. ' +
      'tur: reçeteli/reçetesiz ilaçsa "ilac"; vitamin, mineral, bitkisel ürün veya gıda takviyesiyse "takviye". Sadece saf JSON döndür.';
    window.VITA_BOX_PHOTO_PROMPT = MISANTHA_GEMINI_VISION_BOX_PROMPT;

    function parseGeminiBoxJsonResponse(rawText = "") {
      const cleaned = String(rawText || "")
        .replace(/```json/gi, "")
        .replace(/```/g, "")
        .trim();
      const firstBrace = cleaned.indexOf("{");
      const lastBrace = cleaned.lastIndexOf("}");
      const jsonSlice = (firstBrace !== -1 && lastBrace > firstBrace)
        ? cleaned.slice(firstBrace, lastBrace + 1)
        : cleaned;
      let parsed = {};
      try { parsed = JSON.parse(jsonSlice) || {}; } catch (_) { parsed = {}; /* yapay zekâ yanıtı JSON değil → tanınamadı */ }
      return {
        urunAdi: String(parsed.urunAdi || "").trim(),
        etkenMadde: String(parsed.etkenMadde || "").trim(),
        form: String(parsed.form || "").trim(),
        dozaj: String(parsed.dozaj || "").trim(),
        kutuAdedi: Math.max(0, parseInt(parsed.kutuAdedi, 10) || 0),
        marka: String(parsed.marka || "").trim(),
        gunlukDoz: Math.max(0, parseInt(parsed.gunlukDoz, 10) || 0),
        zamanBloku: normalizeVitaTimingBlock(parsed.zamanBloku),
        aclikDurumu: String(parsed.aclikDurumu || "").trim().slice(0, 40),
        tur: String(parsed.tur || "").trim().toLocaleLowerCase("tr-TR")
      };
    }
    window.parseGeminiBoxJsonResponse = parseGeminiBoxJsonResponse;

    function normalizeVitaTimingBlock(value) {
      const v = String(value || "").trim().toLocaleLowerCase("tr-TR");
      if (!v) return "";
      if (v.startsWith("sabah")) return "Sabah";
      if (v.startsWith("öğle") || v.startsWith("ogle")) return "Öğle";
      if (v.startsWith("akşam") || v.startsWith("aksam")) return "Akşam";
      if (v.startsWith("gece") || v.includes("yatmadan")) return "Gece";
      return "";
    }

    /* Kutuda zaman yazmıyorsa yalnızca hatırlatma taslağı önerilir (barkod penceresindeki öneriyle aynı kurallar). */
    function suggestVitaTimingBlockFromName(text) {
      const t = String(text || "").toLocaleLowerCase("tr-TR");
      if (/magnezyum|magnesium|melatonin/.test(t)) return "Akşam";
      if (/omega[\s-]*3|balık yağı|balik yagi|\bepa\b|\bdha\b|koenzim|coq10/.test(t)) return "Öğle";
      if (/vitamin[\s-]*d|d vitamini|d3|kolekalsiferol|\bb12\b|kobalamin|folat|folik|demir|ferro|multivitamin/.test(t)) return "Sabah";
      return "";
    }
    window.suggestVitaTimingBlockFromName = suggestVitaTimingBlockFromName;

    /* Ürün türü: önce yapay zekânın "tur" alanı, yoksa yerel ad/etken madde sınıflandırması. */
    function getVitaBoxCategory(box) {
      if (box && (box.tur === "ilac" || box.tur === "ilaç")) return "medication";
      if (box && box.tur === "takviye") return "supplement";
      return classifyScannedProductCategory(`${box?.urunAdi || ""} ${box?.marka || ""} ${box?.etkenMadde || ""} ${box?.form || ""}`);
    }
    window.getVitaBoxCategory = getVitaBoxCategory;

    /* Barkod penceresinde yapay zekâ sonucunun hemen altında kaydetme düğmeleri:
       eskiden kaydetme düğmesi sonuç kutusunun çok üstündeki panelde kalıyor, telefonda görünmüyordu. */
    let lastVitaAiBoxItem = null;
    function renderBarcodeAiActions(item, category) {
      const box = document.getElementById("barcodeAiResultActions");
      lastVitaAiBoxItem = item || null;
      if (!box) return;
      if (!item) { box.innerHTML = ""; box.classList.add("hidden"); return; }
      const name = escapeHtmlText(item.urunAdi);
      const asMed = `<button type="button" class="vita-ai-act vita-ai-act-med" onclick="addAiRecognizedMedication()"><i class="fa-solid fa-prescription-bottle-medical"></i><span>${category === "supplement" ? "Yine de ilaç olarak ekle" : "İlacı listeme ekle"}</span></button>`;
      const asSup = `<button type="button" class="vita-ai-act vita-ai-act-sup" onclick="moveAiRecognizedProductToSupplementForm()"><i class="fa-solid fa-capsules"></i><span>${category === "medication" ? "Yine de takviye olarak ekle" : "Takviye olarak ekle"}</span></button>`;
      const note = category === "supplement"
        ? `<p class="vita-ai-act-note"><strong>${name}</strong> bir vitamin / gıda takviyesi gibi görünüyor; günlük takviye çizelgenize eklenebilir.</p>`
        : `<p class="vita-ai-act-note"><strong>${name}</strong> ilaç listenize eklenecek ve takviyelerinizle etkileşimi denetlenecek. Adı yukarıdaki "Tespit Edilen İlaç Adı" alanından düzeltebilirsiniz.</p>`;
      box.innerHTML = note + `<div class="vita-ai-act-row">${category === "supplement" ? asSup + asMed : asMed + asSup}</div>`;
      box.classList.remove("hidden");
    }

    function addAiRecognizedMedication() {
      if (window.SoundEffects) SoundEffects.playClick();
      const item = lastVitaAiBoxItem;
      const medNameEl = document.getElementById("barcodeDetectedMedicationName");
      // Takviye olarak sınıflandırıldıysa ilaç paneli doldurulmamıştır; adı yapay zekâ sonucundan al.
      if (item && medNameEl && !medNameEl.value.trim()) medNameEl.value = String(item.urunAdi || "").slice(0, 120);
      if (item && lastScannedProductRecord) lastScannedProductRecord.name = medNameEl?.value?.trim() || item.urunAdi;
      transferScannedMedicationToInspector();
    }

    function moveAiRecognizedProductToSupplementForm() {
      if (window.SoundEffects) SoundEffects.playClick();
      const item = lastVitaAiBoxItem;
      if (!item) return;
      closeBarcodeScannerModal();
      openAddSupplementModal();
      if (typeof window.applyAiBoxResultToSupplementForm === "function") window.applyAiBoxResultToSupplementForm(item, item.engineLabel || "Gemini yapay zekâ", "supplement");
    }
    window.renderBarcodeAiActions = renderBarcodeAiActions;
    window.addAiRecognizedMedication = addAiRecognizedMedication;
    window.moveAiRecognizedProductToSupplementForm = moveAiRecognizedProductToSupplementForm;

    async function callGeminiVisionForBoxJson(base64Image, mimeType, apiKey, fileName = "") {
      if (typeof window.callGeminiWithFallback === "function") {
        const res = await window.callGeminiWithFallback(
          MISANTHA_GEMINI_VISION_BOX_PROMPT,
          base64Image,
          mimeType || "image/jpeg",
          {
            apiKey,
            expectBoxJson: true,
            fileName,
            mode: currentBarcodeScannerMode || "medication",
            showFallbackToast: true
          }
        );
        return {
          ...parseGeminiBoxJsonResponse(res.text),
          modelUsed: res.model,
          usedLocalFallback: res.usedLocalFallback
        };
      }
      const fallbackRaw = typeof window.LocalClinicalFallbackEngine === "function"
        ? window.LocalClinicalFallbackEngine(MISANTHA_GEMINI_VISION_BOX_PROMPT, base64Image, {
            expectBoxJson: true,
            fileName,
            mode: currentBarcodeScannerMode || "medication"
          })
        : '{"urunAdi":"","etkenMadde":"","form":"","dozaj":"","kutuAdedi":0}';
      return {
        ...parseGeminiBoxJsonResponse(fallbackRaw),
        modelUsed: "LocalClinicalFallbackEngine",
        usedLocalFallback: true
      };
    }

    async function analyzeMedicationPhotoWithAI() {
      if (window.SoundEffects) SoundEffects.playClick();
      if (typeof window.ensureCameraPermissionForFeature === "function") {
        const hasPerm = await window.ensureCameraPermissionForFeature("ai_photo", {
          sourceModal: "barcodeScannerModal"
        });
        if (!hasPerm) {
          if (typeof window.updateCameraPermissionUI === "function") window.updateCameraPermissionUI();
          return;
        }
      }
      if (!vitaBarcodePhotoFile) {
        showToast("Fotoğraf seçilmedi", "Önce kutunun fotoğrafını çekin veya cihazdan seçin.", "warning");
        return;
      }
      const storedGeminiKey = String(typeof getGeminiApiKey === "function" ? getGeminiApiKey() : "").trim();
      if (!storedGeminiKey) {
        showToast("Gemini API anahtarı gerekli", "Kutuyu yapay zekâ ile tanımak için Ayarlar > Yapay zekâ bölümüne anahtar ekleyin. Barkodlu ürünlerde 'Fotoğraftaki barkodu tekrar oku' anahtarsız çalışır.", "warning");
        return;
      }
      /* Onay kutusu kendiliğinden işaretlenmez: işaretli değilse fotoğraf gönderilmeden önce açıkça sorulur. */

      const button = document.getElementById("barcodeAnalyzePhotoBtn");
      const resultBox = document.getElementById("barcodeAiResult");
      const resultText = document.getElementById("barcodeAiResultText");
      const original = button ? button.innerHTML : "";

      renderBarcodeAiActions(null);
      try {
        if (button) {
          button.disabled = true;
          button.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin mr-1.5"></i> Yapay Zeka Kutuyu Tanıyor…';
        }
        if (resultBox) resultBox.classList.remove("hidden");
        if (resultText) {
          resultText.innerHTML = `<span class="inline-flex items-center gap-2 font-bold text-indigo-900"><i class="fa-solid fa-spinner fa-spin text-indigo-600"></i> Kutu fotoğrafı AI Vision ve Türkiye ilaç/takviye veritabanıyla analiz ediliyor…</span>`;
        }

        // Önce dosya adından yerel Türkiye veritabanında tam eşleşme var mı kontrol et
        const fileNameClean = String(vitaBarcodePhotoFile.name || "").replace(/\.[a-z0-9]+$/i, "").replace(/[-_]+/g, " ").trim();
        const localMatchFromFilename = fileNameClean ? findTurkishDatabaseMatch(fileNameClean) : null;

        const image = await imageFileToJpegBase64(vitaBarcodePhotoFile);
        const boxJson = await callGeminiVisionForBoxJson(
          image.base64,
          image.mimeType,
          storedGeminiKey,
          vitaBarcodePhotoFile.name || ""
        );

        if (localMatchFromFilename && boxJson.usedLocalFallback) {
          boxJson.urunAdi = localMatchFromFilename.name || boxJson.urunAdi;
          boxJson.etkenMadde = localMatchFromFilename.ingredients || boxJson.etkenMadde;
          boxJson.form = localMatchFromFilename.form || boxJson.form;
          boxJson.dozaj = localMatchFromFilename.dozaj || boxJson.dozaj;
          boxJson.kutuAdedi = localMatchFromFilename.kutuAdedi || boxJson.kutuAdedi;
        }

        /* Tanınamayan üründe hiçbir şey uydurulmaz. */
        if (!boxJson.urunAdi) {
          if (boxJson.usedLocalFallback) throw new Error("Ürün fotoğraftan tanınamadı. Fotoğraf gönderimini onaylamadıysanız hiçbir şey gönderilmedi; aksi hâlde Gemini'ye ulaşılamadı. Barkodu okutun veya ürün adını yazın.");
          throw new Error("Gemini kutudaki ürünü okuyamadı. Kutunun ön yüzünü yakından ve net çekin veya ürün adını yazın.");
        }
        const engineBadge = boxJson.usedLocalFallback
          ? "Yerel ürün listesi eşleşmesi (dosya adına göre)"
          : "Gemini yapay zekâ";

        if (resultText) {
          resultText.textContent =
            `Analiz Motoru: ${engineBadge}\n` +
            `Ürün Adı: ${boxJson.urunAdi || "-"}\n` +
            `Etken Madde: ${boxJson.etkenMadde || "-"}\n` +
            `Farmasötik Form: ${boxJson.form || "-"}\n` +
            `Birim Dozaj: ${boxJson.dozaj || "-"}\n` +
            `Kutu Adedi: ${boxJson.kutuAdedi > 0 ? boxJson.kutuAdedi : "-"}` +
            (boxJson.gunlukDoz > 0 ? `\nGünlük Doz: ${boxJson.gunlukDoz}` : "") +
            (boxJson.zamanBloku ? `\nZaman: ${boxJson.zamanBloku}` : "") +
            (boxJson.aclikDurumu ? `\nAç / Tok: ${boxJson.aclikDurumu}` : "");
        }

        const detectedCategory = getVitaBoxCategory(boxJson);
        const productRecord = {
          name: boxJson.urunAdi || "AI ile Tanınan Ürün",
          brand: engineBadge,
          type: detectedCategory === "unknown" ? currentBarcodeScannerMode : detectedCategory,
          form: boxJson.form || "Tablet / Kapsül",
          dozaj: [boxJson.dozaj, boxJson.etkenMadde].filter(Boolean).join(" · ") || boxJson.dozaj || boxJson.etkenMadde,
          kutuAdedi: boxJson.kutuAdedi > 0 ? boxJson.kutuAdedi : 30,
          gunlukDoz: boxJson.gunlukDoz > 0 ? boxJson.gunlukDoz : 1,
          categoryLabel: detectedCategory === "medication" ? "Reçeteli / Genel İlaç" : "Vitamin & Gıda Takviyesi",
          ingredients: [boxJson.etkenMadde, boxJson.dozaj].filter(Boolean).join(" "),
          suggestedDose: [boxJson.dozaj, boxJson.form ? `1 ${boxJson.form}` : ""].filter(Boolean).join(" · "),
          source: engineBadge
        };

        const medNameBefore = document.getElementById("barcodeDetectedMedicationName");
        if (medNameBefore) medNameBefore.value = "";
        applyBarcodeCatalogueMatch(productRecord, "AI-VISION");
        const effectiveCategory = detectedCategory === "unknown" ? currentBarcodeScannerMode : detectedCategory;
        renderBarcodeAiActions({ ...boxJson, engineLabel: engineBadge }, effectiveCategory);
        const actionsBox = document.getElementById("barcodeAiResultActions");
        if (actionsBox) window.setTimeout(() => actionsBox.scrollIntoView({ behavior: "smooth", block: "center" }), 350);
        showToast("Ürün tanındı", `${productRecord.name} tanındı. Kutudaki bilgilerle karşılaştırıp sonucun altındaki düğmeyle ekleyin.`, "success");
      } catch (error) {
        if (resultText) {
          renderBarcodeAiActions(null);
          resultText.textContent = `Görsel analizi tamamlanamadı: ${error?.message || "Bilinmeyen hata"}\n\nYukarıdaki Türkiye EAN-13 listesinden ürün seçebilir veya barkod numarasını elle girebilirsiniz.`;
        }
        if (resultBox) resultBox.classList.remove("hidden");
        showToast("Fotoğraf analiz edilemedi", error?.message || "AI görsel analizi başarısız oldu.", "warning");
      } finally {
        if (button) {
          button.disabled = false;
          button.innerHTML = original;
        }
      }
    }


    function showLabReferenceGuide(key) {
      const meta = VITA_LAB_APP_REFERENCE_META[key];
      const modal = document.getElementById("labReferenceGuideModal");
      if (!meta || !modal) return;
      const title = document.getElementById("labReferenceGuideTitle");
      const subtitle = document.getElementById("labReferenceGuideSubtitle");
      const val = document.getElementById("labReferenceGuideValue");
      const labVal = document.getElementById("labReferenceGuideLabValue");
      if (title) title.textContent = `${meta.name}: genel karşılaştırma aralığı`;
      if (subtitle) subtitle.textContent = "Yaklaşık genel bilgi · raporunuzdaki laboratuvar aralığı önceliklidir";
      if (val) val.textContent = getVitaAppLabReference(key, state.user?.gender || "K");
      const entered = String(document.getElementById(`inputLabRef-${key}`)?.value || state.labReferences?.[key] || "").trim();
      if (labVal) labVal.textContent = entered ? `Bu kayıtta yazılı laboratuvar aralığı: ${entered} (uyumlu birim/test olduğu hekim tarafından doğrulanmalıdır).` : "Bu tahlil için hastane referans aralığı girilmemiş. Raporunuzda aralık varsa buraya aynen yazın; uygulama aralığı yalnızca yaklaşık rehberlik sağlar.";
      modal.classList.remove("hidden"); modal.style.display = "flex"; modal.setAttribute("aria-hidden", "false");
    }
    function closeLabReferenceGuide() {
      const modal = document.getElementById("labReferenceGuideModal");
      if (modal) { modal.classList.add("hidden"); modal.style.display = "none"; modal.setAttribute("aria-hidden", "true"); }
    }
    function applyCompactMode() {
      // Sade/ayrıntılı görünüm seçeneği kaldırıldı; eski kayıtlı ayarların sayfayı gizlemesini önle.
      document.body.classList.remove("vita-compact");
      try { safeLocalStorageSetItem(`vitatakip_compact_mode_${activeUserId || "guest"}`, "false"); } catch (_) {}
    }
    function toggleCompactMode() {
      // Eski sürüm uyumluluğu: görünüm modu bu sürümde sabit ve tam görünümdedir.
      document.body.classList.remove("vita-compact");
    }

    function openKvkkInfoModal() {
      const modal = document.getElementById("kvkkInfoModal");
      if (modal) { modal.classList.remove("hidden"); modal.style.display = "flex"; modal.setAttribute("aria-hidden", "false"); }
    }
    function closeKvkkInfoModal() {
      const modal = document.getElementById("kvkkInfoModal");
      if (modal) { modal.classList.add("hidden"); modal.style.display = "none"; modal.setAttribute("aria-hidden", "true"); }
    }
    document.addEventListener("keydown", function (e) {
      const modal = document.getElementById("kvkkInfoModal");
      if (e.key === "Escape" && modal && modal.style.display === "flex") closeKvkkInfoModal();
    });

    function getVitaFeedbackStorageKey() {
      return `vitatakip_feedback_${activeUserId || "demo"}`;
    }

    function getVitaFeedbackEntries() {
      try {
        const value = JSON.parse(safeLocalStorageGetItem(getVitaFeedbackStorageKey()) || "[]");
        return Array.isArray(value) ? value : [];
      } catch (error) {
        console.warn("Geri bildirim kayıtları okunamadı.", error);
        return [];
      }
    }

    function storeVitaFeedbackEntries(entries) {
      try {
        return safeLocalStorageSetItem(getVitaFeedbackStorageKey(), JSON.stringify(entries)) !== false; // depolama dolu/kapalıysa başarısız sayılır
      } catch (error) {
        showToast("Kayıt yapılamadı", "Tarayıcı depolama alanı dolu veya kullanılamıyor olabilir.", "error");
        return false;
      }
    }

    function openVitaFeedback() {
      const modal = document.getElementById("feedbackModal");
      if (!modal) return;
      const area = document.getElementById("vitaFeedbackArea");
      const viewAreas = { "view-home": "Ana Sayfa", "view-labs": "Tahliller", "view-neyim": "NeyimVar?", "view-report": "Hekim Raporu" };
      if (area) area.value = viewAreas[state.activeTab] || "Genel";
      modal.classList.remove("hidden");
      modal.style.display = "flex";
      modal.setAttribute("aria-hidden", "false");
      renderVitaFeedbackHistory();
      const senderLine = document.getElementById("vitaFeedbackSenderLine"); if (senderLine) senderLine.textContent = getVitaFeedbackSenderName();
      const statusBox = document.getElementById("vitaFeedbackDeliveryStatus"); if (statusBox) { statusBox.classList.add("hidden"); statusBox.innerHTML = ""; }
      const message = document.getElementById("vitaFeedbackMessage");
      if (message) window.setTimeout(() => message.focus(), 30);
    }

    function closeVitaFeedback() {
      const modal = document.getElementById("feedbackModal");
      if (!modal) return;
      modal.classList.add("hidden");
      modal.style.display = "none";
      modal.setAttribute("aria-hidden", "true");
    }

    function renderVitaFeedbackHistory() {
      const container = document.getElementById("vitaFeedbackHistoryList");
      if (!container) return;
      const entries = getVitaFeedbackEntries().sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
      if (!entries.length) {
        container.innerHTML = `<p class="rounded-xl bg-slate-50 p-3 text-xs text-slate-500">Henüz geri bildirim kaydı yok.</p>`;
        return;
      }
      container.innerHTML = entries.slice(0, 10).map(item => {
        const dateLabel = item.createdAt ? new Date(item.createdAt).toLocaleString("tr-TR", { dateStyle: "short", timeStyle: "short" }) : "Tarih belirtilmemiş";
        const stars = "★".repeat(Math.max(1, Math.min(5, Number(item.rating) || 3)));
        return `<article class="rounded-xl border border-slate-200 bg-white p-3 vita-feedback-enter">
          <div class="flex items-start justify-between gap-2"><div><p class="text-[11px] font-black text-navy-900">${escapeHtmlText(item.type || "Geri bildirim")} · ${escapeHtmlText(item.area || "Genel")}</p><p class="mt-0.5 text-[10px] text-slate-400">${escapeHtmlText(dateLabel)} · <span class="${item.delivered === "direct" ? "text-emerald-700" : "text-slate-500"} font-bold">${item.delivered === "direct" ? "Geliştiriciye iletildi" : item.delivered === "mailto" ? "E-posta uygulamasıyla" : "Cihazda kayıtlı"}</span></p></div><button type="button" onclick="deleteVitaFeedback(${safeJsStringAttribute(item.id)})" class="min-h-8 min-w-8 rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-700" aria-label="Bu geri bildirimi sil"><i class="fa-solid fa-trash-can" aria-hidden="true"></i></button></div>
          <p class="mt-2 whitespace-pre-wrap break-words text-xs leading-relaxed text-slate-700">${escapeHtmlText(item.message || "")}</p><p class="mt-2 text-[10px] font-bold text-amber-600" aria-label="Kolaylık puanı ${Number(item.rating) || 3} / 5">${stars} <span class="text-slate-400">${Math.max(1, Math.min(5, Number(item.rating) || 3))}/5</span></p>
        </article>`;
      }).join("");
    }

    /* Geri bildirim alıcısı: arayüzde hiçbir yerde gösterilmez (yalnızca gönderim hedefi). */
    const VITA_DEVELOPER_FEEDBACK_EMAIL = "sxgsawet@gmail.com";
    // Direkt gönderim: FormSubmit.co AJAX uç noktası (ilk gönderimde adrese gelen e-postayla bir kez etkinleştirilir).
    const VITA_FEEDBACK_ENDPOINT = `https://formsubmit.co/ajax/${VITA_DEVELOPER_FEEDBACK_EMAIL}`;
    const VITA_FEEDBACK_APP_VERSION = "9.6.0";
    const VITA_FEEDBACK_MAX_ATTEMPTS = 8;

    function getVitaFeedbackSenderName() {
      return String(state.user?.name || "").trim() || "VitaTakip Kullanıcısı";
    }

    function buildVitaFeedbackEmailPayload(entry) {
      const subject = `[VitaTakip] ${entry.type || "Öneri"} - ${entry.area || "Genel"} (${entry.rating || 5}/5) · ${entry.sender || "Kullanıcı"}`;
      const body = [
        `VitaTakip Kullanıcı Geri Bildirimi`,
        `--------------------------------------------------`,
        `Gönderen: ${entry.sender || "VitaTakip Kullanıcısı"}`,
        `Bildirim Türü: ${entry.type || "Diğer"}`,
        `İlgili Bölüm: ${entry.area || "Genel"}`,
        `Kullanım Kolaylığı Puanı: ${entry.rating || 5} / 5`,
        `Tarih: ${new Date(entry.createdAt || Date.now()).toLocaleString("tr-TR")}`,
        `Uygulama Sürümü: ${entry.appVersion || VITA_FEEDBACK_APP_VERSION}`,
        ``,
        `Açıklama / Mesaj:`,
        `${entry.message || ""}`
      ].join("\n");
      return { subject, body };
    }

    /* Geri bildirim hiçbir sunucuya otomatik gönderilmez: cihazda kaydedilir ve kullanıcının
       kendi e-posta uygulaması hazır mesajla açılır; gönderim kararı tamamen kullanıcıdadır. */
    function submitVitaFeedback(event) {
      event.preventDefault();
      const messageInput = document.getElementById("vitaFeedbackMessage");
      const statusBox = document.getElementById("vitaFeedbackDeliveryStatus");
      const message = String(messageInput?.value || "").trim();
      if (message.length < 8) {
        showToast("Açıklama gerekli", "Lütfen en az 8 karakterlik bir açıklama yazın.", "warning");
        messageInput?.focus();
        return;
      }

      const entry = {
        id: `fb_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        type: document.getElementById("vitaFeedbackType")?.value || "Diğer",
        area: document.getElementById("vitaFeedbackArea")?.value || "Genel",
        rating: Math.max(1, Math.min(5, Number(document.getElementById("vitaFeedbackRating")?.value) || 3)),
        sender: getVitaFeedbackSenderName(),
        message: message.slice(0, 800),
        appVersion: VITA_FEEDBACK_APP_VERSION,
        createdAt: new Date().toISOString()
      };

      return sendVitaFeedbackDirect(entry);
    }

    /* DİREKT GÖNDER: FormSubmit.co AJAX ile arka planda geliştiricinin e-postasına iletilir
       (harici e-posta uygulaması açılmaz, sayfa yenilenmez). Yalnızca formdaki alanlar gönderilir;
       sağlık verisi eklenmez. Başarısız olursa form korunur ve klasik e-posta seçeneği sunulur. */
    let vitaFeedbackSending = false;
    async function sendVitaFeedbackDirect(entry) {
      if (vitaFeedbackSending) return false;
      const button = document.getElementById("btnSubmitVitaFeedback");
      const statusBox = document.getElementById("vitaFeedbackDeliveryStatus");
      const original = button ? button.innerHTML : "";
      vitaFeedbackSending = true;
      if (button) {
        button.disabled = true;
        button.setAttribute("aria-busy", "true");
        button.innerHTML = '<i aria-hidden="true" class="fa-solid fa-circle-notch fa-spin"></i> Gönderiliyor...';
      }
      if (statusBox) statusBox.classList.add("hidden");
      const payload = {
        "Gönderen": entry.sender,
        "Kullanım kolaylığı puanı": `${entry.rating} / 5`,
        "Bildirim türü": entry.type,
        "İlgili bölüm": entry.area,
        "Açıklama": entry.message,
        "Uygulama sürümü": entry.appVersion,
        "Gönderim zamanı": new Date(entry.createdAt).toLocaleString("tr-TR"),
        _subject: "[VitaTakip] Yeni Geri Bildirim",
        _template: "table",
        _captcha: "false"
      };
      let result = { ok: false, reason: "network" };
      try {
        const controller = typeof AbortController === "function" ? new AbortController() : null;
        const timer = controller ? setTimeout(() => controller.abort(), 15000) : null;
        const response = await fetch(VITA_FEEDBACK_ENDPOINT, {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify(payload),
          signal: controller ? controller.signal : undefined,
          credentials: "omit",
          // FormSubmit, gönderimi hangi siteden geldiğine göre (Referer) tanır; yoksa "web server" hatası verip reddeder.
          // Yalnızca site adresi (https://vitatakip.com.tr/) gönderilir, sayfa yolu gönderilmez.
          referrerPolicy: "origin"
        });
        if (timer) clearTimeout(timer);
        const data = await response.json().catch(() => ({}));
        const success = response.ok && String(data.success) !== "false";
        result = success
          ? { ok: true }
          : { ok: false, reason: /activat/i.test(String(data.message || "")) ? "activation" : "server", message: String(data.message || `HTTP ${response.status}`) };
      } catch (error) {
        result = { ok: false, reason: typeof navigator !== "undefined" && navigator.onLine === false ? "offline" : "network" };
      } finally {
        vitaFeedbackSending = false;
        if (button) { button.disabled = false; button.removeAttribute("aria-busy"); button.innerHTML = original; }
      }

      if (result.ok) {
        // Başarılı: bu tarayıcıdaki geçmişe de kaydedilir ve form sıfırlanır.
        const entries = getVitaFeedbackEntries();
        entries.unshift({ ...entry, delivered: "direct" });
        storeVitaFeedbackEntries(entries.slice(0, 100));
        const form = document.getElementById("vitaFeedbackForm");
        if (form) form.reset();
        const count = document.getElementById("vitaFeedbackCount");
        if (count) count.textContent = "0/800";
        if (statusBox) {
          statusBox.className = "vita-fb-status vita-fb-ok rounded-xl p-3 text-xs font-bold border";
          statusBox.innerHTML = `<i class="fa-solid fa-circle-check mr-1.5" aria-hidden="true"></i>Geri bildiriminiz doğrudan geliştiriciye iletildi. Teşekkürler!`;
          statusBox.classList.remove("hidden");
        }
        renderVitaFeedbackHistory();
        if (window.SoundEffects && typeof SoundEffects.playSuccess === "function") SoundEffects.playSuccess();
        return true;
      }

      // Hata: form korunur; kırmızı uyarı + yedek olarak klasik e-posta.
      const reasons = {
        offline: "İnternet bağlantısı yok gibi görünüyor; geri bildirim gönderilemedi.",
        network: "Sunucuya ulaşılamadı; geri bildirim gönderilemedi.",
        server: "Gönderim servisi şu an yanıt vermedi; geri bildirim gönderilemedi.",
        activation: "Gönderim servisi henüz etkinleştirilmemiş (geliştiricinin e-postasına gelen \"Activate Form\" bağlantısıyla bir kez etkinleştirilir); geri bildirim iletilemedi."
      };
      if (statusBox) {
        statusBox.className = "vita-fb-status vita-fb-error rounded-xl p-3 text-xs font-bold border";
        statusBox.innerHTML = `<div><i class="fa-solid fa-triangle-exclamation mr-1.5" aria-hidden="true"></i>${escapeHtmlText(reasons[result.reason] || reasons.network)} Yazdıklarınız silinmedi.</div>`
          + `<div class="vita-fb-actions"><button type="button" onclick="document.getElementById('vitaFeedbackForm').requestSubmit()"><i class="fa-solid fa-rotate-right" aria-hidden="true"></i> Tekrar dene</button>`
          + `<button type="button" onclick="sendVitaFeedbackViaEmailClientAndSave()"><i class="fa-solid fa-envelope" aria-hidden="true"></i> E-posta uygulamasıyla gönder</button></div>`;
        statusBox.classList.remove("hidden");
      }
      return false;
    }
    window.sendVitaFeedbackDirect = sendVitaFeedbackDirect;

    /* Yedek yol: klasik e-posta uygulaması (mailto). Kayıt bu tarayıcıya da eklenir. */
    function sendVitaFeedbackViaEmailClientAndSave() {
      const message = String(document.getElementById("vitaFeedbackMessage")?.value || "").trim();
      if (message.length >= 8) {
        const entries = getVitaFeedbackEntries();
        entries.unshift({
          id: `fb_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
          type: document.getElementById("vitaFeedbackType")?.value || "Diğer",
          area: document.getElementById("vitaFeedbackArea")?.value || "Genel",
          rating: Math.max(1, Math.min(5, Number(document.getElementById("vitaFeedbackRating")?.value) || 3)),
          sender: getVitaFeedbackSenderName(), message: message.slice(0, 800), appVersion: VITA_FEEDBACK_APP_VERSION,
          createdAt: new Date().toISOString(), delivered: "mailto"
        });
        storeVitaFeedbackEntries(entries.slice(0, 100));
        renderVitaFeedbackHistory();
      }
      sendVitaFeedbackViaEmailClient();
    }
    window.sendVitaFeedbackViaEmailClientAndSave = sendVitaFeedbackViaEmailClientAndSave;

    function sendVitaFeedbackViaEmailClient() {
      const messageInput = document.getElementById("vitaFeedbackMessage");
      const senderInput = document.getElementById("vitaFeedbackSenderName");
      const rawMsg = String(messageInput?.value || "").trim();
      const entries = getVitaFeedbackEntries();
      const latestEntry = rawMsg.length >= 3
        ? {
            type: document.getElementById("vitaFeedbackType")?.value || "Öneri / Geri Bildirim",
            area: document.getElementById("vitaFeedbackArea")?.value || "Genel",
            rating: Math.max(1, Math.min(5, Number(document.getElementById("vitaFeedbackRating")?.value) || 5)),
            sender: getVitaFeedbackSenderName(),
            message: rawMsg,
            createdAt: new Date().toISOString()
          }
        : (entries[0] || {
            type: "Genel Geri Bildirim",
            area: "Uygulama Geneli",
            rating: 5,
            sender: getVitaFeedbackSenderName(),
            message: "Merhaba, VitaTakip uygulaması hakkındaki görüş ve önerilerim:",
            createdAt: new Date().toISOString()
          });

      const { subject, body } = buildVitaFeedbackEmailPayload(latestEntry);

      const mailtoUrl = `mailto:${VITA_DEVELOPER_FEEDBACK_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
      window.location.href = mailtoUrl;
      showToast("E-posta uygulaması açıldı", "Mesajınız hazır; göndermek için e-posta uygulamanızda onaylayın.", "info");
    }

    window.sendVitaFeedbackViaEmailClient = sendVitaFeedbackViaEmailClient;

    function deleteVitaFeedback(id) {
      const entries = getVitaFeedbackEntries();
      const next = entries.filter(item => item.id !== id);
      if (next.length === entries.length) return;
      if (!storeVitaFeedbackEntries(next)) return;
      renderVitaFeedbackHistory();
      showToast("Kayıt silindi", "Geri bildirim bu tarayıcıdan kaldırıldı.", "info");
    }

    function clearVitaFeedback() {
      const entries = getVitaFeedbackEntries();
      if (!entries.length) {
        showToast("Kayıt yok", "Temizlenecek geri bildirim bulunmuyor.", "info");
        return;
      }
      if (!window.confirm("Bu tarayıcıda saklanan tüm geri bildirimler silinsin mi?")) return;
      if (!safeLocalStorageRemoveItem(getVitaFeedbackStorageKey())) { showToast("Silinemedi", "Tarayıcı depolama kaydı kaldırılamadı.", "error"); return; }
      renderVitaFeedbackHistory();
      showToast("Kayıtlar silindi", "Yerel geri bildirim listesi temizlendi.", "success");
    }

    function exportVitaFeedback() {
      const entries = getVitaFeedbackEntries();
      if (!entries.length) {
        showToast("Kayıt yok", "Dışa aktarılacak geri bildirim bulunmuyor.", "info");
        return;
      }
      const json = JSON.stringify({ app: "VitaTakip", exportDate: new Date().toISOString(), storage: "local-browser-prototype", entries }, null, 2);
      if (!vitaSaveTextFile(`VitaTakip_GeriBildirim_${new Date().toISOString().slice(0, 10)}.json`, "application/json", json)) {
        showToast("Kaydedilemedi", "Dosya kaydedilemedi. Depolama iznini ve boş alanı kontrol edin.", "error");
        return;
      }
      showToast("Dışa aktarıldı", "Geri bildirim kayıtları JSON dosyasına aktarıldı.", "success");
    }

    /* INTERAKTİF SPOTLIGHT TURU */
    
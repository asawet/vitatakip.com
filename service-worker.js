/* VitaTakip servis çalışanı — çevrimdışı açılış ve hızlı önbellek.
   Sunucu yoktur; yalnızca bu sitenin kendi dosyaları önbelleğe alınır. Kullanıcı verileri (localStorage/IndexedDB)
   burada tutulmaz. CACHE_VERSION ve CORE_FILES `node tools/build.mjs` ile otomatik güncellenir. */
const CACHE_VERSION = 'vitatakip-c5f91abb4e';
const CORE_FILES = [
  "./",
  "./index.html",
  "./manifest.json",
  "./css/app.css?v=c5f91abb4e",
  "./js/app.0.js?v=c5f91abb4e",
  "./js/app.1.js?v=c5f91abb4e",
  "./js/app.2.js?v=c5f91abb4e",
  "./js/app.3.js?v=c5f91abb4e",
  "./js/app.4.js?v=c5f91abb4e",
  "./icons/apple-touch-icon.png",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-512.png",
  "./vendor/fontawesome/webfonts/fa-brands-400.woff2",
  "./vendor/fontawesome/webfonts/fa-regular-400.woff2",
  "./vendor/fontawesome/webfonts/fa-solid-900.woff2",
  "./vendor/fontawesome/webfonts/fa-v4compatibility.woff2",
  "./data/tr-medications.json",
  "./data/tr-supplements.json",
  "./img/symptoms/brittle_nails.jpg",
  "./img/symptoms/dark_nail.jpg",
  "./img/symptoms/hair.jpg",
  "./img/symptoms/mouth.jpg",
  "./img/symptoms/nails.jpg",
  "./img/symptoms/rash.jpg",
  "./img/symptoms/spoon_nails.jpg",
  "./img/symptoms/tongue.jpg",
  "./vendor/chartjs/chart.umd.js",
  "./vendor/html5-qrcode/html5-qrcode.min.js",
  "./vendor/pdfjs/pdf.min.js",
  "./vendor/pdfjs/pdf.worker.min.js",
  "./vendor/supabase/supabase.js",
  "./vendor/zxing/zxing-browser.min.js"
];
const NAV_TIMEOUT_MS = 2500;

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_VERSION);
    // Bir dosya eksik olsa bile kurulum başarısız olmasın: tek tek eklenir. Önbellek atlanarak taze sürüm alınır.
    await Promise.all(CORE_FILES.map(url => cache.add(new Request(url, { cache: 'reload' })).catch(() => null)));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k.startsWith('vitatakip-') && k !== CACHE_VERSION).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

// Uygulama KAPALIYKEN bildirim (Web Push; supabase/functions/bildirim-gonder). İçerik sunucuda şifrelenir (RFC 8291).
// Aynı "tag" ile gelen bildirim (ör. uygulama açıkken yerel hatırlatma da çıktıysa) üst üste binmez, yerini alır.
self.addEventListener('push', event => {
  let m = {};
  try { m = event.data ? event.data.json() : {}; } catch (_) { m = { body: event.data ? event.data.text() : '' }; }
  const title = String(m.title || 'VitaTakip').slice(0, 80);
  const url = /^\.\/#view-[a-z-]+$/.test(String(m.url || '')) ? m.url : './';
  event.waitUntil(self.registration.showNotification(title, {
    body: String(m.body || '').slice(0, 200), tag: String(m.tag || 'vita').slice(0, 60), renotify: true,
    icon: './icons/icon-192.png', badge: './icons/icon-192.png', data: { url }
  }));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  // Bildirimdeki hedef (örn. "./#view-home"); yalnız aynı kökenli adreslere izin verilir.
  let target = './';
  try {
    const raw = event.notification.data && event.notification.data.url;
    if (raw) {
      const u = new URL(raw, self.registration.scope);
      if (u.origin === self.location.origin) target = u.href;
    }
  } catch (_) { /* varsayılan './' */ }
  event.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of all) {
      if ('focus' in client) {
        if (target !== './' && 'navigate' in client) { try { await client.navigate(target); } catch (_) {} }
        return client.focus();
      }
    }
    if (self.clients.openWindow) return self.clients.openWindow(target);
  })());
});

async function putInCache(req, res) {
  if (res && res.ok && res.type === 'basic') {
    const cache = await caches.open(CACHE_VERSION);
    await cache.put(req, res.clone()).catch(() => null);
  }
  return res;
}

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // Dış adresler (ör. kullanıcının kendi Gemini anahtarıyla yaptığı istekler) hiç önbelleğe alınmaz.
  if (url.origin !== self.location.origin) return;

  // Sayfa: önce ağ (en fazla NAV_TIMEOUT_MS), yavaş/yoksa anında önbellekteki sayfa
  if (req.mode === 'navigate') {
    // Uygulamanın kendisi (kök / index.html) değilse (ör. /tanitim/) index.html yedeği KULLANILMAZ: yavaş ağda tanıtım
    // sayfası yerine uygulama açılmasın. Bu sayfalar önce ağdan, çevrimdışıyken yalnız kendi önbellek kopyasından gelir.
    const scopePath = new URL(self.registration.scope).pathname;
    const isApp = url.pathname === scopePath || url.pathname === scopePath + 'index.html';
    if (!isApp) {
      event.respondWith(fetch(req).then(res => putInCache(url.search ? new Request(url.origin + url.pathname) : req, res))
        .catch(async () => (await caches.match(req, { ignoreSearch: true })) || Response.error()));
      return;
    }
    event.respondWith((async () => {
      const cached = (await caches.match(req, { ignoreSearch: true })) || (await caches.match('./index.html')) || (await caches.match('./'));
      // Sayfa sorgu dizesi olmadan saklanır (şifre sıfırlama bağlantısının token_hash'i önbelleğe yazılmaz)
      const network = fetch(req).then(res => putInCache(url.search ? new Request(url.origin + url.pathname) : req, res));
      if (!cached) return network.catch(() => Response.error());
      const timeout = new Promise(resolve => setTimeout(() => resolve(cached), NAV_TIMEOUT_MS));
      return Promise.race([network.catch(() => cached), timeout]);
    })());
    return;
  }

  // Diğer dosyalar: birebir aynı adres önbellekteyse anında verilir, arkada güncellenir (stale-while-revalidate).
  // Paketler ?v=<özet> taşır: yeni sürümün HTML'i asla eski paketle eşleşmez; eşleşme yoksa ağdan alınır,
  // ağ da yoksa (çevrimdışı) sürüm farkı gözetmeden son kopya kullanılır.
  event.respondWith((async () => {
    const exact = await caches.match(req);
    const network = fetch(req).then(res => putInCache(req, res)).catch(() => null);
    if (exact) { event.waitUntil(network); return exact; }
    return (await network) || (await caches.match(req, { ignoreSearch: true })) || Response.error();
  })());
});

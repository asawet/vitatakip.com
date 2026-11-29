# Üçüncü taraf kütüphaneler (yerel kopyalar)

Bu dosyalar uygulamanın çalışma anında dış sunuculara (CDN) bağlanmaması için yerel olarak barındırılır.
Sürüm yükseltirken ilgili npm paketinden yeniden kopyalayın ve `sw.js` içindeki `CACHE_VERSION` değerini artırın.

| Klasör | Paket / sürüm | Lisans | Kullanım |
|---|---|---|---|
| `fontawesome/` | @fortawesome/fontawesome-free 6.7.2 (yalnızca woff2 yazı tipleri; `fa-solid-900.woff2` uygulamanın kullandığı simgelere indirgenmiş alt kümedir — tam dosya `kaynak/`, yeniden üretim `tools/ikon-alt-kume.py`) | Yazı tipleri SIL OFL 1.1 (`LICENSE.txt`) | Simgeler |
| `pdfjs/` | pdfjs-dist 3.11.174 | Apache-2.0 | e-Nabız PDF tahlil aktarımı |
| `chartjs/` | chart.js 4.4.7 | MIT | Tekil trend grafiği |
| `html5-qrcode/` | html5-qrcode 2.3.8 | Apache-2.0 | Kamerayla barkod/karekod |
| `zxing/` | @zxing/browser 0.1.5 (@zxing/library içerir) | MIT/Apache-2.0 | Yedek barkod okuyucu |
| `supabase/` | @supabase/supabase-js 2.119.0 (dist/umd/supabase.js, sha256 a867edbcfb029370aeec7223dd6180b560b621fbe3bc64c6584fb0369d1b7bce) | MIT (`LICENSE`) | Bulut hesabı ve eşitleme (yalnızca bulut kullanılınca yüklenir) |
| `heic2any/` | heic2any 0.0.4 (dist/heic2any.min.js, sha256 CWPPpQ6eHn5q+SmkCoHj6Jimc/EnDq+mkX3RN+SWgWQ=) | MIT (`LICENSE`) | HEIC/HEIF fotoğrafları cihazda JPEG'e çevirme (yalnızca HEIC seçilince yüklenir) |

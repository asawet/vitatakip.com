"""Font Awesome solid yazı tipini YALNIZ uygulamanın kullandığı simgelere indirger (158 KB → ~17 KB).
Kaynak: vendor/fontawesome/kaynak/fa-solid-900.tam.woff2 (dokunulmaz, sayfa kullanmaz).
Çıktı:  vendor/fontawesome/webfonts/fa-solid-900.woff2
Simgeler: css/*.css içindeki Font Awesome kod noktaları (css/fontawesome.css yalnız kullanılan sınıfları içerir).
Yeni simge eklenince: css/fontawesome.css'e sınıfını ekleyin, bu betiği çalıştırın, `node tools/build.mjs`.
Gereken: pip install fonttools brotli   ·   Çalıştırma: python tools/ikon-alt-kume.py
Denetim: tests/ikon-yazi-tipi.mjs (CSS'teki her simge yazı tipinde var mı). Lisans: SIL OFL 1.1 alt kümeye izin verir."""
import glob, io, os, re, sys
from fontTools import subset
from fontTools.ttLib import TTFont

root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
src = os.path.join(root, 'vendor/fontawesome/kaynak/fa-solid-900.tam.woff2')
out = os.path.join(root, 'vendor/fontawesome/webfonts/fa-solid-900.woff2')
cps = set()
for f in glob.glob(os.path.join(root, 'css/*.css')) + [os.path.join(root, 'js/lazy-icon-fonts.js')]:
    if f.endswith('app.css'):
        continue
    for m in re.finditer(r'"\\?([0-9a-fA-F]{4,6})"', io.open(f, encoding='utf-8').read()):
        v = int(m.group(1), 16)
        if 0xE000 <= v <= 0xF8FF:
            cps.add(v)
full = TTFont(src).getBestCmap()
keep = sorted(c for c in cps if c in full)
opts = subset.Options(); opts.flavor = 'woff2'; opts.layout_features = ['*']
font = subset.load_font(src, opts)
s = subset.Subsetter(opts); s.populate(unicodes=keep); s.subset(font)
subset.save_font(font, out, opts)
print('%d simge (solid yazı tipinde olmayan %d: regular/brands) -> %s, %d bayt' % (len(keep), len(cps) - len(keep), os.path.relpath(out, root), os.path.getsize(out)))

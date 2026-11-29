/* E-posta yazım uyarısı ve ayrılmış alan adı (sahte bulut).
   - "gamil.com" gibi yazımda kayıt durur: "…@gmail.com mu demek istediniz? [Evet, düzelt] [Hayır, adresim doğru]"
   - Takma adla kayıtta hiçbir uyarı çıkmaz; "@hesap.vitatakip.com.tr" kendi e-posta olarak yazılamaz
     (sunucu kuralı: supabase/migrations/20261129170000_ayrilmis_alan_adi.sql — SQL testi oturumda 4/4)
   - Şifre sıfırlamada da aynı uyarı; girişte yalnız uyarı (engel yok)
   Çalıştırma: VT_PORT=8090 node tests/eposta-yazim.mjs */
import { boot, sleep } from './lib.mjs';
import { fakeCloudPreload } from './bulut-sahte.mjs';

const { b, p, errs } = await boot({ register: false, preload: fakeCloudPreload });
await p.setViewport({ width: 390, height: 844 }); p.setDefaultTimeout(20000); p.on('dialog', d => d.accept());
const results = []; const log = (n, ok, d) => { results.push(ok); console.log((ok ? 'OK   ' : 'FAIL ') + n + (d ? ' -> ' + d : '')); };
const fill = (id, v) => p.evaluate((id, v) => { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); }, id, v);
const users = () => p.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('__fakeUsers') || '{}')));
const typo = id => p.evaluate(id => { const e = document.getElementById(id + 'Typo'); return e && !e.classList.contains('hidden') ? e.textContent.replace(/\s+/g, ' ') : ''; }, id);
const err = () => p.evaluate(() => document.getElementById('cloudErrorMsg').textContent);
async function register(identifier) {
  await p.evaluate(() => { openAuthModal(); VitaAuthUI.showCloud(); VitaAuthUI.setAcct('patient'); VitaAuthUI.setMode('register'); });
  await fill('cloudInputFullName', 'Deneme Kişi'); await fill('cloudInputIdentifier', identifier); await fill('cloudInputPassword', 'sifre123'); await fill('cloudInputPasswordConfirm', 'sifre123');
  await p.evaluate(() => { cloudConsentCheckbox.checked = true; });
}
const submit = async () => { await p.evaluate(() => document.getElementById('cloudSubmitBtn').click()); await sleep(1500); };
const logout = async () => { await p.evaluate(() => { try { handleLogout(); } catch (e) {} }); await sleep(400); };

/* 1) gamil.com: kayıt durur, öneri görünür, hesap açılmaz */
await register('sxgsawet@gamil.com'); await sleep(600);
const live = await typo('cloudInputIdentifier');
log('Yazarken uyarı: "sxgsawet@gmail.com mu demek istediniz?"', /sxgsawet@gmail\.com mu demek istediniz\?/.test(live) && /Evet, düzelt/.test(live) && /Hayır, adresim doğru/.test(live), live);
await submit();
log('Seçim yapılmadan kayıt yapılmaz; açıklayıcı hata', (await users()).length === 0 && /E-posta adresinizi kontrol edin/.test(await err()), await err());

/* 2) "Evet, düzelt" → adres düzelir → kayıt gmail.com ile */
await p.evaluate(() => document.querySelector('#cloudInputIdentifierTypo .vta-typo-yes').click()); await sleep(200);
const fixed = await p.evaluate(() => document.getElementById('cloudInputIdentifier').value);
await submit();
const u2 = await users();
log('"Evet, düzelt" adresi düzeltir; hesap doğru adresle açılır', fixed === 'sxgsawet@gmail.com' && u2.includes('sxgsawet@gmail.com') && !u2.includes('sxgsawet@gamil.com'), JSON.stringify({ fixed, u2 }));
await logout();

/* 3) "Hayır, adresim doğru" → o adresle kayıt yapılabilir */
await register('kisi@gamil.com'); await submit();
await p.evaluate(() => document.querySelector('#cloudInputIdentifierTypo .vta-typo-no').click()); await sleep(200);
const hidden3 = (await typo('cloudInputIdentifier')) === '';
await submit();
log('"Hayır, adresim doğru": uyarı kalkar, yazılan adresle hesap açılır', hidden3 && (await users()).includes('kisi@gamil.com'), JSON.stringify(await users()));
await logout();

/* 4) Takma ad: hiçbir uyarı yok, kayıt normal */
await register('ayse_k'); await sleep(600);
const t4 = await typo('cloudInputIdentifier');
await submit();
await p.evaluate(() => { try { if (!document.getElementById('recoveryCodeBox').classList.contains('hidden')) { document.getElementById('recoveryAckCheckbox').click(); document.getElementById('recoveryContinueBtn').click(); } } catch (e) {} }); await sleep(600);
log('Takma adla kayıtta yazım uyarısı çıkmaz; hesap sistem adresiyle açılır', t4 === '' && (await users()).includes('ayse_k@hesap.vitatakip.com.tr'), JSON.stringify(await users()));
await logout();

/* 5) Sistem adresi kendi e-posta olarak yazılamaz */
await register('baskasi@hesap.vitatakip.com.tr'); await submit();
log('"@hesap.vitatakip.com.tr" e-posta olarak reddedilir (takma ad ayrılmış)', !(await users()).includes('baskasi@hesap.vitatakip.com.tr') && /takma ad hesaplarına ayrılmıştır/.test(await err()), await err());
await p.evaluate(() => { try { closeAuthModal(); } catch (e) {} });

/* 6) Şifre sıfırlama: yazım uyarısı gönderimi durdurur; "düzelt" sonrası gönderilir */
await p.evaluate(() => { openAuthModal(); VitaAuthUI.showCloud(); VitaAuthUI.setMode('login'); VitaPasswordReset.open(); }); await sleep(300);
await fill('resetIdentifier', 'sxgsawet@gmial.com');
const calls0 = await p.evaluate(() => (window.__calls || []).length);
await p.evaluate(() => document.getElementById('resetSubmitBtn').click()); await sleep(500);
const r6 = { typo: await typo('resetIdentifier'), msg: await p.evaluate(() => document.getElementById('resetErrorMsg').textContent), sent: await p.evaluate(n => (window.__calls || []).slice(n).some(c => /reset/i.test(c[0])), calls0) };
log('Şifre sıfırlamada "gmial.com" uyarısı; seçim yapılmadan gönderilmez', /sxgsawet@gmail\.com mu demek istediniz/.test(r6.typo) && /kontrol edin/.test(r6.msg) && !r6.sent, JSON.stringify(r6));
await p.evaluate(() => document.querySelector('#resetIdentifierTypo .vta-typo-yes').click()); await sleep(200);
log('Şifre sıfırlama: "Evet, düzelt" adresi düzeltir', (await p.evaluate(() => document.getElementById('resetIdentifier').value)) === 'sxgsawet@gmail.com');
await fill('resetIdentifier', 'ayse_k@hesap.vitatakip.com.tr');
await p.evaluate(() => document.getElementById('resetSubmitBtn').click()); await sleep(400);
log('Şifre sıfırlamada sistem adresi yazılırsa "yalnız takma adınızı yazın" denir', /yalnız takma adınızı yazın/.test(await p.evaluate(() => document.getElementById('resetErrorMsg').textContent)));
await p.evaluate(() => { try { VitaPasswordReset.back(); } catch (e) {} });

/* 7) Giriş: uyarı görünür ama engellemez (giriş denenir) */
await p.evaluate(() => { openAuthModal(); VitaAuthUI.showCloud(); VitaAuthUI.setMode('login'); });
await fill('cloudInputIdentifier', 'sxgsawet@gamil.com'); await fill('cloudInputPassword', 'sifre123'); await sleep(600);
const t7 = await typo('cloudInputIdentifier');
await submit();
log('Girişte uyarı görünür; giriş yine denenir (hatalı adresle hesap bulunamaz)', /gmail\.com mu demek istediniz/.test(t7) && /hatalı/.test(await err()), await err());

log('Sayfa hatası yok', errs.length === 0, errs.slice(0, 3).join(' | '));
console.log(`ÖZET ${results.filter(Boolean).length}/${results.length}`);
await b.close();

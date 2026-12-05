-- Güvenlik denetimi (2026-12-05), devam.
--
-- 1) Push adresi yalnız bilinen Web Push servislerinden olabilir. Önceden "https://" ile başlayan HER adres kabul
--    ediliyordu: giriş yapmış biri push_subscribe ile kendi seçtiği bir adresi kaydedip bildirim-gonder fonksiyonunu
--    (sunucu ağından) oraya istek atmaya zorlayabilir, yanıt vermeyen bir adresle ilaç hatırlatma turunu bekletebilirdi.
--    İzinli servisler: Google FCM (Chrome, Edge-Android, Samsung, Opera), Mozilla autopush (Firefox),
--    Microsoft WNS (Edge-Windows), Apple Web Push (Safari / iOS). Aynı kural fonksiyonda da denetlenir.
--    Mevcut satırların hepsi fcm.googleapis.com (2026-12-05 sayımı), kısıt eklenirken hiçbiri reddedilmez.
alter table public.push_subscriptions
  add constraint push_subscriptions_endpoint_host check (
    endpoint ~ '^https://(fcm\.googleapis\.com|android\.googleapis\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|([a-z0-9-]+\.)*notify\.windows\.com|web\.push\.apple\.com)(:443)?/'
  );

-- 2) Hasta hesabını silince, doktor notlarına yazdığı yanıtlar da silinir. Önceden author_id "on delete set null" ile
--    boşalıyor, yanıt metni notun doktorunda kalıyordu; oysa gizlilik metni "buluttaki tüm kayıtlarınız silinir" diyor
--    (tek istisna: doktorun hastaya yazdığı notlar doktorda anonim kalır). Doktorun kendi yanıtları bu istisnanın
--    parçası olarak (doktor silinince hastada) kalır. Yabancı anahtarın "set null" eylemi satırı UPDATE eder;
--    tetikleyici o anda çalışır (20261128140000_sahipsiz_not_temizligi.sql ile aynı yol).
create or replace function private.note_reply_purge_deleted_patient()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.author_id is null and new.author_role = 'patient' then
    delete from public.note_replies where id = new.id;
  end if;
  return null;
end;
$$;
revoke execute on function private.note_reply_purge_deleted_patient() from public, anon, authenticated;

create trigger note_replies_purge_deleted_patient
  after update of author_id on public.note_replies
  for each row execute function private.note_reply_purge_deleted_patient();

-- Daha önce silinmiş hastalardan kalan yanıtlar temizlenir
delete from public.note_replies where author_role = 'patient' and author_id is null;

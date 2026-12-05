-- Hesap güvenliği sıkılaştırması (güvenlik denetimi, 2026-12-05).
--
-- 1) Kurtarma kodu: istemci public.recovery_codes'a artık YAZAMAZ. Önceden tek başına oturum belirteci, hesabın kurtarma
--    kodu özetini istediği değerle değiştirebiliyordu; çalınmış bir oturum böylece kalıcı hesap ele geçirmeye dönüşürdü.
--    Kod artık "hesap-guvenlik" Edge Function'ında, mevcut şifre doğrulandıktan sonra sunucuda üretilir.
--    Kullanıcı kendi satırının varlığını / tarihini okumaya devam eder (Ayarlar'daki durum satırı).
drop policy if exists "kurtarma: kendi adına ekler" on public.recovery_codes;
drop policy if exists "kurtarma: kendi satırını yeniler" on public.recovery_codes;
drop policy if exists "kurtarma: kendi satırını siler" on public.recovery_codes;
revoke insert, update, delete on public.recovery_codes from authenticated;

-- 2) Oturum kapatma: şifre kurtarma kodla sıfırlandığında (sifre-kurtar) tüm oturumlar, şifre değiştirildiğinde
--    (hesap-guvenlik) bu cihaz dışındaki oturumlar kapatılır. auth.sessions silinince yenileme belirteçleri de silinir
--    (auth.refresh_tokens.session_id → on delete cascade). Zaten verilmiş erişim belirteci süresi dolana kadar geçerlidir.
--    Yalnız Edge Function'lar (service_role) çağırır.
create or replace function public.auth_revoke_sessions(p_user uuid, p_keep uuid default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare n integer;
begin
  if p_user is null then return 0; end if;
  delete from auth.sessions where user_id = p_user and (p_keep is null or id <> p_keep);
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke execute on function public.auth_revoke_sessions(uuid, uuid) from public, anon, authenticated;
grant execute on function public.auth_revoke_sessions(uuid, uuid) to service_role;

-- 3) Doktor notu: izin kaldırılınca (ya da doktor onayı geri alınınca) erişim veritabanında biter
--    (20261128120000_doktor_paneli.sql tasarım ilkesi). Eski UPDATE politikası yalnız yazarlığa bakıyordu: izni kaldırılmış
--    doktor, hastanın "Doktorum" ekranında özgün tarihiyle görünen notu sessizce değiştirebiliyordu. Uygulama notu hiç
--    düzenlemediği için düzenleme kapatılır. Silme, aktif + onaylı bağlantı sürerken yapılabilir; hastası hesabını silmiş
--    (patient_id null, "Anonim hasta") notunu doktor yine silebilir.
drop policy if exists "not: yazan doktor düzenler" on public.doctor_notes;
revoke update (body) on public.doctor_notes from authenticated;
revoke update on public.doctor_notes from authenticated;

drop policy if exists "not: yazan doktor siler" on public.doctor_notes;
create policy "not: yazan doktor bağlantı sürerken siler"
  on public.doctor_notes for delete
  to authenticated
  using (
    (select auth.uid()) = doctor_id
    and (patient_id is null or patient_id in (select private.my_patient_ids()))
  );

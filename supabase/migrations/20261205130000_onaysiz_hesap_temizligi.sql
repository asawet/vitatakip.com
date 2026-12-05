-- E-posta onayı zorunlu (2026-12-05, Supabase panelinde "Confirm email" açık). Gerçek olmayan bir adresle açılan hesap
-- onaylanamaz, giriş yapamaz; bu temizlik onu kalıcı olarak da bırakmaz: 24 saat içinde onaylanmayan hesap tamamen
-- silinir (profil ve bağlı kayıtlar auth.users silinince "on delete cascade" ile gider). Takma adla açılmış eski
-- (sunum) hesaplar onaylı olduğundan ve ayrıca alan adıyla hariç tutulduğundan etkilenmez.
-- Kayıttaki ön eleme (geçici e-posta servisi, posta almayan alan adı): supabase/functions/eposta-kontrol.
create or replace function private.purge_unconfirmed_users()
returns int language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  delete from auth.users u
  where u.email_confirmed_at is null
    and u.created_at < now() - interval '24 hours'
    and coalesce(u.is_anonymous, false) = false
    and lower(coalesce(u.email, '')) not like '%@hesap.vitatakip.com.tr';
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function private.purge_unconfirmed_users() from public, anon, authenticated;

select cron.unschedule('vita-onaysiz-hesap-temizligi') where exists (select 1 from cron.job where jobname = 'vita-onaysiz-hesap-temizligi');
select cron.schedule('vita-onaysiz-hesap-temizligi', '17 * * * *', $$ select private.purge_unconfirmed_users(); $$);

-- VitaTakip — "@hesap.vitatakip.com.tr" takma ad hesaplarına AYRILMIŞTIR.
-- Takma adla kayıtta uygulama kullanıcı için <takma_ad>@hesap.vitatakip.com.tr adresini kendisi oluşturur
-- (js/bulut.js usernameToEmail) ve meta veride username gönderir. Biri e-posta kutusuna bu alan adını doğrudan yazarsa
-- (ör. ayse@hesap.vitatakip.com.tr) başkasının takma adını önceden kapabilirdi. Kural: bu alan adıyla hesap yalnız
-- meta verideki geçerli takma adla BİREBİR eşleşirse açılır; aksi hâlde kayıt reddedilir. Mevcut hesaplar kurala uyuyor
-- (2026-11-29: 2/2). İstemci de aynı denetimi yapar ve anlaşılır uyarı gösterir (js/bulut-giris.js).
create or replace function private.handle_new_user()
 returns trigger language plpgsql security definer set search_path to '' as $function$
declare
  meta  jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  uname text  := lower(coalesce(meta ->> 'username', ''));
  is_doctor boolean := meta ->> 'account_type' = 'doctor';
begin
  if lower(coalesce(new.email, '')) like '%@hesap.vitatakip.com.tr'
     and not (uname ~ '^[a-z0-9_]{3,20}$' and lower(new.email) = uname || '@hesap.vitatakip.com.tr') then
    raise exception 'reserved_domain: hesap.vitatakip.com.tr takma ad hesaplarına ayrılmıştır' using errcode = '22023';
  end if;
  insert into public.profiles (id, username, full_name, account_type, doctor_code)
  values (
    new.id,
    case when uname ~ '^[a-z0-9_]{3,20}$' then uname end,
    left(coalesce(meta ->> 'full_name', ''), 120),
    case when is_doctor then 'doctor' else 'patient' end,
    case when is_doctor then private.new_doctor_code() end
  );
  return new;
end;
$function$;

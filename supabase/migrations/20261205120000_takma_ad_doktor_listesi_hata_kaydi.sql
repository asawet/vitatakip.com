-- Güvenlik denetimi (2026-12-05), devam: düşük öncelikli bulgular.
--
-- 1) Yeni hesaplar yalnız gerçek e-postayla açılır; takma adla (...@hesap.vitatakip.com.tr) yeni kayıt kapandı.
--    Takma adla açılmış eski hesaplar (sunum hesapları, 2026-12-05: 6 hesap) aynen kalır: giriş, kurtarma kodu ve
--    "@takma_ad" ile doktor daveti çalışır (bu tetikleyici yalnız YENİ kullanıcıda çalışır).
--    Denetim bulgusu da kapanır: önceden meta verideki "username" HER e-posta için profiles.username'e yazılıyordu;
--    biri normal e-postayla doğrudan signUp çağırıp başkasının takma adını kapabilirdi. Artık yeni hesaba takma ad
--    yazılmaz. Uygulama da kayıtta yalnız e-posta kabul eder (js/bulut.js aliasSignupAllowed).
create or replace function private.handle_new_user()
 returns trigger language plpgsql security definer set search_path to '' as $function$
declare
  meta  jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  is_doctor boolean := meta ->> 'account_type' = 'doctor';
begin
  if lower(coalesce(new.email, '')) like '%@hesap.vitatakip.com.tr' then
    raise exception 'reserved_domain: takma adla yeni hesap açılamaz; e-posta adresinizle kayıt olun' using errcode = '22023';
  end if;
  insert into public.profiles (id, username, full_name, account_type, doctor_code)
  values (
    new.id,
    null,
    left(coalesce(meta ->> 'full_name', ''), 120),
    case when is_doctor then 'doctor' else 'patient' end,
    case when is_doctor then private.new_doctor_code() end
  );
  return new;
end;
$function$;

-- 2) Yönetici doktor listesi bozuk bir kayıtla kırılmaz. doctor_pledge_at istemcinin yazdığı meta veridir; önceden
--    yalnız "YYYY-AA-GGT" ile başlıyor diye timestamptz'e çevriliyordu ("2026-13-45T..." gibi bir değer tüm listeyi
--    hataya düşürür, yönetici doktor onaylayamazdı). Artık geçersiz değer boş gösterilir.
create or replace function public.admin_list_doctors()
returns table (
  id uuid, full_name text, doctor_code text, doctor_verified boolean, created_at timestamptz,
  login text, pledge_at timestamptz, active_patients bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.is_admin() then
    raise exception 'Bu işlem yalnız yöneticiler içindir.' using errcode = '42501';
  end if;
  return query
    select p.id, p.full_name, p.doctor_code, p.doctor_verified, p.created_at,
           case when u.email like '%@hesap.vitatakip.com.tr' then '@' || coalesce(p.username, '') else u.email::text end,
           case when (u.raw_user_meta_data ->> 'doctor_pledge_at') ~ '^\d{4}-\d{2}-\d{2}T'
                 and pg_input_is_valid(u.raw_user_meta_data ->> 'doctor_pledge_at', 'timestamptz')
                then (u.raw_user_meta_data ->> 'doctor_pledge_at')::timestamptz end,
           (select count(*) from public.patient_doctor_links l where l.doctor_id = p.id and l.status = 'active')
    from public.profiles p
    join auth.users u on u.id = p.id
    where p.account_type = 'doctor'
    order by p.doctor_verified, p.created_at desc;
end;
$$;
revoke all on function public.admin_list_doctors() from public, anon;
grant execute on function public.admin_list_doctors() to authenticated;

-- 3) Hata kaydı: oturumsuz çağrılar gerçek hataları silemez, kişi listesi sınırsız büyümez.
--    - Tablo doluyken (2000) yalnız kapatılmış ya da 7 günden eski hata yer açmak için silinir; hepsi yeni ve açıksa
--      yeni hata TÜRÜ kaydedilmez (var olanların sayısı artmaya devam eder). Önceden sahte iletilerle son günlerin
--      gerçek hataları silinebiliyordu.
--    - Silinen hatanın kişi kayıtları da silinir (tetikleyici; yönetici silmesi dahil her yol). Eski artıklar temizlenir.
create or replace function private.client_error_people_purge()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from private.client_error_people where fingerprint = old.fingerprint;
  return null;
end $$;
revoke execute on function private.client_error_people_purge() from public, anon, authenticated;
drop trigger if exists client_errors_people_purge on public.client_errors;
create trigger client_errors_people_purge after delete on public.client_errors
  for each row execute function private.client_error_people_purge();
delete from private.client_error_people p where not exists (select 1 from public.client_errors e where e.fingerprint = p.fingerprint);

create or replace function public.error_report(p_items jsonb, p_device text, p_version text, p_client text)
returns int language plpgsql security definer set search_path = '' as $$
declare
  it jsonb; n int := 0; fp text; msg text; src text; who text; is_new boolean; admins uuid[]; freed uuid;
  me uuid := (select auth.uid());
begin
  if jsonb_typeof(p_items) <> 'array' then return 0; end if;
  who := case when me is not null then private.person_hash(me) else 'cihaz:' || left(regexp_replace(coalesce(p_client, ''), '[^a-z0-9]', '', 'gi'), 32) end;
  for it in select * from jsonb_array_elements(p_items) limit 10 loop
    msg := left(btrim(regexp_replace(coalesce(it->>'message', ''), '[[:cntrl:]]', ' ', 'g')), 400);
    src := left(coalesce(it->>'source', ''), 200);
    if length(msg) < 2 then continue; end if;
    fp := md5(msg || '|' || src);
    is_new := not exists (select 1 from public.client_errors e where e.fingerprint = fp);
    if is_new and (select count(*) from public.client_errors) >= 2000 then
      freed := null;
      delete from public.client_errors where id = (
        select e.id from public.client_errors e
        where e.status <> 'open' or e.last_at < now() - interval '7 days'
        order by (e.status = 'open'), e.last_at limit 1)
      returning id into freed;
      if freed is null then continue; end if; -- dolu ve hepsi yeni/açık: yeni tür kaydedilmez
    end if;
    insert into public.client_errors as e (fingerprint, kind, message, source, stack, app_version, last_device, last_page)
    values (fp, case when it->>'kind' = 'rejection' then 'rejection' else 'error' end, msg, src,
            left(coalesce(it->>'stack', ''), 2000), left(coalesce(p_version, ''), 40), left(coalesce(p_device, ''), 80), left(coalesce(it->>'page', ''), 60))
    on conflict (fingerprint) do update set
      count = e.count + case when coalesce(it->>'count', '') ~ '^[0-9]{1,3}$' then greatest(1, least((it->>'count')::int, 50)) else 1 end,
      last_at = now(), app_version = excluded.app_version, last_device = excluded.last_device, last_page = excluded.last_page,
      stack = case when excluded.stack <> '' then excluded.stack else e.stack end,
      reopened = e.reopened or e.status = 'fixed',
      status = case when e.status = 'fixed' then 'open' else e.status end;
    if (select count(*) from private.client_error_people p where p.fingerprint = fp) < 500 then
      insert into private.client_error_people(fingerprint, who) values (fp, who) on conflict do nothing;
    end if;
    -- Yeni hata türü: yöneticilere push (10 dakikada en fazla bir)
    if is_new then
      select array_agg(id) into admins from public.profiles where is_admin is true;
      if admins is not null and public.push_mark('00000000-0000-0000-0000-000000000000'::uuid, 'errpush|' || to_char(date_trunc('minute', now()) - make_interval(mins => extract(minute from now())::int % 10), 'YYYYMMDDHH24MI')) then
        perform private.push_send(admins, 'Yeni uygulama hatası', 'Bir kullanıcının cihazında yeni bir hata oluştu. Yönetici > Hatalar.', 'vita-admin-errors', './#view-admin');
      end if;
    end if;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.error_report(jsonb, text, text, text) from public;
grant execute on function public.error_report(jsonb, text, text, text) to anon, authenticated;

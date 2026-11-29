-- VitaTakip — istemci hata kaydı: kullanıcıların cihazında oluşan JavaScript hataları (js/hata-kaydi.js) buraya gelir;
-- Yönetici Paneli > Hatalar'da gruplanmış görünür.
-- - client_errors: aynı hata (ileti + dosya:satır) tek satır; sayı, kişi sayısı, ilk/son görülme, son cihaz ve sürüm.
--   Tablo istemciye KAPALI. Yazma yalnız error_report (anon + authenticated; giriş ekranındaki hatalar da görülsün).
-- - Kötüye kullanım sınırları: çağrı başına ≤ 10 kayıt, metin uzunlukları sınırlı, en fazla 2000 farklı hata
--   (dolarsa en eski kapalı / en eski kayıt silinir), kişi listesi hata başına ≤ 500.
-- - Kimin yaşadığı saklanmaz: kişi sayımı için private.person_hash (HMAC) ya da oturumsuzsa cihaz rastgele kimliği.
-- - "Düzeltildi" işaretlenen hata yeniden görülürse kendiliğinden açılır (reopened).
-- - Yeni hata türü: yöneticilere push (en fazla 10 dakikada bir).

create table if not exists public.client_errors (
  id uuid primary key default gen_random_uuid(),
  fingerprint text not null unique,
  kind text not null default 'error' check (kind in ('error', 'rejection')),
  message text not null check (length(message) <= 400),
  source text not null default '' check (length(source) <= 200),
  stack text not null default '' check (length(stack) <= 2000),
  app_version text not null default '' check (length(app_version) <= 40),
  last_device text not null default '' check (length(last_device) <= 80),
  last_page text not null default '' check (length(last_page) <= 60),
  count int not null default 1,
  status text not null default 'open' check (status in ('open', 'fixed', 'ignored')),
  reopened boolean not null default false,
  first_at timestamptz not null default now(),
  last_at timestamptz not null default now()
);
create index if not exists client_errors_last_idx on public.client_errors(last_at desc);
alter table public.client_errors enable row level security;
revoke all on public.client_errors from anon, authenticated;

create table if not exists private.client_error_people (
  fingerprint text not null,
  who text not null,
  primary key (fingerprint, who)
);

create or replace function public.error_report(p_items jsonb, p_device text, p_version text, p_client text)
returns int language plpgsql security definer set search_path = '' as $$
declare
  it jsonb; n int := 0; fp text; msg text; src text; who text; is_new boolean; admins uuid[];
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
      delete from public.client_errors where id = (select e.id from public.client_errors e order by (e.status = 'open'), e.last_at limit 1);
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

create or replace function public.admin_errors_list(p_limit int default 200)
returns table (id uuid, kind text, message text, source text, stack text, app_version text, last_device text, last_page text,
               count int, people int, status text, reopened boolean, first_at timestamptz, last_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'Bu işlem yalnız yöneticiler içindir.' using errcode = '42501'; end if;
  return query select e.id, e.kind, e.message, e.source, e.stack, e.app_version, e.last_device, e.last_page, e.count,
      (select count(*)::int from private.client_error_people p where p.fingerprint = e.fingerprint), e.status, e.reopened, e.first_at, e.last_at
    from public.client_errors e order by (e.status = 'open') desc, e.last_at desc limit least(greatest(coalesce(p_limit, 200), 1), 500);
end $$;
create or replace function public.admin_errors_set_status(p_id uuid, p_status text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'Bu işlem yalnız yöneticiler içindir.' using errcode = '42501'; end if;
  if p_status not in ('open', 'fixed', 'ignored') then return false; end if;
  update public.client_errors set status = p_status, reopened = case when p_status = 'open' then reopened else false end where id = p_id;
  return found;
end $$;
revoke all on function public.admin_errors_list(int), public.admin_errors_set_status(uuid, text) from public, anon;
grant execute on function public.admin_errors_list(int), public.admin_errors_set_status(uuid, text) to authenticated;

-- push_mark yalnız service_role'e açıktı; error_report (SECURITY DEFINER, sahibi postgres) içinden çağrılabilir.

create or replace function public.admin_stats()
 returns jsonb language plpgsql stable security definer set search_path to '' as $function$
declare
  today date := (now() at time zone 'Europe/Istanbul')::date;
begin
  if not private.is_admin() then
    raise exception 'Bu işlem yalnız yöneticiler içindir.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'users_total',      (select count(*) from public.profiles),
    'patients',         (select count(*) from public.profiles where account_type = 'patient'),
    'doctors_verified', (select count(*) from public.profiles where account_type = 'doctor' and doctor_verified),
    'doctors_pending',  (select count(*) from public.profiles where account_type = 'doctor' and not doctor_verified),
    'admins',           (select count(*) from public.profiles where is_admin),
    'username_accounts',(select count(*) from public.profiles where username is not null),
    'no_recovery_code', (select count(*) from public.profiles p where p.username is not null
                           and not exists (select 1 from public.recovery_codes c where c.user_id = p.id)),
    'new_7d',           (select count(*) from public.profiles where created_at > now() - interval '7 days'),
    'new_30d',          (select count(*) from public.profiles where created_at > now() - interval '30 days'),
    'active_7d',        (select count(*) from auth.users where last_sign_in_at > now() - interval '7 days'),
    'links_active',     (select count(*) from public.patient_doctor_links where status = 'active'),
    'requests_pending', (select count(*) from public.access_requests where status = 'pending'),
    'notes_total',      (select count(*) from public.doctor_notes),
    'cloud_users',      (select count(distinct user_id) from public.user_stores),
    'cloud_bytes',      (select coalesce(sum(octet_length(data::text)), 0) from public.user_stores),
    'ai_today',         (select coalesce(sum(count), 0) from public.ai_usage where day = today),
    'ai_users_today',   (select count(*) from public.ai_usage where day = today and count > 0),
    'feedback_new',     (select count(*) from public.feedback where status = 'new'),
    'feedback_total',   (select count(*) from public.feedback),
    'errors_open',      (select count(*) from public.client_errors where status = 'open'),
    'errors_24h',       (select count(*) from public.client_errors where last_at > now() - interval '24 hours')
  );
end;
$function$;

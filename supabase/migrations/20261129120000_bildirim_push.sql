-- VitaTakip — uygulama KAPALIYKEN bildirim (Web Push). Sunucu fonksiyonu: supabase/functions/bildirim-gonder.
--
-- 1) push_subscriptions: cihazın push adresi (endpoint + şifreleme anahtarları), saat dilimi, ilaç hatırlatma tercihi.
--    Tablo istemciye KAPALI; yazma yalnız push_subscribe / push_unsubscribe (kendi hesabı) ile.
-- 2) VAPID anahtarları ve tetikleyici sırrı private.app_secrets'ta (sunucuda üretilir; depoda / istemcide yok).
--    Sunucu fonksiyonu anahtarlara yalnız service_role ile (push_keys / push_keys_init) erişir.
-- 3) Olay tetikleyicileri (pg_net ile fonksiyona istek): doktor notu → hasta; not yanıtı → karşı taraf;
--    erişim isteği → hasta; istek kabulü → doktor; doktor onayı → doktor; yeni doktor başvurusu → yöneticiler.
--    Bildirim metni GENEL tutulur (kilit ekranında sağlık bilgisi görünmesin): not içeriği gönderilmez.
-- 4) pg_cron: her dakika ilaç/takviye hatırlatma turu (fonksiyon saati gelen dozları hesaplar; aynı doz bir kez).

create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron;

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique check (endpoint ~ '^https://' and length(endpoint) <= 1000),
  p256dh text not null check (length(p256dh) between 40 and 200),
  auth text not null check (length(auth) between 10 and 60),
  tz text not null default 'Europe/Istanbul' check (length(tz) <= 60),
  reminders boolean not null default true,
  created_at timestamptz not null default now(),
  last_ok_at timestamptz,
  fail_count int not null default 0
);
create index if not exists push_subscriptions_user_idx on public.push_subscriptions(user_id);
alter table public.push_subscriptions enable row level security;
revoke all on public.push_subscriptions from anon, authenticated;

-- Gönderilmiş hatırlatmalar (aynı doz aynı gün bir kez) + test gönderim sayacı
create table if not exists private.push_sent (
  user_id uuid not null,
  key text not null,
  day date not null default current_date,
  at timestamptz not null default now(),
  primary key (user_id, key, day)
);

-- Tetikleyici sırrı (pg_net isteğini fonksiyon doğrular)
insert into private.app_secrets(key, value) values ('push_hook_secret', extensions.gen_random_bytes(32))
on conflict (key) do nothing;

/* ---------- İstemci: abonelik ---------- */
create or replace function public.push_subscribe(p_endpoint text, p_p256dh text, p_auth text, p_tz text, p_reminders boolean)
returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  if (select count(*) from public.push_subscriptions where user_id = me and endpoint <> p_endpoint) >= 10 then
    delete from public.push_subscriptions where id = (select id from public.push_subscriptions where user_id = me order by created_at limit 1);
  end if;
  -- Aynı cihaz adresi başka hesaptaysa (ortak cihaz) yeni hesaba geçer: önceki hesabın bildirimi bu cihaza gelmez
  insert into public.push_subscriptions(user_id, endpoint, p256dh, auth, tz, reminders)
  values (me, p_endpoint, p_p256dh, p_auth, coalesce(nullif(p_tz, ''), 'Europe/Istanbul'), coalesce(p_reminders, true))
  on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth,
    tz = excluded.tz, reminders = excluded.reminders, fail_count = 0;
  return true;
end $$;
create or replace function public.push_unsubscribe(p_endpoint text)
returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  delete from public.push_subscriptions where endpoint = p_endpoint and user_id = auth.uid();
  return true;
end $$;
revoke all on function public.push_subscribe(text, text, text, text, boolean), public.push_unsubscribe(text) from public, anon;
grant execute on function public.push_subscribe(text, text, text, text, boolean), public.push_unsubscribe(text) to authenticated;

/* ---------- Sunucu fonksiyonu (yalnız service_role) ---------- */
create or replace function public.push_keys()
returns jsonb language sql security definer set search_path = private, pg_temp as $$
  select convert_from(value, 'UTF8')::jsonb from private.app_secrets where key = 'push_vapid';
$$;
create or replace function public.push_keys_init(p_keys jsonb)
returns jsonb language plpgsql security definer set search_path = private, pg_temp as $$
begin
  insert into private.app_secrets(key, value) values ('push_vapid', convert_to(p_keys::text, 'UTF8')) on conflict (key) do nothing;
  return (select convert_from(value, 'UTF8')::jsonb from private.app_secrets where key = 'push_vapid');
end $$;
create or replace function public.push_hook_ok(p_secret text)
returns boolean language sql security definer set search_path = private, pg_temp as $$
  select exists (select 1 from private.app_secrets where key = 'push_hook_secret' and encode(value, 'hex') = p_secret);
$$;
-- Hatırlatma / test kaydı: ilk kez işaretlenirse true (gönder), daha önce varsa false
create or replace function public.push_mark(p_user uuid, p_key text)
returns boolean language plpgsql security definer set search_path = private, pg_temp as $$
begin
  insert into private.push_sent(user_id, key) values (p_user, left(p_key, 200));
  return true;
exception when unique_violation then return false;
end $$;
create or replace function public.push_count_today(p_user uuid, p_prefix text)
returns int language sql security definer set search_path = private, pg_temp as $$
  select count(*)::int from private.push_sent where user_id = p_user and day = current_date and key like p_prefix || '%';
$$;
revoke all on function public.push_keys(), public.push_keys_init(jsonb), public.push_hook_ok(text), public.push_mark(uuid, text), public.push_count_today(uuid, text) from public, anon, authenticated;
grant execute on function public.push_keys(), public.push_keys_init(jsonb), public.push_hook_ok(text), public.push_mark(uuid, text), public.push_count_today(uuid, text) to service_role;

/* ---------- Olay → sunucu fonksiyonu (pg_net) ---------- */
create or replace function private.push_send(p_users uuid[], p_title text, p_body text, p_tag text, p_url text)
returns void language plpgsql security definer set search_path = private, public, extensions, pg_temp as $$
declare targets uuid[];
begin
  select array_agg(distinct user_id) into targets from public.push_subscriptions where user_id = any(p_users);
  if targets is null then return; end if; -- aboneliği olmayan kullanıcı için istek atılmaz
  perform net.http_post(
    url := 'https://lwcdtfwtecomsvucmipp.supabase.co/functions/v1/bildirim-gonder',
    body := jsonb_build_object('kind', 'event', 'users', to_jsonb(targets), 'title', p_title, 'body', p_body, 'tag', p_tag, 'url', p_url),
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-hook-secret', (select encode(value, 'hex') from private.app_secrets where key = 'push_hook_secret')),
    timeout_milliseconds := 5000);
exception when others then
  raise warning 'push_send: %', sqlerrm; -- bildirim gönderilemese de asıl işlem (not, yanıt…) etkilenmez
end $$;

create or replace function private.push_on_note() returns trigger language plpgsql security definer set search_path = private, public, pg_temp as $$
begin
  perform private.push_send(array[new.patient_id], 'Doktorunuzdan yeni not', 'VitaTakip''te doktorunuzdan yeni bir not var. Görmek için dokunun.', 'vita-doctor', './#view-report');
  return new;
end $$;
create or replace function private.push_on_reply() returns trigger language plpgsql security definer set search_path = private, public, pg_temp as $$
declare n record;
begin
  select doctor_id, patient_id into n from public.doctor_notes where id = new.note_id;
  if n is null then return new; end if;
  if new.author_role = 'doctor' then
    perform private.push_send(array[n.patient_id], 'Doktorunuz yanıt verdi', 'VitaTakip''te doktorunuzdan yeni bir yanıt var. Görmek için dokunun.', 'vita-doctor', './#view-report');
  else
    perform private.push_send(array[n.doctor_id], 'Hastanızdan yanıt', 'VitaTakip''te bir hastanızdan yeni yanıt var. Görmek için dokunun.', 'vita-doctor', './#view-doctor');
  end if;
  return new;
end $$;
create or replace function private.push_on_request() returns trigger language plpgsql security definer set search_path = private, public, pg_temp as $$
begin
  if tg_op = 'INSERT' and new.status = 'pending' then
    perform private.push_send(array[new.patient_id], 'Erişim isteği', 'Bir doktor kayıtlarınızı görmek için izin istiyor. Rapor > Doktorum''dan yanıtlayabilirsiniz.', 'vita-request', './#view-report');
  elsif tg_op = 'UPDATE' and new.status = 'accepted' and old.status is distinct from 'accepted' then
    perform private.push_send(array[new.doctor_id], 'Hasta isteğinizi kabul etti', 'Bir hasta kayıtlarını görmenize izin verdi; Hastalarım listesinde.', 'vita-doctor', './#view-doctor');
  end if;
  return new;
end $$;
create or replace function private.push_on_profile() returns trigger language plpgsql security definer set search_path = private, public, pg_temp as $$
declare admins uuid[];
begin
  if tg_op = 'UPDATE' and new.account_type = 'doctor' and coalesce(new.doctor_verified, false) and not coalesce(old.doctor_verified, false) then
    perform private.push_send(array[new.id], 'Hesabınız onaylandı', 'Doktor hesabınız onaylandı. Artık hastalar size erişim izni verebilir.', 'vita-verified', './#view-doctor');
  elsif new.account_type = 'doctor' and not coalesce(new.doctor_verified, false)
        and (tg_op = 'INSERT' or old.account_type is distinct from 'doctor') then
    select array_agg(id) into admins from public.profiles where is_admin is true;
    if admins is not null then
      perform private.push_send(admins, 'Doktor onay bekliyor', 'Yeni bir doktor hesabı onay bekliyor. Yönetici > Doktorlar.', 'vita-admin-doctors', './#view-admin');
    end if;
  end if;
  return new;
end $$;

drop trigger if exists push_note on public.doctor_notes;
create trigger push_note after insert on public.doctor_notes for each row execute function private.push_on_note();
drop trigger if exists push_reply on public.note_replies;
create trigger push_reply after insert on public.note_replies for each row execute function private.push_on_reply();
drop trigger if exists push_request on public.access_requests;
create trigger push_request after insert or update of status on public.access_requests for each row execute function private.push_on_request();
drop trigger if exists push_profile on public.profiles;
create trigger push_profile after insert or update of doctor_verified, account_type on public.profiles for each row execute function private.push_on_profile();

/* ---------- Her dakika: ilaç / takviye hatırlatma turu ---------- */
create or replace function private.push_cron() returns void language plpgsql security definer set search_path = private, public, extensions, pg_temp as $$
begin
  if not exists (select 1 from public.push_subscriptions where reminders) then return; end if;
  perform net.http_post(
    url := 'https://lwcdtfwtecomsvucmipp.supabase.co/functions/v1/bildirim-gonder',
    body := jsonb_build_object('kind', 'reminders'),
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-hook-secret', (select encode(value, 'hex') from private.app_secrets where key = 'push_hook_secret')),
    timeout_milliseconds := 20000);
  delete from private.push_sent where day < current_date - 2; -- eski kayıtlar birikmez
end $$;
revoke all on function private.push_send(uuid[], text, text, text, text), private.push_cron() from public, anon, authenticated;

select cron.unschedule('vita-push-reminders') where exists (select 1 from cron.job where jobname = 'vita-push-reminders');
select cron.schedule('vita-push-reminders', '* * * * *', $$ select private.push_cron(); $$);

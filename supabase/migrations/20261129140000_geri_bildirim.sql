-- VitaTakip — geri bildirimler e-posta (FormSubmit) yerine veritabanına; Yönetici Paneli > Geri bildirimler'de okunur.
-- - feedback: istemciye KAPALI; yazma yalnız feedback_submit (giriş yapmış kullanıcı, günde 10), okuma / durum / silme
--   yalnız yönetici (private.is_admin). Sağlık verisi istenmez (formda uyarı var); mesaj ≤ 800 karakter.
-- - Gönderen adı profilden alınır (istemci yazamaz). Hesap silinirse geri bildirim ve gönderen adı KALIR (yönetici kimden
--   geldiğini bilsin); ada " (hesap silindi)" eklenir. Kullanıcı isterse yönetici geri bildirimi siler.
-- - Yeni geri bildirim: yöneticilere push (supabase/migrations/20261129120000_bildirim_push.sql, private.push_send).
-- - admin_stats: feedback_new (Özet, sekme ve menü rozeti).

create table if not exists public.feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  sender_label text not null default '' check (length(sender_label) <= 160),
  account_type text check (account_type in ('patient', 'doctor')),
  kind text not null check (length(kind) between 1 and 40),
  area text not null default 'Genel' check (length(area) <= 60),
  rating int check (rating between 1 and 5),
  message text not null check (length(message) between 8 and 800),
  app_version text not null default '' check (length(app_version) <= 20),
  status text not null default 'new' check (status in ('new', 'read', 'done')),
  created_at timestamptz not null default now(),
  handled_at timestamptz
);
create index if not exists feedback_created_idx on public.feedback(created_at desc);
create index if not exists feedback_user_day_idx on public.feedback(user_id, created_at);
alter table public.feedback enable row level security;
revoke all on public.feedback from anon, authenticated;

-- Hesap silinince (user_id → null) ad korunur, " (hesap silindi)" eklenir
create or replace function private.feedback_anonymize() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.user_id is null and old.user_id is not null then new.sender_label := left(old.sender_label, 144) || ' (hesap silindi)'; end if;
  return new;
end $$;
drop trigger if exists feedback_anonymize on public.feedback;
create trigger feedback_anonymize before update of user_id on public.feedback for each row execute function private.feedback_anonymize();

create or replace function public.feedback_submit(p_kind text, p_area text, p_rating int, p_message text, p_app_version text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  prof record;
  msg text := btrim(regexp_replace(coalesce(p_message, ''), E'[\\x01-\\x09\\x0b-\\x1f\\x7f]', '', 'g')); -- satır sonu dışındaki denetim karakterleri
begin
  if me is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  if length(msg) < 8 then return jsonb_build_object('ok', false, 'reason', 'too_short'); end if;
  if (select count(*) from public.feedback f where f.user_id = me and f.created_at > now() - interval '1 day') >= 10 then
    return jsonb_build_object('ok', false, 'reason', 'rate_limit');
  end if;
  select p.full_name, p.username, p.account_type into prof from public.profiles p where p.id = me;
  insert into public.feedback (user_id, sender_label, account_type, kind, area, rating, message, app_version)
  values (me,
    left(coalesce(nullif(btrim(prof.full_name), ''), 'Kullanıcı') || case when prof.username is not null then ' (@' || prof.username || ')' else '' end, 160),
    case when prof.account_type in ('patient', 'doctor') then prof.account_type else null end,
    left(coalesce(nullif(btrim(p_kind), ''), 'Diğer'), 40), left(coalesce(nullif(btrim(p_area), ''), 'Genel'), 60),
    case when p_rating between 1 and 5 then p_rating else null end, left(msg, 800), left(coalesce(p_app_version, ''), 20));
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.feedback_submit(text, text, int, text, text) from public, anon;
grant execute on function public.feedback_submit(text, text, int, text, text) to authenticated;

create or replace function public.admin_feedback_list(p_status text default null, p_limit int default 200)
returns table (id uuid, created_at timestamptz, sender_label text, account_type text, kind text, area text, rating int, message text, app_version text, status text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'Bu işlem yalnız yöneticiler içindir.' using errcode = '42501'; end if;
  return query select f.id, f.created_at, f.sender_label, f.account_type, f.kind, f.area, f.rating, f.message, f.app_version, f.status
    from public.feedback f where p_status is null or f.status = p_status
    order by (f.status = 'new') desc, f.created_at desc limit least(greatest(coalesce(p_limit, 200), 1), 500);
end $$;
create or replace function public.admin_feedback_set_status(p_id uuid, p_status text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'Bu işlem yalnız yöneticiler içindir.' using errcode = '42501'; end if;
  if p_status not in ('new', 'read', 'done') then return false; end if;
  update public.feedback set status = p_status, handled_at = case when p_status = 'new' then null else now() end where id = p_id;
  return found;
end $$;

alter table public.admin_audit drop constraint admin_audit_action_check;
alter table public.admin_audit add constraint admin_audit_action_check
  check (action in ('doctor_verify', 'doctor_unverify', 'user_delete', 'barcode_remove', 'feedback_delete'));
create or replace function public.admin_feedback_delete(p_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare me uuid := (select auth.uid()); me_name text; label text;
begin
  if not private.is_admin() then raise exception 'Bu işlem yalnız yöneticiler içindir.' using errcode = '42501'; end if;
  select f.kind || ' · ' || f.area || ' · ' || f.sender_label into label from public.feedback f where f.id = p_id;
  if label is null then return false; end if;
  delete from public.feedback where id = p_id;
  select p.full_name into me_name from public.profiles p where p.id = me;
  insert into public.admin_audit (admin_id, admin_label, action, target_id, target_label) values (me, coalesce(me_name, ''), 'feedback_delete', null, left(label, 200));
  return true;
end $$;
revoke all on function public.admin_feedback_list(text, int), public.admin_feedback_set_status(uuid, text), public.admin_feedback_delete(uuid) from public, anon;
grant execute on function public.admin_feedback_list(text, int), public.admin_feedback_set_status(uuid, text), public.admin_feedback_delete(uuid) to authenticated;

-- Yöneticilere push (içerik gönderilmez; tür ve bölüm)
create or replace function private.push_on_feedback() returns trigger language plpgsql security definer set search_path = private, public, pg_temp as $$
declare admins uuid[];
begin
  select array_agg(id) into admins from public.profiles where is_admin is true;
  if admins is not null then
    perform private.push_send(admins, 'Yeni geri bildirim', new.kind || ' · ' || new.area || '. Yönetici > Geri bildirimler.', 'vita-admin-feedback', './#view-admin');
  end if;
  return new;
end $$;
drop trigger if exists push_feedback on public.feedback;
create trigger push_feedback after insert on public.feedback for each row execute function private.push_on_feedback();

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
    'feedback_total',   (select count(*) from public.feedback)
  );
end;
$function$;

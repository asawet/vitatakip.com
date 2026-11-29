-- Paylaşımlı takviye barkodları (topluluk + yapay zekâ teyidi)
--
-- Bir kullanıcı takviye barkodunu ürün adıyla öğretince (fotoğrafla tanıma ya da elle) bu bilgi ortak listeye ÖNERİ
-- olarak gider; başkalarına ancak şu durumda gösterilir:
--   * yapay zekâ teyitli: kutu fotoğrafında okunan barkod rakamları okutulan barkodla ve ürün adıyla eşleşti
--     (teyidi YALNIZ "barkod-paylas" Edge Function yapar; istemci "teyitli" diyemez), ya da
--   * en az iki farklı kullanıcı aynı barkodu aynı adla göndermiş;
--   * ve "yanlış" bildirimleri onaylardan fazla değil.
-- Yalnız takviye: ilaçlar TİTCK listesinden gelir, ilaç barkodu sağlık bilgisidir.
-- Gizlilik: kimin gönderdiği saklanmaz; "farklı kişi" sayımı için kullanıcı kimliğinin anahtarlı özeti (HMAC, anahtar
-- yalnız veritabanında: private.app_secrets) tutulur. Tablolar istemciye kapalıdır; erişim yalnız aşağıdaki fonksiyonlarla.

create table if not exists private.app_secrets (
  key   text primary key,
  value bytea not null
);
revoke all on private.app_secrets from public, anon, authenticated;
insert into private.app_secrets (key, value) values ('barcode_pepper', extensions.gen_random_bytes(32)) on conflict (key) do nothing;

create or replace function private.person_hash(p_user uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select encode(extensions.hmac(convert_to(p_user::text, 'UTF8'), (select s.value from private.app_secrets s where s.key = 'barcode_pepper'), 'sha256'), 'hex');
$$;
revoke all on function private.person_hash(uuid) from public, anon, authenticated;

create table public.barcode_submissions (
  id          bigint generated always as identity primary key,
  barcode     text not null check (barcode ~ '^[0-9]{8,14}$'),
  urun_adi    text not null check (char_length(urun_adi) between 2 and 120),
  marka       text not null default '' check (char_length(marka) <= 80),
  etken_madde text not null default '' check (char_length(etken_madde) <= 160),
  name_key    text not null check (char_length(name_key) between 2 and 120),
  submitter   text not null check (submitter ~ '^[0-9a-f]{64}$'),
  ai_verified boolean not null default false,
  created_at  timestamptz not null default now(),
  unique (barcode, submitter)
);
create index barcode_submissions_barcode on public.barcode_submissions (barcode);
create index barcode_submissions_submitter_at on public.barcode_submissions (submitter, created_at desc);
alter table public.barcode_submissions enable row level security;
revoke all on public.barcode_submissions from anon, authenticated;
grant all on public.barcode_submissions to service_role;

create table public.barcode_reports (
  barcode  text not null,
  name_key text not null,
  reporter text not null check (reporter ~ '^[0-9a-f]{64}$'),
  kind     text not null check (kind in ('confirm', 'wrong')),
  at       timestamptz not null default now(),
  primary key (barcode, name_key, reporter)
);
create index barcode_reports_reporter_at on public.barcode_reports (reporter, at desc);
alter table public.barcode_reports enable row level security;
revoke all on public.barcode_reports from anon, authenticated;
grant all on public.barcode_reports to service_role;

-- Gönderim: YALNIZ Edge Function (service_role) çağırır; yapay zekâ teyidini o yapar. Günde en fazla 30 gönderim.
create or replace function public.barcode_submit(p_user uuid, p_barcode text, p_urun text, p_marka text, p_etken text, p_name_key text, p_ai boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  h text := private.person_hash(p_user);
  n integer;
begin
  if p_user is null or h is null then return jsonb_build_object('ok', false, 'reason', 'unauthorized'); end if;
  select count(*) into n from public.barcode_submissions where submitter = h and created_at > now() - interval '1 day';
  if n >= 30 then return jsonb_build_object('ok', false, 'reason', 'rate_limit'); end if;
  insert into public.barcode_submissions (barcode, urun_adi, marka, etken_madde, name_key, submitter, ai_verified)
    values (p_barcode, left(btrim(p_urun), 120), left(btrim(coalesce(p_marka, '')), 80), left(btrim(coalesce(p_etken, '')), 160), left(p_name_key, 120), h, coalesce(p_ai, false))
  on conflict (barcode, submitter) do update
    set urun_adi = excluded.urun_adi, marka = excluded.marka, etken_madde = excluded.etken_madde, name_key = excluded.name_key,
        ai_verified = excluded.ai_verified, created_at = now();
  return jsonb_build_object('ok', true, 'ai_verified', coalesce(p_ai, false));
end;
$$;
revoke all on function public.barcode_submit(uuid, text, text, text, text, text, boolean) from public, anon, authenticated;
grant execute on function public.barcode_submit(uuid, text, text, text, text, text, boolean) to service_role;

-- Arama (oturum açmış kullanıcı): yalnız KABUL edilmiş öneri döner (teyitli ya da 2+ kişi; "yanlış" bildirimi baskın değil)
create or replace function public.barcode_shared_lookup(p_barcode text)
returns table (urun_adi text, marka text, etken_madde text, name_key text, ai_verified boolean, users integer, confirms integer, wrongs integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    raise exception 'Oturum gerekli.' using errcode = '42501';
  end if;
  if p_barcode !~ '^[0-9]{8,14}$' then return; end if;
  return query
    with g as (
      select s.name_key,
             bool_or(s.ai_verified) as av,
             count(distinct s.submitter)::integer as u,
             (array_agg(s.urun_adi order by s.ai_verified desc, s.created_at desc))[1] as ua,
             (array_agg(s.marka order by s.ai_verified desc, s.created_at desc))[1] as mk,
             (array_agg(s.etken_madde order by s.ai_verified desc, s.created_at desc))[1] as em
      from public.barcode_submissions s
      where s.barcode = p_barcode
      group by s.name_key
    ), r as (
      select x.name_key, (count(*) filter (where x.kind = 'confirm'))::integer as c, (count(*) filter (where x.kind = 'wrong'))::integer as w
      from public.barcode_reports x
      where x.barcode = p_barcode
      group by x.name_key
    )
    select g.ua, g.mk, g.em, g.name_key, g.av, g.u, coalesce(r.c, 0), coalesce(r.w, 0)
    from g left join r on r.name_key = g.name_key
    where (g.av or g.u >= 2) and coalesce(r.w, 0) < greatest(2, coalesce(r.c, 0) + g.u)
    order by g.av desc, (g.u + coalesce(r.c, 0) - coalesce(r.w, 0)) desc
    limit 1;
end;
$$;
revoke all on function public.barcode_shared_lookup(text) from public, anon;
grant execute on function public.barcode_shared_lookup(text) to authenticated;

-- Doğru / yanlış bildirimi (oturum açmış kullanıcı). Gönderen kendi önerisini onaylayamaz. Günde en fazla 60 bildirim.
create or replace function public.barcode_shared_report(p_barcode text, p_name_key text, p_kind text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  h text;
  n integer;
begin
  if me is null then
    raise exception 'Oturum gerekli.' using errcode = '42501';
  end if;
  if p_kind not in ('confirm', 'wrong') then return false; end if;
  if not exists (select 1 from public.barcode_submissions s where s.barcode = p_barcode and s.name_key = p_name_key) then return false; end if;
  h := private.person_hash(me);
  if p_kind = 'confirm' and exists (select 1 from public.barcode_submissions s where s.barcode = p_barcode and s.name_key = p_name_key and s.submitter = h) then
    return true; -- kendi önerisi: onay sayılmaz
  end if;
  select count(*) into n from public.barcode_reports where reporter = h and at > now() - interval '1 day';
  if n >= 60 then return false; end if;
  insert into public.barcode_reports (barcode, name_key, reporter, kind) values (p_barcode, p_name_key, h, p_kind)
  on conflict (barcode, name_key, reporter) do update set kind = excluded.kind, at = now();
  return true;
end;
$$;
revoke all on function public.barcode_shared_report(text, text, text) from public, anon;
grant execute on function public.barcode_shared_report(text, text, text) to authenticated;

-- Yönetici: denetim isteyen öneriler (aynı barkoda farklı adlar = çelişki; "yanlış" bildirimi almış olanlar)
create or replace function public.admin_barcode_flags(p_limit integer default 100)
returns table (barcode text, urun_adi text, name_key text, ai_verified boolean, users integer, confirms integer, wrongs integer, variants integer, last_at timestamptz)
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
    with g as (
      select s.barcode, s.name_key, bool_or(s.ai_verified) as av, count(distinct s.submitter)::integer as u,
             (array_agg(s.urun_adi order by s.created_at desc))[1] as ua, max(s.created_at) as la
      from public.barcode_submissions s group by s.barcode, s.name_key
    ), v as (
      select g.barcode, count(*)::integer as n from g group by g.barcode
    ), r as (
      select x.barcode, x.name_key, (count(*) filter (where x.kind = 'confirm'))::integer as c, (count(*) filter (where x.kind = 'wrong'))::integer as w
      from public.barcode_reports x group by x.barcode, x.name_key
    )
    select g.barcode, g.ua, g.name_key, g.av, g.u, coalesce(r.c, 0), coalesce(r.w, 0), v.n, g.la
    from g join v on v.barcode = g.barcode left join r on r.barcode = g.barcode and r.name_key = g.name_key
    where v.n > 1 or coalesce(r.w, 0) > 0
    order by coalesce(r.w, 0) desc, v.n desc, g.la desc
    limit least(greatest(coalesce(p_limit, 100), 1), 300);
end;
$$;
revoke all on function public.admin_barcode_flags(integer) from public, anon;
grant execute on function public.admin_barcode_flags(integer) to authenticated;

alter table public.admin_audit drop constraint admin_audit_action_check;
alter table public.admin_audit add constraint admin_audit_action_check
  check (action in ('doctor_verify', 'doctor_unverify', 'user_delete', 'barcode_remove'));

-- Yönetici: bir öneriyi (barkod + ad) tümüyle siler; denetim kaydına yazılır
create or replace function public.admin_barcode_remove(p_barcode text, p_name_key text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  me_name text;
  label text;
begin
  if not private.is_admin() then
    raise exception 'Bu işlem yalnız yöneticiler içindir.' using errcode = '42501';
  end if;
  select s.urun_adi into label from public.barcode_submissions s where s.barcode = p_barcode and s.name_key = p_name_key order by s.created_at desc limit 1;
  if label is null then return false; end if;
  delete from public.barcode_submissions where barcode = p_barcode and name_key = p_name_key;
  delete from public.barcode_reports where barcode = p_barcode and name_key = p_name_key;
  select p.full_name into me_name from public.profiles p where p.id = me;
  insert into public.admin_audit (admin_id, admin_label, action, target_id, target_label)
    values (me, coalesce(me_name, ''), 'barcode_remove', null, p_barcode || ' · ' || label);
  return true;
end;
$$;
revoke all on function public.admin_barcode_remove(text, text) from public, anon;
grant execute on function public.admin_barcode_remove(text, text) to authenticated;

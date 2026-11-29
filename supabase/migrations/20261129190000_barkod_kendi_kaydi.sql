-- VitaTakip — paylaşımlı takviye barkodu: kişinin KENDİ öğrettiği barkod, onun bütün cihazlarında hemen tanınır.
-- Önceden yalnız "kabul edilmiş" öneri (yapay zekâ teyitli ya da ≥ 2 kişi) dönüyordu; bu, öğreten kişinin kendi tableti
-- için de geçerliydi (telefonda öğretilen barkod tablette bulunamıyordu). Şimdi:
-- - oturumdaki kişinin gönderdiği öneri (private.person_hash eşleşmesi) her zaman döner ve ÖNCE gelir (mine = true),
--   değerler onun yazdığı ad / marka / etken maddedir;
-- - başkalarına gösterme kuralı AYNI (yapay zekâ teyitli ya da ≥ 2 kişi; "yanlış" bildirimleri baskın değilse).
-- Dönüş sütunu eklendiği için işlev yeniden oluşturulur (yetkiler aynı: yalnız authenticated).
drop function if exists public.barcode_shared_lookup(text);
create function public.barcode_shared_lookup(p_barcode text)
returns table (urun_adi text, marka text, etken_madde text, name_key text, ai_verified boolean, users integer, confirms integer, wrongs integer, mine boolean)
language plpgsql stable security definer set search_path = '' as $function$
declare me text;
begin
  if (select auth.uid()) is null then
    raise exception 'Oturum gerekli.' using errcode = '42501';
  end if;
  if p_barcode !~ '^[0-9]{8,14}$' then return; end if;
  me := private.person_hash((select auth.uid()));
  return query
    with g as (
      select s.name_key,
             bool_or(s.ai_verified) as av,
             count(distinct s.submitter)::integer as u,
             bool_or(s.submitter = me) as mn,
             (array_agg(s.urun_adi order by (s.submitter = me) desc, s.ai_verified desc, s.created_at desc))[1] as ua,
             (array_agg(s.marka order by (s.submitter = me) desc, s.ai_verified desc, s.created_at desc))[1] as mk,
             (array_agg(s.etken_madde order by (s.submitter = me) desc, s.ai_verified desc, s.created_at desc))[1] as em
      from public.barcode_submissions s
      where s.barcode = p_barcode
      group by s.name_key
    ), r as (
      select x.name_key, (count(*) filter (where x.kind = 'confirm'))::integer as c, (count(*) filter (where x.kind = 'wrong'))::integer as w
      from public.barcode_reports x
      where x.barcode = p_barcode
      group by x.name_key
    )
    select g.ua, g.mk, g.em, g.name_key, g.av, g.u, coalesce(r.c, 0), coalesce(r.w, 0), g.mn
    from g left join r on r.name_key = g.name_key
    where g.mn or ((g.av or g.u >= 2) and coalesce(r.w, 0) < greatest(2, coalesce(r.c, 0) + g.u))
    order by g.mn desc, g.av desc, (g.u + coalesce(r.c, 0) - coalesce(r.w, 0)) desc
    limit 1;
end;
$function$;
revoke all on function public.barcode_shared_lookup(text) from public, anon;
grant execute on function public.barcode_shared_lookup(text) to authenticated;

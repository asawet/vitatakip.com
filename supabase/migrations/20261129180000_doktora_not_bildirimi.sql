-- VitaTakip — hasta "doktora notlar"ını güncelleyince erişimi olan doktorlara push (uygulama kapalıyken).
-- - Yalnız İÇERİK değişince (eşitleme aynı metni yeniden yazarsa gönderilmez) ve not boş değilse.
-- - Hasta yazarken her kayıtta değil: aynı hasta için en fazla 10 dakikada bir (private.push_sent, push_mark).
-- - Bildirimde not içeriği yok (kilit ekranı); doktor hastayı açınca görür.
-- Uygulama açıkken aynı olayı js/bildirim-merkezi.js (doctorTick) rozet + bildirimle gösterir.
create or replace function private.push_on_patient_notes() returns trigger
language plpgsql security definer set search_path = private, public, pg_temp as $$
declare doctors uuid[]; txt text;
begin
  if new.store <> 'notes' then return new; end if;
  if tg_op = 'UPDATE' and new.data is not distinct from old.data then return new; end if;
  txt := btrim(coalesce(new.data->>'t', new.data->>'v', ''));
  if txt = '' then return new; end if;
  select array_agg(l.doctor_id) into doctors from public.patient_doctor_links l where l.patient_id = new.user_id and l.status = 'active';
  if doctors is null then return new; end if;
  if public.push_mark(new.user_id, 'notepush|' || to_char(date_trunc('minute', now()) - make_interval(mins => extract(minute from now())::int % 10), 'YYYYMMDDHH24MI')) then
    perform private.push_send(doctors, 'Hastanızdan yeni not', 'Bir hastanız doktora notlarını güncelledi. Görmek için dokunun.', 'vita-doctor-notes', './#view-doctor');
  end if;
  return new;
exception when others then
  raise warning 'push_on_patient_notes: %', sqlerrm; -- bildirim gönderilemese de eşitleme etkilenmez
  return new;
end $$;
revoke all on function private.push_on_patient_notes() from public, anon, authenticated;

drop trigger if exists push_patient_notes on public.user_stores;
create trigger push_patient_notes after insert or update of data on public.user_stores
  for each row when (new.store = 'notes') execute function private.push_on_patient_notes();

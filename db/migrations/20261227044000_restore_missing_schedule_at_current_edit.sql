-- A current count can be confirmed with an unchanged regimen, even when a
-- legacy record has no matching snapshot. Capture it at the edit time.
create or replace function private.record_medication_schedule()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.kind = 'medicamento' then
      insert into public.medication_schedule_history(item_id, medication, unit)
      values (new.id, new.medication, new.unit);
    end if;
  elsif (old.kind = 'medicamento' or new.kind = 'medicamento')
    and (
      old.medication is distinct from new.medication or old.unit is distinct from new.unit or old.kind is distinct from new.kind
      or (new.kind = 'medicamento' and not coalesce((
        select h.medication is not distinct from new.medication and h.unit = new.unit
        from public.medication_schedule_history h
        where h.item_id = new.id and h.effective_at <= clock_timestamp()
        order by h.effective_at desc, h.id desc
        limit 1
      ), false))
    ) then
    insert into public.medication_schedule_history(item_id, medication, unit)
    values (new.id, case when new.kind = 'medicamento' then new.medication else null end, new.unit);
  end if;
  return new;
end;
$$;

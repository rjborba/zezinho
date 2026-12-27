-- Run with psql -X -v ON_ERROR_STOP=1 in a disposable database with all
-- migrations through 20261226160000 applied and no inventory data.
create temp table cleanup_cases (name text, archived_at timestamptz, clean jsonb, legacy jsonb);
insert into cleanup_cases
select name, archived_at, regimen || clean, regimen || legacy
from (values
  ('Fixture ativo', null::timestamptz,
    '{"intake":{"amount":0.5,"unit":"comprimido","extra":true}}'::jsonb,
    '{"intake":{"amount":0.5,"unit":"comprimido","extra":true,"stockMode":"manual"},"stockPerDose":9,"stockReviewRequired":true}'::jsonb),
  ('Fixture arquivado', '2030-01-02 00:00Z',
    '{"intake":{}}', '{"intake":{"stockMode":null},"stockPerDose":null,"stockReviewRequired":false}'),
  ('Fixture array', null,
    '{"intake":["stockMode",{"stockMode":null}]}', '{"intake":["stockMode",{"stockMode":null}],"stockPerDose":1}'),
  ('Fixture escalar', null,
    '{"intake":"stockMode"}', '{"intake":"stockMode","stockReviewRequired":null}'),
  ('Fixture null JSON', null,
    '{"intake":null}', '{"intake":null,"stockReviewRequired":null}'),
  ('Fixture sem tomada', null,
    '{}', '{"stockPerDose":1}'),
  ('Fixture sem legado', null,
    '{}', '{}')
) as cases(name, archived_at, clean, legacy)
cross join (values ('{
  "dosage":{"amount":400,"unit":"mg"},
  "administrationRoute":"oral","customRoute":"",
  "posology":{"type":"daily","timesPerDay":1,"times":["10:00"],"notes":""},
  "period":{"type":"indefinite"},
  "otherData":{"stockPerDose":42,"stockReviewRequired":true,"intake":{"stockMode":"keep"}}
}'::jsonb)) as baseline(regimen);

insert into public.items(name, unit, kind, medication, archived_at)
select name, 'unidade', 'medicamento', legacy, archived_at from cleanup_cases;
insert into public.items(name, unit) values ('Fixture item comum', 'unidade');

-- Include an earlier archived snapshot with different bytes and a SQL-null snapshot.
insert into public.medication_schedule_history(item_id, effective_at, medication, unit)
select id, '2029-12-31 00:00Z', '{"stockPerDose":null,"intake":{"stockMode":null,"amount":3}}', unit
from public.items where name = 'Fixture arquivado';
insert into public.medication_schedule_history(item_id, effective_at, medication, unit)
select id, '2030-01-02 00:00Z', null, unit
from public.items where name = 'Fixture arquivado';
update public.medication_schedule_history set effective_at = '2030-01-01 00:00Z'
where item_id = (select id from public.items where name = 'Fixture ativo');

insert into public.stock_entries(item_id, quantity, remaining_quantity, entry_type, created_at)
select i.id, s.quantity, s.remaining, s.entry_type, s.created_at
from public.items i
cross join (values
  (0, 12, 'adjustment', '2030-01-01 08:00Z'::timestamptz),
  (5, 8, 'purchase', '2030-01-02 08:00Z'::timestamptz)
) as s(quantity, remaining, entry_type, created_at)
where i.name in ('Fixture ativo', 'Fixture arquivado');

create temp table expected_items as
select i.* from public.items i;
update expected_items i set medication = c.clean from cleanup_cases c where i.name = c.name;

create temp table expected_history as
select h.* from public.medication_schedule_history h;
update expected_history h set medication = c.clean
from public.items i join cleanup_cases c on c.name = i.name
where h.item_id = i.id and h.medication = c.legacy;
update expected_history set medication = '{"intake":{"amount":3}}' where effective_at = '2029-12-31 00:00Z';

create temp table expected_entries as table public.stock_entries;
create temp table expected_forecast as
select * from public.get_medication_stock_forecast('2030-01-03 14:00Z');

\ir ../../db/migrations/20261227000000_remove_legacy_medication_stock_fields.sql

do $$
declare
  item_id_to_edit uuid;
  changed_medication jsonb;
  rejected_medication jsonb;
  violated_constraint text;
begin
  if exists (
    select from (
      select medication from public.items
      union all
      select medication from public.medication_schedule_history
    ) as stored
    where medication->'stockPerDose' is not null
      or medication->'stockReviewRequired' is not null
      or medication #> '{intake,stockMode}' is not null
  ) then
    raise exception 'Obsolete medication fields remain after cleanup';
  end if;

  if (select jsonb_agg(to_jsonb(i) order by i.id) from public.items i)
    is distinct from (select jsonb_agg(to_jsonb(i) order by i.id) from expected_items i) then
    raise exception 'Unexpected item change';
  end if;
  if (select jsonb_agg(to_jsonb(h) order by h.id) from public.medication_schedule_history h)
    is distinct from (select jsonb_agg(to_jsonb(h) order by h.id) from expected_history h) then
    raise exception 'Snapshot data, count, IDs or timestamps changed';
  end if;
  if (select jsonb_agg(to_jsonb(s) order by s.id) from public.stock_entries s)
    is distinct from (select jsonb_agg(to_jsonb(s) order by s.id) from expected_entries s) then
    raise exception 'Stock entries or recorded balances changed';
  end if;
  if (select jsonb_agg(to_jsonb(f) order by f.item_id) from public.get_medication_stock_forecast('2030-01-03 14:00Z') f)
    is distinct from (select jsonb_agg(to_jsonb(f) order by f.item_id) from expected_forecast f) then
    raise exception 'Stock forecast changed';
  end if;

  select id, jsonb_set(medication, '{intake,amount}', '1') into strict item_id_to_edit, changed_medication
  from public.items where name = 'Fixture ativo';
  update public.items set medication = changed_medication where id = item_id_to_edit;
  if (select count(*) from public.medication_schedule_history where item_id = item_id_to_edit) <> 2
    or not exists (select from public.medication_schedule_history
      where item_id = item_id_to_edit and medication = changed_medication) then
    raise exception 'A real edit did not create a snapshot after cleanup';
  end if;

  foreach rejected_medication in array array[
    changed_medication || '{"stockPerDose":null}'::jsonb,
    changed_medication || '{"stockReviewRequired":false}'::jsonb,
    jsonb_set(changed_medication, '{intake,stockMode}', 'null')
  ] loop
    begin
      update public.items set medication = rejected_medication where id = item_id_to_edit;
      raise exception 'Items accepted retired metadata: %', rejected_medication;
    exception when check_violation then
      get stacked diagnostics violated_constraint = constraint_name;
      if violated_constraint <> 'items_medication_without_legacy_stock_check' then raise; end if;
    end;
    begin
      insert into public.medication_schedule_history(item_id, medication, unit)
      values (item_id_to_edit, rejected_medication, 'unidade');
      raise exception 'History accepted retired metadata: %', rejected_medication;
    exception when check_violation then
      get stacked diagnostics violated_constraint = constraint_name;
      if violated_constraint <> 'medication_history_without_legacy_stock_check' then raise; end if;
    end;
  end loop;
end;
$$;

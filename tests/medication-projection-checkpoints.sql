-- Each UPDATE is a separate command, as in the application.
begin;
create temp table projection_fixture (id uuid, regimen jsonb);
with fixture as (
  insert into public.items(name,unit,kind,medication)
  values ('Projection checkpoint SQL fixture','unidade','medicamento',
    '{"productForm":"Comprimido","intake":{"unit":"comprimido","amount":0.5},"posology":{"type":"daily","timesPerDay":1,"times":["00:00"],"notes":""},"period":{"type":"indefinite"},"administrationRoute":"oral","customRoute":""}')
  returning id,medication
)
insert into projection_fixture select * from fixture;
insert into public.stock_entries(item_id, entry_type, quantity, remaining_quantity, created_at)
select id,'adjustment',0,2.125,
  ((statement_timestamp() at time zone 'America/Recife')::date - 1)::timestamp at time zone 'America/Recife'
from projection_fixture;
delete from public.medication_schedule_history where item_id = (select id from projection_fixture);
grant select on projection_fixture to anon;

set local role anon;
update public.items set medication = jsonb_set(medication,'{intake,amount}','0.75')
where id = (select id from projection_fixture);
reset role;

do $$
declare
  item uuid := (select id from projection_fixture);
  checkpoint record;
  forecast record;
begin
  select * into strict checkpoint from public.medication_projection_checkpoints where item_id=item;
  if checkpoint.quantity is distinct from 1.625 or checkpoint.stock_reference_quantity is distinct from 2.125 then
    raise exception 'First edit failed to use the previous regimen: %', row_to_json(checkpoint);
  end if;
  if not exists (select 1 from public.medication_schedule_history
    where item_id=item and effective_at=checkpoint.effective_at) then
    raise exception 'Regimen and checkpoint did not share the effective timestamp';
  end if;
  select * into strict forecast from public.get_medication_stock_forecast(checkpoint.effective_at) where item_id=item;
  if forecast.estimated_remaining is distinct from 1.625 or forecast.stock_reference_at is distinct from checkpoint.effective_at then
    raise exception 'Checkpoint inactive at its exact timestamp: %', row_to_json(forecast);
  end if;
  if has_table_privilege('anon','public.medication_projection_checkpoints','insert,update,delete') then
    raise exception 'Application role can directly write projection checkpoints';
  end if;
  if (select count(*) from public.stock_entries where item_id=item) <> 1 then
    raise exception 'Projected balance leaked into the physical movement ledger';
  end if;
end;
$$;

set local role anon;
update public.items set medication = jsonb_set(medication,'{intake,amount}','1')
where id = (select id from projection_fixture);
reset role;

do $$
declare
  item uuid := (select id from projection_fixture);
  quantities numeric[];
begin
  select array_agg(quantity order by effective_at) into quantities
  from public.medication_projection_checkpoints where item_id=item;
  if quantities is distinct from array[1.625,1.625] then
    raise exception 'Second edit did not continue from the first checkpoint: %', quantities;
  end if;
end;
$$;

set local role anon;
update public.items set medication = jsonb_set(medication,'{posology}','{"type":"free","instructions":"Se necessário"}')
where id = (select id from projection_fixture);
reset role;

do $$
begin
  if not exists (select 1 from public.get_medication_stock_forecast(statement_timestamp())
    where item_id=(select id from projection_fixture) and status='unavailable' and note like 'Uso conforme necessidade%') then
    raise exception 'Free regimen should have no automatic forecast';
  end if;
end;
$$;

set local role anon;
update public.items set medication = (select regimen from projection_fixture)
where id = (select id from projection_fixture);
reset role;

do $$
declare
  item uuid := (select id from projection_fixture);
  boundary timestamptz;
begin
  select effective_at into strict boundary from public.medication_projection_checkpoints
    where item_id=item and quantity is null;
  if not exists (select 1 from public.get_medication_stock_forecast(boundary) where item_id=item
    and status='unavailable' and note like '%última mudança de posologia%') then
    raise exception 'Unknown consumption during free use should require a physical count';
  end if;
  insert into public.stock_entries(item_id,entry_type,quantity,remaining_quantity,created_at)
  values (item,'adjustment',0,0,boundary);
  if not exists (select 1 from public.get_medication_stock_forecast(boundary) where item_id=item
    and status='estimated' and estimated_remaining=0 and exhausted) then
    raise exception 'Physical zero must override a checkpoint at the same instant';
  end if;
  boundary := boundary + interval '1 second';
  insert into public.stock_entries(item_id,entry_type,quantity,remaining_quantity,created_at)
  values (item,'adjustment',0,0.375,boundary);
  if not exists (select 1 from public.get_medication_stock_forecast(boundary) where item_id=item
    and status='estimated' and estimated_remaining=0.375 and stock_reference_at=boundary) then
    raise exception 'Later physical count must become the reference';
  end if;
end;
$$;
rollback;

-- Run after the forecast migrations. All synthetic data is rolled back.
begin;
do $$
declare
  manual_id uuid;
  urgent_id uuid;
  later_id uuid;
  future_id uuid;
  archived_id uuid;
  legacy_id uuid;
  ordered_ids uuid[];
  forecast record;
  anchor timestamptz := '2030-01-01T08:00:00-03:00';
  prefix text := 'Forecast QA ' || gen_random_uuid() || ' ';
  medication jsonb := '{"dosage":{"amount":400,"unit":"mg"},"stockPerDose":1,"administrationRoute":"oral","customRoute":"","posology":{"type":"daily","timesPerDay":1,"times":["10:00"],"notes":""},"period":{"type":"indefinite"}}';
begin
  if inventory_internal.medication_schedule(medication, 'unidade')->>'quantity' is not null then
    raise exception 'Stock mapping without tablet intake must stay manual';
  end if;
  medication := medication || '{"productForm":"Comprimido","intake":{"amount":1,"unit":"comprimido","stockMode":"same"}}';
  if inventory_internal.medication_schedule(medication - 'stockPerDose', 'mg')->>'quantity' is not null then
    raise exception 'Strength must not become consumption';
  end if;
  if (inventory_internal.medication_schedule(
    medication || '{"stockPerDose":2,"stockReviewRequired":true,"intake":{"amount":1,"unit":"comprimido","stockMode":"manual"}}',
    'unidade')->>'quantity')::numeric is distinct from 1 then
    raise exception 'Obsolete stock metadata must not override or block the intake';
  end if;
  if (inventory_internal.medication_schedule(
    medication || '{"stockPerDose":"invalid","intake":{"amount":0.125,"unit":"comprimido","stockMode":{}}}',
    'unidade')->>'quantity')::numeric is distinct from 0.125 then
    raise exception 'Fractional intake must work despite malformed legacy metadata';
  end if;
  if inventory_internal.medication_schedule(
    medication || '{"intake":{"amount":0.5,"unit":"comprimido","stockMode":"manual"}}',
    'ml')->>'quantity' is not null then
    raise exception 'Tablet intake must not convert stock in mL';
  end if;
  if has_function_privilege('anon','public.get_medication_stock_forecast(timestamptz)','execute')
    or has_function_privilege('authenticated','public.get_medication_stock_forecast(timestamptz)','execute')
    or has_schema_privilege('anon','inventory_internal','usage')
    or has_schema_privilege('authenticated','inventory_internal','usage') then
    raise exception 'Forecast must not grant access to application roles';
  end if;
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where (n.nspname='inventory_internal' or n.nspname='public' and p.proname='get_medication_stock_forecast') and p.prosecdef) then
    raise exception 'Forecast functions must not elevate caller privileges';
  end if;

  -- Direct formula checks above cover legacy inputs. Persist only the current shape.
  medication := (medication - 'stockPerDose') #- '{intake,stockMode}';
  insert into public.items(name,unit,kind,medication) values (prefix||'urgent','unidade','medicamento',medication) returning id into urgent_id;
  insert into public.items(name,unit,kind,medication) values (prefix||'later','unidade','medicamento',medication) returning id into later_id;
  insert into public.items(name,unit,kind,medication) values (prefix||'future','unidade','medicamento',medication) returning id into future_id;
  insert into public.items(name,unit,kind,medication,archived_at) values (prefix||'archived','unidade','medicamento',medication,now()) returning id into archived_id;
  insert into public.items(name,unit,kind,medication) values (prefix||'legacy','unidade','medicamento',medication) returning id into legacy_id;
  update public.medication_schedule_history set effective_at=anchor-interval '1 day'
    where item_id=any(array[urgent_id,later_id,future_id,archived_id,legacy_id]);
  insert into public.stock_entries(item_id,quantity,remaining_quantity,entry_type,created_at) values
    (urgent_id,0,2,'adjustment',anchor),
    (later_id,10,5,'purchase',anchor),
    (later_id,100,0,'purchase',anchor+interval '1 day'),
    (future_id,100,0,'purchase',anchor+interval '1 day'),
    (archived_id,0,0,'adjustment',anchor),
    (legacy_id,3,null,'purchase',anchor-interval '2 hours'),
    (legacy_id,0,4,'adjustment',anchor-interval '1 hour'),
    (legacy_id,2,null,'purchase',anchor),
    (legacy_id,3,null,'purchase',anchor+interval '1 hour');

  insert into public.items(name,unit,kind,medication)
    values (prefix||'manual','ml','medicamento', (medication - 'dosage') || '{"productForm":"Solução"}')
    returning id into manual_id;
  insert into public.stock_entries(item_id,quantity,remaining_quantity,entry_type,created_at)
    values (manual_id,0,12.5,'adjustment',anchor);
  update public.items i set medication=i.medication || '{"productForm":"Creme"}' where id=manual_id;
  if (select count(*) from public.medication_schedule_history h where h.item_id=manual_id) <> 2
    or (select remaining_quantity from public.stock_entries s where s.item_id=manual_id) is distinct from 12.5 then
    raise exception 'Form change lost the history or converted a manual entry';
  end if;

  -- The existing administrative integration can call it; application roles cannot.
  set local role service_role;
  select * into strict forecast from public.get_medication_stock_forecast(anchor+interval '3 hours') where item_id=manual_id;
  if forecast.status is distinct from 'unavailable' or forecast.estimated_remaining is not null
    or forecast.days_left is not null or forecast.first_uncovered_at is not null or forecast.quantity_per_dose is not null
    or coalesce(forecast.note,'') not like 'Estoque manual%' then
    raise exception 'Manual medication received a forecast or confirmation prompt: %',forecast;
  end if;
  select * into strict forecast from public.get_medication_stock_forecast(anchor+interval '3 hours') where item_id=urgent_id;
  if forecast.estimated_remaining<>1 or forecast.first_uncovered_at<>'2030-01-03T10:00:00-03:00'::timestamptz then
    raise exception 'Stock balance or first uncovered dose is incorrect: %',forecast;
  end if;
  select * into forecast from public.get_medication_stock_forecast(anchor+interval '3 hours') where item_id=later_id;
  if forecast.estimated_remaining<>14 then raise exception 'Future purchase counted before its time'; end if;
  select * into forecast from public.get_medication_stock_forecast(anchor+interval '3 hours') where item_id=future_id;
  if forecast.status<>'unavailable' or forecast.estimated_remaining is not null then
    raise exception 'A future purchase must not be presented as current stock';
  end if;
  if exists (select 1 from public.get_medication_stock_forecast(anchor+interval '3 hours') where item_id=archived_id) then
    raise exception 'Archived medications must be excluded';
  end if;
  select * into forecast from public.get_medication_stock_forecast(anchor+interval '3 hours') where item_id=legacy_id;
  if forecast.estimated_remaining<>8 then raise exception 'Legacy balances must reset at the last adjustment'; end if;
  select array_agg(f.item_id order by f.ordinality) into ordered_ids
    from public.get_medication_stock_forecast(anchor+interval '3 hours') with ordinality f
    where f.item_id=any(array[urgent_id,later_id,future_id,archived_id,legacy_id]);
  if ordered_ids is distinct from array[urgent_id,legacy_id,later_id,future_id] then
    raise exception 'Forecast order is incorrect: %',ordered_ids;
  end if;
  reset role;
end;
$$;
rollback;

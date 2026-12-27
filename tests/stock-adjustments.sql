-- Exercise the real public API role; no test rows survive this transaction.
begin;
set local role anon;
do $$
declare
  test_item uuid;
  movement uuid;
begin
  insert into public.items(name, unit, kind)
  values ('Stock adjustment QA ' || gen_random_uuid(), 'unidade', 'item')
  returning id into test_item;
  insert into public.stock_entries(item_id, quantity, remaining_quantity)
  values (test_item, 10, 2);
  if not exists (select 1 from public.stock_entries where item_id = test_item and entry_type = 'purchase') then
    raise exception 'Old purchases must default to purchase';
  end if;
  insert into public.stock_entries(item_id, entry_type, quantity, remaining_quantity, created_at)
  values (test_item, 'adjustment', 0, 0, '2030-01-01T02:59:00Z')
  returning id into movement;
  update public.stock_entries set remaining_quantity = 7 where id = movement;
  if not exists (select 1 from public.stock_entries where id = movement and remaining_quantity = 7 and quantity = 0) then
    raise exception 'Adjustment editing failed';
  end if;
  begin
    insert into public.stock_entries(item_id, entry_type, quantity, remaining_quantity) values (test_item, 'purchase', 0, 2);
    raise exception 'Zero purchases must fail';
  exception when check_violation then null;
  end;
  begin
    insert into public.stock_entries(item_id, entry_type, quantity, remaining_quantity) values (test_item, 'adjustment', 1, 2);
    raise exception 'Adjustments cannot contain purchased quantity';
  exception when check_violation then null;
  end;
  begin
    insert into public.stock_entries(item_id, entry_type, quantity, remaining_quantity) values (test_item, 'adjustment', 0, -1);
    raise exception 'Negative balance must fail';
  exception when check_violation then null;
  end;
  begin
    insert into public.stock_entries(item_id, entry_type, quantity, remaining_quantity) values (test_item, 'invalid', 1, 2);
    raise exception 'Unknown types must fail';
  exception when check_violation then null;
  end;
  begin
    update public.stock_entries set entry_type = 'purchase' where id = movement;
    raise exception 'Public callers must not convert movement types';
  exception when insufficient_privilege then null;
  end;
  delete from public.stock_entries where id = movement;
  if exists (select 1 from public.stock_entries where id = movement) then
    raise exception 'Adjustment deletion failed';
  end if;
end;
$$;
rollback;

-- Exercise the tablet exception through the same stock table and trigger.
begin;
set local role anon;
do $$
declare
  regimen jsonb := '{"productForm":"Comprimido","posology":{"type":"daily","timesPerDay":1,"times":["00:00"],"notes":""},"administrationRoute":"oral","customRoute":"","period":{"type":"indefinite"},"intake":{"amount":0.5,"unit":"comprimido"}}';
  tablet uuid;
  legacy_tablet uuid;
  manual uuid;
  drops uuid;
  movement uuid;
  rejected record;
begin
  insert into public.items(name, unit, kind, medication)
    values ('Tablet balance QA ' || gen_random_uuid(), 'unidade', 'medicamento', regimen) returning id into tablet;
  insert into public.items(name, unit, kind, medication)
    values ('Legacy tablet balance QA ' || gen_random_uuid(), 'unidade', 'medicamento', regimen - 'productForm')
    returning id into legacy_tablet;
  insert into public.items(name, unit, kind, medication)
    values ('Manual balance QA ' || gen_random_uuid(), 'unidade', 'medicamento', regimen || '{"productForm":"Cápsula"}')
    returning id into manual;
  insert into public.items(name, unit, kind, medication)
    values ('Drop balance QA ' || gen_random_uuid(), 'gotas', 'medicamento', regimen) returning id into drops;

  insert into public.stock_entries(item_id, entry_type, quantity, remaining_quantity)
    values (tablet, 'adjustment', 0, 12.375) returning id into movement;
  insert into public.stock_entries(item_id, entry_type, quantity, remaining_quantity)
    values (legacy_tablet, 'adjustment', 0, 0.125);
  update public.stock_entries set remaining_quantity = 12.625 where id = movement;
  if not exists (select 1 from public.stock_entries where id = movement and remaining_quantity = 12.625) then
    raise exception 'Fractional tablet adjustment failed';
  end if;

  for rejected in select * from (values
    (tablet, 'purchase', 1.5, 0),
    (tablet, 'purchase', 1, 0.5),
    (manual, 'adjustment', 0, 0.5),
    (drops, 'adjustment', 0, 0.5)
  ) v(item_id, entry_type, quantity, balance) loop
    begin
      insert into public.stock_entries(item_id, entry_type, quantity, remaining_quantity)
        values (rejected.item_id, rejected.entry_type, rejected.quantity, rejected.balance);
      raise exception 'Fractional balance was accepted outside the tablet exception';
    exception when raise_exception then
      if sqlerrm <> 'Unit and drop quantities must be whole numbers' then raise; end if;
    end;
  end loop;

  if has_function_privilege('anon', 'public.validate_stock_entry_quantity()', 'execute')
    or has_function_privilege('authenticated', 'public.validate_stock_entry_quantity()', 'execute') then
    raise exception 'The trigger function must remain unavailable for direct calls';
  end if;
end;
$$;
rollback;

-- Existing rows with old gaps still estimate from the current regimen.
begin;
do $$
declare
  current_regimen jsonb := '{"productForm":"Comprimido","posology":{"type":"daily","timesPerDay":1,"times":["10:00"],"notes":""},"administrationRoute":"oral","customRoute":"","period":{"type":"indefinite"},"intake":{"amount":0.5,"unit":"comprimido"}}';
  tablet uuid;
  missing_history uuid;
  result record;
  counted_at timestamptz;
begin
  insert into public.items(name, unit, kind, medication)
    values ('Historical gap fixture', 'unidade', 'medicamento', current_regimen - 'intake') returning id into tablet;
  update public.medication_schedule_history set effective_at = '2026-10-26 00:00-03' where item_id = tablet;
  insert into public.stock_entries(item_id, entry_type, quantity, remaining_quantity, created_at)
    values (tablet, 'adjustment', 0, 23, '2026-10-26 23:59-03');
  update public.items set medication = current_regimen where id = tablet;
  update public.medication_schedule_history set effective_at = '2026-10-27 15:00-03'
    where item_id = tablet and medication = current_regimen;
  -- Simulate data already present when the checkpoint table is installed.
  delete from public.medication_projection_checkpoints where item_id = tablet;
  select * into strict result from public.get_medication_stock_forecast('2026-10-28 10:00-03') where item_id = tablet;
  if result.status is distinct from 'estimated' or result.estimated_remaining is distinct from 22
    or result.note not like '%posologia atual%' then
    raise exception 'Legacy gap should use the current schedule as an estimate: %', row_to_json(result);
  end if;

  set local role anon;
  update public.items set medication = current_regimen where id = tablet;
  insert into public.stock_entries(item_id, entry_type, quantity, remaining_quantity, created_at)
    values (tablet, 'adjustment', 0, 1.625, clock_timestamp()) returning created_at into counted_at;
  reset role;
  select * into strict result from public.get_medication_stock_forecast(counted_at) where item_id = tablet;
  if result.status <> 'estimated' or result.estimated_remaining <> 1.625 or result.stock_reference_at <> counted_at
      or result.first_uncovered_at is null
      or (select count(*) from public.medication_schedule_history where item_id = tablet) <> 2 then
    raise exception 'Physical count did not reset the baseline: %', row_to_json(result);
  end if;

  insert into public.items(name, unit, kind, medication)
    values ('Missing snapshot fixture', 'unidade', 'medicamento', current_regimen) returning id into missing_history;
  delete from public.medication_schedule_history where item_id = missing_history;
  set local role anon;
  update public.items set medication = current_regimen where id = missing_history;
  insert into public.stock_entries(item_id, entry_type, quantity, remaining_quantity, created_at)
    values (missing_history, 'adjustment', 0, 0, clock_timestamp()) returning created_at into counted_at;
  reset role;
  select * into strict result from public.get_medication_stock_forecast(counted_at) where item_id = missing_history;
  if result.status <> 'estimated' or result.estimated_remaining <> 0 or result.stock_reference_at <> counted_at then
    raise exception 'Zero balance did not acquire a current snapshot: %', row_to_json(result);
  end if;
end;
$$;
rollback;

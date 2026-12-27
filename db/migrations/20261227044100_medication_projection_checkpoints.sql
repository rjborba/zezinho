begin;

create table public.medication_projection_checkpoints (
  item_id uuid not null references public.items(id) on delete cascade,
  effective_at timestamptz not null,
  quantity numeric check (quantity >= 0),
  unit text not null,
  stock_reference_at timestamptz,
  stock_reference_quantity numeric,
  primary key (item_id, effective_at)
);
alter table public.medication_projection_checkpoints enable row level security;
revoke all on table public.medication_projection_checkpoints from public, anon, authenticated;
grant select on table public.medication_projection_checkpoints to anon, service_role;
create policy "Shared medication projections can be read"
  on public.medication_projection_checkpoints for select to anon, service_role using (true);
comment on table public.medication_projection_checkpoints is
'Estimated balances carried through a regimen change. A null quantity records a change across which a physical count is required.';

-- The administrative forecast and the edit trigger share the same physical
-- balance selection. Forecast checkpoints do not enter the movement ledger.
create function inventory_internal.medication_stock_input(p_item uuid, p_at timestamptz)
returns jsonb language sql stable security invoker set search_path = ''
as $$
  select jsonb_build_object(
    'hasEntries', latest.id is not null,
    'total', case when latest.remaining_quantity is not null then latest.quantity + latest.remaining_quantity
      else coalesce((select sum(s.quantity) from public.stock_entries s
        where s.item_id=p_item and (s.created_at,s.id)<=(latest.created_at,latest.id)
          and (adjustment.id is null or (s.created_at,s.id)>(adjustment.created_at,adjustment.id))),0)
        + coalesce(adjustment.remaining_quantity,0) end,
    'stockReferenceAt', latest.created_at,
    'scheduledStockAdjustment', case when latest.id is null and upcoming.entry_type='adjustment'
      then jsonb_build_object('quantity',upcoming.remaining_quantity,'effectiveAt',upcoming.created_at) end,
    'projectionCheckpoints', case when checkpoint.effective_at is not null then jsonb_build_array(jsonb_build_object(
      'effectiveAt',checkpoint.effective_at,'quantity',checkpoint.quantity,'unit',checkpoint.unit,
      'stockReferenceAt',checkpoint.stock_reference_at,'stockReferenceQuantity',checkpoint.stock_reference_quantity)) end
  )
  from (select 1) anchor
  left join lateral (select s.* from public.stock_entries s where s.item_id=p_item and s.created_at<=p_at
    order by s.created_at desc,s.id desc limit 1) latest on true
  left join lateral (select s.* from public.stock_entries s where s.item_id=p_item and s.created_at>p_at
    order by s.created_at,s.id limit 1) upcoming on latest.id is null
  left join lateral (select s.* from public.stock_entries s where s.item_id=p_item and s.created_at<=p_at and s.entry_type='adjustment'
    order by s.created_at desc,s.id desc limit 1) adjustment on latest.remaining_quantity is null
  left join lateral (select c.* from public.medication_projection_checkpoints c
    where c.item_id=p_item and c.effective_at>latest.created_at and c.effective_at<=p_at
    order by c.effective_at desc limit 1) checkpoint on true;
$$;
revoke all on function inventory_internal.medication_stock_input(uuid,timestamptz) from public, anon, authenticated;
grant execute on function inventory_internal.medication_stock_input(uuid,timestamptz) to service_role;

create or replace function inventory_internal.medication_stock_forecast(p_item jsonb, p_at timestamptz)
returns jsonb language plpgsql immutable security invoker set search_path = ''
as $$
declare
  reference_at timestamptz := (p_item->>'stockReferenceAt')::timestamptz;
  reference_quantity numeric := (p_item->>'total')::numeric;
  project_back boolean := false;
  current_schedule jsonb;
  checkpoint jsonb;
  projected_reference boolean := false;
  total_doses bigint := 0;
  consumed numeric := 0;
  remaining numeric;
  result jsonb;
  today date := (p_at at time zone 'America/Recife')::date;
  local_at timestamp := p_at at time zone 'America/Recife';
  buy_day date;
  buy_seconds integer;
  weekdays integer[];
  slots integer[];
  first_slots integer[];
  dose_index bigint;
  week_doses integer;
  end_day date;
  first_uncovered timestamptz;
  message text;
begin
  if not coalesce((p_item->>'hasEntries')::boolean, false) then
    reference_at := (p_item #>> '{scheduledStockAdjustment,effectiveAt}')::timestamptz;
    reference_quantity := (p_item #>> '{scheduledStockAdjustment,quantity}')::numeric;
    project_back := reference_at > p_at;
  end if;
  if reference_at is null then
    message := 'Registre uma entrada ou ajuste para calcular o estoque estimado.';
  elsif not isfinite(reference_at) or not isfinite(p_at) or reference_quantity is null or reference_quantity < 0
    or reference_at > p_at and not project_back
    or project_back and (reference_at at time zone 'America/Recife')::date <> today then
    message := 'O saldo de referência ainda não está em vigor ou precisa de revisão.';
  end if;
  if message is null then
    current_schedule := inventory_internal.medication_schedule(p_item->'medication', p_item->>'unit');
    message := current_schedule->>'error';
    if message is null and (current_schedule->>'quantity') is null then
      message := 'Confirme a quantidade de estoque por tomada no cadastro para calcular a estimativa.';
    end if;
  end if;
  if message is not null then return jsonb_build_object('status','unavailable','message',message); end if;

  if coalesce((p_item->>'hasEntries')::boolean, false) then
    select c into checkpoint
    from jsonb_array_elements(nullif(p_item->'projectionCheckpoints','null'::jsonb)) c
    where (c->>'effectiveAt')::timestamptz > reference_at and (c->>'effectiveAt')::timestamptz <= p_at
    order by (c->>'effectiveAt')::timestamptz desc limit 1;
    if checkpoint is not null then
      if checkpoint->>'quantity' is null or checkpoint->>'unit' is distinct from p_item->>'unit' then
        return jsonb_build_object('status','unavailable','message',
          'Não há saldo estimável na última mudança de posologia. Confirme o saldo físico.');
      end if;
      if (checkpoint->>'quantity')::numeric >= 0
        and (checkpoint->>'stockReferenceAt')::timestamptz = reference_at
        and (checkpoint->>'stockReferenceQuantity')::numeric = reference_quantity then
        reference_at := (checkpoint->>'effectiveAt')::timestamptz;
        reference_quantity := (checkpoint->>'quantity')::numeric;
        projected_reference := true;
      end if;
    end if;
  end if;
  total_doses := inventory_internal.medication_dose_count(current_schedule,
    least(reference_at,p_at), greatest(reference_at,p_at), false, true);
  consumed := total_doses * (current_schedule->>'quantity')::numeric;
  remaining := greatest(0, round(reference_quantity + case when project_back then consumed else -consumed end,9));
  result := jsonb_build_object('status','estimated','remaining',remaining,'consumed',consumed,'doses',total_doses,
    'referenceAt',reference_at,'referenceQuantity',reference_quantity,'exhausted',remaining=0,'scheduledReference',project_back,'projectedReference',projected_reference);
  end_day := (current_schedule->>'end')::date;
  if end_day < today then return result || jsonb_build_object('forecast',jsonb_build_object('status','ended')); end if;

  select array_agg(v::integer) into weekdays from jsonb_array_elements_text(current_schedule->'weekdays') t(v);
  select array_agg(v::integer order by v::integer) into slots from jsonb_array_elements_text(current_schedule->'slots') t(v);
  buy_day := greatest(local_at::date,(current_schedule->>'start')::date);
  select coalesce(array_agg(s order by s),'{}'::integer[]) into first_slots from unnest(slots) t(s)
    where extract(dow from buy_day)::integer = any(weekdays)
      and (buy_day <> local_at::date or s > extract(epoch from local_at::time));
  dose_index := floor(remaining / (current_schedule->>'quantity')::numeric + 0.000000001)::bigint;
  if dose_index < cardinality(first_slots) then
    buy_seconds := first_slots[dose_index::integer+1];
  else
    dose_index := dose_index - cardinality(first_slots);
    week_doses := cardinality(slots) * cardinality(weekdays);
    if dose_index / week_doses > 521722 then
      return result || jsonb_build_object('forecast',jsonb_build_object('status','unavailable','message','A quantidade é muito grande para estimar uma data de compra.'));
    end if;
    buy_day := buy_day + 1 + ((dose_index / week_doses) * 7)::integer;
    dose_index := dose_index % week_doses;
    for offset_value in 0..6 loop
      if extract(dow from buy_day)::integer = any(weekdays) then
        if dose_index < cardinality(slots) then
          buy_seconds := slots[dose_index::integer+1];
          exit;
        end if;
        dose_index := dose_index - cardinality(slots);
      end if;
      buy_day := buy_day + 1;
    end loop;
  end if;
  if end_day is not null and buy_day > end_day then
    return result || jsonb_build_object('forecast',jsonb_build_object('status','covered','endDate',end_day,
      'quantityPerDose',(current_schedule->>'quantity')::numeric,'assumedUnitPerDose',false,'approximateTimes',false));
  end if;
  if extract(year from buy_day) > 9999 then
    return result || jsonb_build_object('forecast',jsonb_build_object('status','unavailable','message','A quantidade é muito grande para estimar uma data de compra.'));
  end if;
  first_uncovered := (buy_day::timestamp + buy_seconds * interval '1 second') at time zone 'America/Recife';
  return result || jsonb_build_object('forecast',jsonb_build_object('status','estimated','buyDate',buy_day,
    'buyTime',to_char(buy_day::timestamp + buy_seconds * interval '1 second','HH24:MI'),
    'daysLeft',greatest(0,buy_day-today),'urgent',buy_day-today<=5,'overdue',first_uncovered<=p_at,
    'quantityPerDose',(current_schedule->>'quantity')::numeric,'assumedUnitPerDose',false,'approximateTimes',false));
end;
$$;

create or replace function public.get_medication_stock_forecast(p_at timestamptz default now())
returns table (
  item_id uuid, name text, unit text, status text, estimated_remaining numeric,
  first_uncovered_at timestamptz, days_left integer, exhausted boolean,
  quantity_per_dose numeric, treatment_end_date date, stock_reference_at timestamptz,
  stock_reference_quantity numeric, scheduled_reference boolean, note text
)
language sql stable security invoker set search_path = ''
as $$
  with forecasts as materialized (
    select i.id, i.name, i.unit,
      case when not inventory_internal.is_tablet(i.medication)
        then jsonb_build_object('status','unavailable','message','Estoque manual. Consulte as entradas e os ajustes.')
        else inventory_internal.medication_stock_forecast(
          inventory_internal.medication_stock_input(i.id,p_at) || jsonb_build_object('unit',i.unit,'medication',i.medication),p_at)
      end as estimate
    from public.items i
    where i.kind='medicamento' and i.archived_at is null
  ), summary as (
    select f.id,f.name,f.unit,coalesce(f.estimate #>> '{forecast,status}',f.estimate->>'status') as status,
      (f.estimate->>'remaining')::numeric as remaining,
      case when f.estimate #>> '{forecast,status}'='estimated' then
        ((f.estimate #>> '{forecast,buyDate}')::date + (f.estimate #>> '{forecast,buyTime}')::time) at time zone 'America/Recife' end as uncovered,
      (f.estimate #>> '{forecast,daysLeft}')::integer as days_left,
      (f.estimate->>'exhausted')::boolean as exhausted,
      coalesce((f.estimate #>> '{forecast,quantityPerDose}')::numeric,
        (inventory_internal.medication_schedule(i.medication,i.unit)->>'quantity')::numeric) as quantity_per_dose,
      case when i.medication #>> '{period,type}'='range' then (i.medication #>> '{period,endDate}')::date end as end_date,
      (f.estimate->>'referenceAt')::timestamptz as reference_at,
      (f.estimate->>'referenceQuantity')::numeric as reference_quantity,
      coalesce((f.estimate->>'scheduledReference')::boolean,false) as scheduled_reference,
      coalesce(f.estimate->>'message', f.estimate #>> '{forecast,message}',
        case when (f.estimate->>'projectedReference')::boolean then 'Estimativa a partir do saldo projetado na mudança de posologia.'
          when (f.estimate->>'scheduledReference')::boolean then 'Estimativa pelo saldo agendado e pela posologia atual.'
          when f.estimate->>'status' = 'estimated' then 'Estimativa pela posologia atual desde o último saldo informado.' end) as note
    from forecasts f join public.items i on i.id=f.id
  )
  select * from summary
  order by case when status='estimated' and exhausted then 0 when status='estimated' then 1
    when status='covered' then 2 when status='ended' then 3 else 4 end,
    uncovered nulls last,name,id;
$$;

create or replace function private.record_medication_schedule()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  effective_time timestamptz := clock_timestamp();
  basis jsonb;
  estimate jsonb;
begin
  if tg_op = 'INSERT' then
    if new.kind = 'medicamento' then
      insert into public.medication_schedule_history(item_id, medication, unit)
      values (new.id, new.medication, new.unit);
    end if;
  else
    -- A dose exactly at the edit belongs to the previous regimen. The new
    -- regimen only consumes doses strictly after the shared effective time.
    if old.kind = 'medicamento' and new.kind = 'medicamento'
      and (inventory_internal.is_tablet(old.medication) or inventory_internal.is_tablet(new.medication))
      and (old.unit is distinct from new.unit
        or inventory_internal.is_tablet(old.medication) is distinct from inventory_internal.is_tablet(new.medication)
        or ((old.medication->'posology') - array['notes','instructions']) is distinct from ((new.medication->'posology') - array['notes','instructions'])
        or old.medication->'intake' is distinct from new.medication->'intake'
        or old.medication->'period' is distinct from new.medication->'period') then
      basis := inventory_internal.medication_stock_input(old.id,effective_time);
      if coalesce((basis->>'hasEntries')::boolean,false) then
        if old.unit = new.unit and inventory_internal.is_tablet(old.medication) and inventory_internal.is_tablet(new.medication) then
          estimate := inventory_internal.medication_stock_forecast(
            basis || jsonb_build_object('unit',old.unit,'medication',old.medication),effective_time);
        end if;
        insert into public.medication_projection_checkpoints
          (item_id,effective_at,quantity,unit,stock_reference_at,stock_reference_quantity)
        values (new.id,effective_time,(estimate->>'remaining')::numeric,new.unit,
          (basis->>'stockReferenceAt')::timestamptz,(basis->>'total')::numeric)
        on conflict (item_id,effective_at) do nothing;
      end if;
    end if;

    if (old.kind = 'medicamento' or new.kind = 'medicamento')
      and (
        old.medication is distinct from new.medication or old.unit is distinct from new.unit or old.kind is distinct from new.kind
        or (new.kind = 'medicamento' and not coalesce((
        select h.medication is not distinct from new.medication and h.unit = new.unit
        from public.medication_schedule_history h
        where h.item_id = new.id and h.effective_at <= effective_time
        order by h.effective_at desc, h.id desc
        limit 1
        ), false))
      ) then
      insert into public.medication_schedule_history(item_id, medication, unit, effective_at)
      values (new.id, case when new.kind = 'medicamento' then new.medication else null end, new.unit, effective_time);
    end if;
  end if;
  return new;
end;
$$;

commit;

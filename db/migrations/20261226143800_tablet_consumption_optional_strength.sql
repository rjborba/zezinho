-- Existing rows and snapshots are unchanged. Validate a strength only if present.
ALTER TABLE public.items
  DROP CONSTRAINT items_medication_check,
  ADD CONSTRAINT items_medication_check CHECK ((CASE
    WHEN kind = 'item' THEN medication IS NULL
    ELSE
      jsonb_typeof(medication) = 'object'
      AND jsonb_typeof(medication->'posology') = 'object'
      AND CASE medication->'posology'->>'type'
        WHEN 'daily' THEN
          jsonb_typeof(medication->'posology'->'timesPerDay') = 'number'
          AND medication->'posology'->>'timesPerDay' ~ '^[1-9][0-9]?$'
          AND jsonb_typeof(medication->'posology'->'notes') = 'string'
          AND length(medication->'posology'->>'notes') <= 1000
        WHEN 'weekly' THEN
          jsonb_typeof(medication->'posology'->'timesPerDay') = 'number'
          AND medication->'posology'->>'timesPerDay' ~ '^[1-9][0-9]?$'
          AND jsonb_typeof(medication->'posology'->'notes') = 'string'
          AND length(medication->'posology'->>'notes') <= 1000
          AND jsonb_typeof(medication->'posology'->'daysOfWeek') = 'array'
          AND jsonb_array_length(medication->'posology'->'daysOfWeek') BETWEEN 1 AND 7
          AND medication->'posology'->'daysOfWeek' <@ '[0,1,2,3,4,5,6]'::jsonb
        WHEN 'free' THEN
          jsonb_typeof(medication->'posology'->'instructions') = 'string'
          AND length(btrim(medication->'posology'->>'instructions')) BETWEEN 1 AND 1000
        ELSE false
      END
      AND medication->>'administrationRoute' IN
        ('oral', 'orodispersivel', 'sublingual', 'topica', 'inalatoria', 'injetavel', 'retal', 'outra')
      AND jsonb_typeof(medication->'customRoute') = 'string'
      AND CASE WHEN medication->>'administrationRoute' = 'outra'
        THEN length(btrim(medication->>'customRoute')) BETWEEN 1 AND 120
        ELSE medication->>'customRoute' = ''
      END
      AND jsonb_typeof(medication->'period') = 'object'
      AND CASE medication->'period'->>'type'
        WHEN 'indefinite' THEN true
        WHEN 'range' THEN
          jsonb_typeof(medication->'period'->'startDate') = 'string'
          AND jsonb_typeof(medication->'period'->'endDate') = 'string'
          AND medication->'period'->>'startDate' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
          AND medication->'period'->>'endDate' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
          AND (medication->'period'->>'startDate')::date <= (medication->'period'->>'endDate')::date
        ELSE false
      END
      AND (NOT (medication ? 'dosage') OR public.is_valid_medication_dosage(medication->'dosage'))
  END) IS TRUE);

-- Match isTablet, including case and surrounding whitespace. No fallback
-- from stock units, dosage or approximate matches on custom forms.
create or replace function inventory_internal.is_tablet(m jsonb)
returns boolean language sql immutable security invoker set search_path = ''
as $$
  select case lower(btrim(coalesce(m->>'productForm', ''), E' \t\n\r\f\013' || chr(160)))
    when 'comprimido' then true
    when 'comprimidos' then true
    when '' then coalesce(m #>> '{intake,unit}' = 'comprimido', false)
    else false end;
$$;
revoke all on function inventory_internal.is_tablet(jsonb) from public, anon, authenticated;
grant execute on function inventory_internal.is_tablet(jsonb) to service_role;

-- Preserve signature, ACLs and schedule history. No data updates.
create or replace function inventory_internal.medication_schedule(p_medication jsonb, p_unit text)
returns jsonb language plpgsql immutable security invoker set search_path = ''
as $$
declare
  frequency numeric;
  slots integer[];
  weekdays integer[];
  amount numeric;
  intake_amount numeric;
  mode text := p_medication #>> '{intake,stockMode}';
  start_day date;
  end_day date;
begin
  if p_medication is null or p_medication = 'null'::jsonb then
    return jsonb_build_object('error', 'Cadastro de medicamento incompleto.');
  end if;
  if p_medication #>> '{posology,type}' = 'free' then
    return jsonb_build_object('error', 'Uso conforme necessidade: sem desconto automático. Confira o saldo manualmente.');
  end if;
  frequency := (p_medication #>> '{posology,timesPerDay}')::numeric;
  if frequency is null or frequency <> trunc(frequency) or frequency not between 1 and 99
    or p_medication #>> '{posology,type}' not in ('daily', 'weekly')
    or jsonb_typeof(p_medication #> '{posology,times}') is distinct from 'array' then
    return jsonb_build_object('error', 'Revise a frequência e os horários da posologia.');
  end if;
  if jsonb_array_length(p_medication #> '{posology,times}') <> frequency
    or exists (select 1 from jsonb_array_elements_text(p_medication #> '{posology,times}') t(value)
      where t.value is null or t.value !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$') then
    return jsonb_build_object('error', 'Revise os horários das doses.');
  end if;
  select array_agg(extract(epoch from t.value::time)::integer order by t.value)
    into slots from jsonb_array_elements_text(p_medication #> '{posology,times}') t(value);
  if p_medication #>> '{posology,type}' = 'daily' then
    weekdays := array[0,1,2,3,4,5,6];
  else
    if jsonb_typeof(p_medication #> '{posology,daysOfWeek}') is distinct from 'array' then
      return jsonb_build_object('error', 'Revise os dias da semana da posologia.');
    end if;
    if exists (select 1 from jsonb_array_elements_text(p_medication #> '{posology,daysOfWeek}') d(value)
      where d.value is null or d.value::numeric <> trunc(d.value::numeric) or d.value::numeric not between 0 and 6) then
      return jsonb_build_object('error', 'Revise os dias da semana da posologia.');
    end if;
    select array_agg(distinct d.value::integer) into weekdays
      from jsonb_array_elements_text(p_medication #> '{posology,daysOfWeek}') d(value);
    if coalesce(cardinality(weekdays), 0) = 0 then
      return jsonb_build_object('error', 'Informe os dias da semana da posologia.');
    end if;
  end if;
  if p_medication #>> '{period,type}' = 'range' then
    if coalesce(p_medication #>> '{period,startDate}', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
      or coalesce(p_medication #>> '{period,endDate}', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
      return jsonb_build_object('error', 'Revise as datas do período de uso.');
    end if;
    start_day := (p_medication #>> '{period,startDate}')::date;
    end_day := (p_medication #>> '{period,endDate}')::date;
    if start_day > end_day then
      return jsonb_build_object('error', 'Revise as datas do período de uso.');
    end if;
  elsif p_medication #>> '{period,type}' is distinct from 'indefinite' then
    return jsonb_build_object('error', 'Revise o período de uso.');
  end if;

  -- Same contract as medicationStockPerDose. Keep slots for historical
  -- intervals with no scheduled doses, even when consumption is unknown.
  if inventory_internal.is_tablet(p_medication)
    and p_medication #>> '{intake,unit}' = 'comprimido'
    and jsonb_typeof(p_medication #> '{intake,amount}') = 'number'
    and not (p_medication ? 'stockReviewRequired') then
    intake_amount := (p_medication #>> '{intake,amount}')::numeric;
    if intake_amount between 0.001 and 999999999 and intake_amount = round(intake_amount, 3) then
      if mode = 'tablet' and p_unit = 'unidade' and not (p_medication ? 'stockPerDose') then
        amount := intake_amount;
      elsif jsonb_typeof(p_medication->'stockPerDose') = 'number' then
        amount := (p_medication->>'stockPerDose')::numeric;
        if amount not between 0.001 and 999999999 or amount <> round(amount, 3)
          or (mode = 'manual' or (mode = 'same' and p_unit = 'unidade' and amount = intake_amount)) is not true then
          amount := null;
        end if;
      end if;
    end if;
  end if;
  return jsonb_build_object('slots', slots, 'weekdays', weekdays, 'start', start_day, 'end', end_day,
    'quantity', case when amount > 0 then amount else null end);
exception when invalid_text_representation or numeric_value_out_of_range or invalid_datetime_format
  or datetime_field_overflow or invalid_parameter_value then
  return jsonb_build_object('error', 'Posologia ou quantidade por dose inválida. Revise o cadastro.');
end;
$$;

-- Preserve manual rows without an automatic forecast or a request for a dose.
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
        else inventory_internal.medication_stock_forecast(jsonb_build_object(
        'unit',i.unit,'medication',i.medication,'hasEntries',latest.id is not null,
        'total',case when latest.remaining_quantity is not null then latest.quantity + latest.remaining_quantity
          else coalesce((select sum(s.quantity) from public.stock_entries s
            where s.item_id=i.id and s.created_at<=latest.created_at and s.created_at>coalesce(adjustment.created_at,'-infinity')),
            0) + coalesce(adjustment.remaining_quantity,0) end,
        'stockReferenceAt',latest.created_at,
        'scheduledStockAdjustment',case when latest.id is null and upcoming.entry_type='adjustment'
          then jsonb_build_object('quantity',upcoming.remaining_quantity,'effectiveAt',upcoming.created_at) end,
        'medicationHistory',coalesce((select jsonb_agg(jsonb_build_object(
          'effectiveAt',h.effective_at,'medication',h.medication,'unit',h.unit) order by h.effective_at,h.id)
          from public.medication_schedule_history h where h.item_id=i.id),'[]'::jsonb)
      ),p_at) end as estimate
    from public.items i
    left join lateral (select s.* from public.stock_entries s where s.item_id=i.id and s.created_at<=p_at
      order by s.created_at desc,s.id desc limit 1) latest on true
    left join lateral (select s.* from public.stock_entries s where s.item_id=i.id and s.created_at>p_at
      order by s.created_at,s.id limit 1) upcoming on latest.id is null
    left join lateral (select s.* from public.stock_entries s where s.item_id=i.id and s.created_at<=p_at and s.entry_type='adjustment'
      order by s.created_at desc,s.id desc limit 1) adjustment on latest.remaining_quantity is null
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
      coalesce(f.estimate->>'message', f.estimate #>> '{forecast,message}') as note
    from forecasts f join public.items i on i.id=f.id
  )
  select * from summary
  order by case when status='estimated' and exhausted then 0 when status='estimated' then 1
    when status='covered' then 2 when status='ended' then 3 else 4 end,
    uncovered nulls last,name,id;
$$;

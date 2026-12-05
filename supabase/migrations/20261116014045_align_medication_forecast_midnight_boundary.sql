create or replace function inventory_internal.medication_stock_forecast(p_item jsonb, p_at timestamptz)
returns jsonb language plpgsql immutable security invoker set search_path = ''
as $$
declare
  reference_at timestamptz := (p_item->>'stockReferenceAt')::timestamptz;
  reference_quantity numeric := (p_item->>'total')::numeric;
  project_back boolean := false;
  current_schedule jsonb;
  version_schedule jsonb;
  version_row record;
  lower_at timestamptz;
  upper_at timestamptz;
  dose_count bigint;
  total_doses bigint := 0;
  consumed numeric := 0;
  remaining numeric;
  result jsonb;
  today date := (p_at at time zone 'America/Recife')::date;
  after_local timestamp := (p_at + interval '1 millisecond') at time zone 'America/Recife';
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
  lower_at := least(reference_at, p_at);
  upper_at := greatest(reference_at, p_at);
  if message is null and not exists (select 1 from jsonb_array_elements(p_item->'medicationHistory') h
    where (h->>'effectiveAt')::timestamptz <= lower_at) then
    message := 'Sem histórico de posologia para esse saldo. Registre um novo ajuste de estoque.';
  end if;
  if message is not null then return jsonb_build_object('status','unavailable','message',message); end if;

  for version_row in
    select h->'medication' as medication, h->>'unit' as unit,
      (h->>'effectiveAt')::timestamptz as effective_at,
      lead((h->>'effectiveAt')::timestamptz, 1, 'infinity'::timestamptz)
        over (order by (h->>'effectiveAt')::timestamptz, ordinal) as next_at
    from jsonb_array_elements(p_item->'medicationHistory') with ordinality t(h,ordinal)
  loop
    if version_row.next_at <= lower_at or version_row.effective_at > upper_at then continue; end if;
    if version_row.medication is null or version_row.medication = 'null'::jsonb
      or version_row.unit is distinct from p_item->>'unit' then
      return jsonb_build_object('status','unavailable','message','A unidade de estoque mudou. Registre um novo ajuste de estoque.');
    end if;
    version_schedule := inventory_internal.medication_schedule(version_row.medication, version_row.unit);
    dose_count := inventory_internal.medication_dose_count(version_schedule,
      greatest(lower_at,version_row.effective_at), least(upper_at,version_row.next_at),
      version_row.effective_at > lower_at, version_row.next_at > upper_at);
    if dose_count is null then
      return jsonb_build_object('status','unavailable','message','Histórico sem horários completos ou com uso conforme necessidade. Registre um novo ajuste de estoque.');
    end if;
    if dose_count = 0 then continue; end if;
    if version_schedule->>'quantity' is null then
      return jsonb_build_object('status','unavailable','message','Há tomadas sem quantidade confirmada no histórico. Registre um novo ajuste de estoque.');
    end if;
    total_doses := total_doses + dose_count;
    consumed := consumed + dose_count * (version_schedule->>'quantity')::numeric;
  end loop;
  remaining := greatest(0, round(reference_quantity + case when project_back then consumed else -consumed end,9));
  result := jsonb_build_object('status','estimated','remaining',remaining,'consumed',consumed,'doses',total_doses,
    'referenceAt',reference_at,'referenceQuantity',reference_quantity,'exhausted',remaining=0,'scheduledReference',project_back);
  -- Match the app's forecast reference: one millisecond after the estimate.
  today := after_local::date;
  end_day := (current_schedule->>'end')::date;
  if end_day < today then return result || jsonb_build_object('forecast',jsonb_build_object('status','ended')); end if;

  select array_agg(v::integer) into weekdays from jsonb_array_elements_text(current_schedule->'weekdays') t(v);
  select array_agg(v::integer order by v::integer) into slots from jsonb_array_elements_text(current_schedule->'slots') t(v);
  buy_day := greatest(after_local::date,(current_schedule->>'start')::date);
  select coalesce(array_agg(s order by s),'{}'::integer[]) into first_slots from unnest(slots) t(s)
    where extract(dow from buy_day)::integer = any(weekdays)
      and (buy_day <> after_local::date or s >= extract(epoch from after_local::time));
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

-- Use the administered tablet amount for stock in units, including existing snapshots.
create or replace function inventory_internal.medication_schedule(p_medication jsonb, p_unit text)
returns jsonb language plpgsql immutable security invoker set search_path = ''
as $$
declare
  frequency numeric;
  slots integer[];
  weekdays integer[];
  amount numeric;
  start_day date;
  end_day date;
begin
  if p_medication is null or p_medication = 'null'::jsonb then
    return jsonb_build_object('error', 'Cadastro de medicamento incompleto.');
  end if;
  if p_medication #>> '{posology,type}' = 'free' then
    return jsonb_build_object('error', 'Uso conforme necessidade: sem previsão automática. Confira o saldo manualmente.');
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
  if p_unit = 'unidade'
    and inventory_internal.is_tablet(p_medication)
    and p_medication #>> '{intake,unit}' = 'comprimido'
    and jsonb_typeof(p_medication #> '{intake,amount}') = 'number' then
    amount := (p_medication #>> '{intake,amount}')::numeric;
    if amount not between 0.001 and 999999999 or amount <> round(amount, 3) then
      amount := null;
    end if;
  end if;
  return jsonb_build_object('slots', slots, 'weekdays', weekdays, 'start', start_day, 'end', end_day,
    'quantity', case when amount > 0 then amount else null end);
exception when invalid_text_representation or numeric_value_out_of_range or invalid_datetime_format
  or datetime_field_overflow or invalid_parameter_value then
  return jsonb_build_object('error', 'Posologia ou quantidade por dose inválida. Revise o cadastro.');
end;
$$;

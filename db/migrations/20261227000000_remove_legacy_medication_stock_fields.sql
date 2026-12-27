begin;

-- Hold both locks through validation so writers cannot race the cleanup.
lock table public.items, public.medication_schedule_history in access exclusive mode;

alter table public.items disable trigger record_medication_schedule_after_write;

-- Apply the nested deletion only when the key exists. Legacy intake values
-- can also be arrays or scalars, which must be left untouched.
update public.items
set medication = (case when medication #> '{intake,stockMode}' is not null
    then medication #- '{intake,stockMode}' else medication end)
  - 'stockPerDose' - 'stockReviewRequired'
where medication->'stockPerDose' is not null
  or medication->'stockReviewRequired' is not null
  or medication #> '{intake,stockMode}' is not null;

update public.medication_schedule_history
set medication = (case when medication #> '{intake,stockMode}' is not null
    then medication #- '{intake,stockMode}' else medication end)
  - 'stockPerDose' - 'stockReviewRequired'
where medication->'stockPerDose' is not null
  or medication->'stockReviewRequired' is not null
  or medication #> '{intake,stockMode}' is not null;

-- JSON null still counts as a present key. SQL NULL and absent keys pass.
alter table public.items add constraint items_medication_without_legacy_stock_check check (
  medication->'stockPerDose' is null
  and medication->'stockReviewRequired' is null
  and medication #> '{intake,stockMode}' is null
);

alter table public.medication_schedule_history add constraint medication_history_without_legacy_stock_check check (
  medication->'stockPerDose' is null
  and medication->'stockReviewRequired' is null
  and medication #> '{intake,stockMode}' is null
);

alter table public.items enable trigger record_medication_schedule_after_write;

commit;

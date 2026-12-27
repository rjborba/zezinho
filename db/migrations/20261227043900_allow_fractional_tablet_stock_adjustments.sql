-- Keep whole numbers for purchases and manual balances in units or drops.
-- Tablet stock adjustments in units may use the existing fractional scale.
create or replace function public.validate_stock_entry_quantity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  stock_item record;
begin
  select i.unit, i.kind, i.medication into stock_item
  from public.items i
  where i.id = new.item_id;

  if stock_item.unit in ('unidade', 'gotas') and (
    new.quantity <> trunc(new.quantity)
    or (
      new.remaining_quantity <> trunc(new.remaining_quantity)
      and not (
        new.entry_type = 'adjustment'
        and stock_item.unit = 'unidade'
        and stock_item.kind = 'medicamento'
        and inventory_internal.is_tablet(stock_item.medication)
      )
    )
  ) then
    raise exception 'Unit and drop quantities must be whole numbers';
  end if;

  return new;
end;
$$;

-- The trigger needs the existing restricted classifier. Direct callers keep
-- their original privileges, and the classifier remains restricted.
revoke all on function public.validate_stock_entry_quantity() from public, anon, authenticated;

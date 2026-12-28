-- Só após mcp-role.sql, quando for autorizada a escrita.
begin;
grant usage on schema zezinho_mcp to zezinho_mcp;
grant select on zezinho_mcp.receipts to zezinho_mcp;
grant insert(request_id, fingerprint, result_id) on zezinho_mcp.receipts to zezinho_mcp;
grant execute on function public.is_valid_medication_dosage(jsonb) to zezinho_mcp;
grant insert(name, unit, kind, medication, requires_special_control),
 update(name, unit, kind, medication, requires_special_control, archived_at) on public.items to zezinho_mcp;
grant insert(item_id, quantity, remaining_quantity, created_at, entry_type),
 update(item_id, quantity, remaining_quantity, created_at) on public.stock_entries to zezinho_mcp;

create policy mcp_create on public.items for insert to zezinho_mcp with check (true);
create policy mcp_update on public.items for update to zezinho_mcp using (true) with check (true);
create policy mcp_create on public.stock_entries for insert to zezinho_mcp with check (remaining_quantity is not null);
create policy mcp_update on public.stock_entries for update to zezinho_mcp using (true) with check (remaining_quantity is not null);
commit;

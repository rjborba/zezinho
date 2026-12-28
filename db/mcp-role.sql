-- Provisionar uma vez, como administrador do banco do Zezinho, após as migrações.
begin;
create role zezinho_mcp login nosuperuser nocreatedb nocreaterole noinherit nobypassrls;
grant usage on schema public to zezinho_mcp;
grant select on public.items, public.stock_entries, public.medication_schedule_history,
 public.medication_projection_checkpoints to zezinho_mcp;
create policy mcp_read on public.items for select to zezinho_mcp using (true);
create policy mcp_read on public.medication_schedule_history for select to zezinho_mcp using (true);
create policy mcp_read on public.medication_projection_checkpoints for select to zezinho_mcp using (true);
create policy mcp_read on public.stock_entries for select to zezinho_mcp using (true);
commit;

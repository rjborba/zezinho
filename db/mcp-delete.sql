-- Opcional, após mcp-write.sql. Somente movimentos, nunca cadastros.
begin;
grant delete on public.stock_entries to zezinho_mcp;
create policy mcp_delete on public.stock_entries for delete to zezinho_mcp using (true);
commit;

-- Private single-principal receipts. No clinical payload, token or response stored.
create schema zezinho_mcp;
revoke all on schema zezinho_mcp from public, anon, authenticated;
create table zezinho_mcp.receipts (
  request_id uuid primary key,
  fingerprint text not null check (length(fingerprint) = 64),
  result_id uuid not null,
  created_at timestamptz not null default clock_timestamp()
);
revoke all on zezinho_mcp.receipts from public, anon, authenticated;
create index receipts_created_at on zezinho_mcp.receipts(created_at);

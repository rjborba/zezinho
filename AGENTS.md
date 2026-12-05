<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Consultas diretas

- Use o caminho mais direto para verificar o que foi perguntado. Para confirmar acesso ao banco, faça uma consulta mínima de leitura. Só investigue código, configurações ou integrações se a consulta falhar ou se o pedido exigir.
- Para perguntas sobre remédios próximos de acabar, consulte `public.get_medication_stock_forecast()` diretamente no projeto Supabase abaixo. A função já calcula o saldo pela posologia e retorna os medicamentos ordenados pela urgência e pela primeira dose sem estoque. Não reconstrua esse cálculo lendo o código ou buscando todo o histórico.
- Consulta resumida: `select name, estimated_remaining, first_uncovered_at at time zone 'America/Recife' as primeira_dose_sem_estoque, days_left, status, note from public.get_medication_stock_forecast();` Para os próximos sete dias, acrescente `where status = 'estimated' and days_left <= 7`. Não omita pendências de estoque quando forem pertinentes à pergunta.
- A função é administrativa, acessível pela integração SQL já utilizada no projeto. Não conceda execução a `anon` ou `authenticated` para resolver erros de acesso.
- Responda com os dados atuais retornados e informe que são estimativas. Mantenha as validações necessárias para alterações de código ou de dados e as demais instruções obrigatórias.

## Banco de dados do Zezinho

- O projeto usa Supabase. Identificador do projeto: `dlqrmpgggdctuqsytbuv` (nome: `Zezinho`). Use esse identificador diretamente; liste projetos apenas se houver indício de mudança ou falha ao localizá-lo.
- O acesso via integração Supabase foi confirmado com uma consulta de leitura em 15/11/2026. As tabelas encontradas no schema `public` foram `items`, `stock_entries` e `medication_schedule_history`.
- Esse registro é histórico: não garante que a conexão continue disponível nem que a estrutura permaneça igual. Confira a estrutura pertinente antes de alterar dados e confirme o acesso atual apenas quando necessário para o pedido.
- Nunca registre chaves, tokens, senhas ou outras credenciais neste arquivo.

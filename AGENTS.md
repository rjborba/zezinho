<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Consultas diretas

- Use o caminho mais direto para verificar o que foi perguntado. Para confirmar acesso ao banco, faça uma consulta mínima de leitura. Só investigue código, configurações ou integrações se a consulta falhar ou se o pedido exigir.
- Para perguntas sobre remédios próximos de acabar, consulte `public.get_medication_stock_forecast()` diretamente no PostgreSQL do Zezinho. A função já calcula o saldo pela posologia e retorna os medicamentos ordenados pela urgência e pela primeira dose sem estoque. Não reconstrua esse cálculo lendo o código ou buscando todo o histórico.
- Consulta resumida: `select name, estimated_remaining, first_uncovered_at at time zone 'America/Recife' as primeira_dose_sem_estoque, days_left, status, note from public.get_medication_stock_forecast();` Para os próximos sete dias, acrescente `where status = 'estimated' and days_left <= 7`. Não omita pendências de estoque quando forem pertinentes à pergunta.
- A função é administrativa, acessível pela integração SQL já utilizada no projeto. Não conceda execução a `anon` ou `authenticated` para resolver erros de acesso.
- Responda com os dados atuais retornados e informe que são estimativas. Mantenha as validações necessárias para alterações de código ou de dados e as demais instruções obrigatórias.

## Banco de dados do Zezinho

- O Zezinho no Coolify usa PostgreSQL na VPS com acesso direto via Drizzle. As migrações ficam em `db/migrations/`.
- Para consultas administrativas, use o acesso de leitura ao PostgreSQL do serviço Zezinho. Confirme o banco ativo antes de consultar e preserve as permissões restritas das funções administrativas.
- Nunca registre chaves, tokens, senhas ou outras credenciais neste arquivo.

## Interface e regressões

- Siga [o inventário e o padrão da interface](docs/interface.md). Use Tailwind v4, tokens do Zezinho e os componentes locais shadcn/ui em `src/components/ui`. Reutilize `Modal` e os controles semânticos existentes. Mantenha `globals.css` restrito a tokens, base e necessidades do documento. Documente exceções técnicas como a paginação A4.
- Preserve marca, navegação e rotina, acessibilidade, foco e rolagem dos diálogos, PWA e impressão. Ao mudar comportamento, observe o teste falhar antes da implementação e valide a suíte depois. Confira laptop e celular de 390 px com dados sintéticos em sandbox.
- Preserve `productForm` legado, inclusive ausente. Só derive a unidade de tomada para equivalências inequívocas. Nunca deduza consumo pela concentração ou converta saldos ao mudar a forma. Exija confirmação para divergências ao editar.

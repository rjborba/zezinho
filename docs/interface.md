# Interface do Zezinho

O projeto usa [Tailwind CSS v4 para Next.js](https://tailwindcss.com/docs/installation/framework-guides/nextjs) e [shadcn/ui para Next.js](https://ui.shadcn.com/docs/installation/next). O plugin `@tailwindcss/postcss` está em `postcss.config.mjs`. O layout importa `globals.css` uma vez. As referências do registro e os aliases estão em `components.json` e `tsconfig.json`.

## Como alterar a interface

- Use os componentes locais de `src/components/ui`. Button, Card, Badge e Input partem do registro shadcn/ui, adaptados à marca. O Button usa variantes e Slot para links. NativeSelect e Textarea compartilham a base de Input. Field, Label e FieldDescription agrupam campos com identificadores, descrições e validação. Feedback e Placeholder cobrem retornos de ação, carregamento e ausência de registros.
- Prefira tokens como `bg-card`, `text-primary`, `border-border` e `text-muted-foreground`. Para variações, combine classes completas com `cn`. As composições repetidas em elementos semânticos diferentes e as cores de urgência estão em `src/lib/ui-styles.ts`. Use dados ou ARIA para estados e seletores de comportamento. Preserve a escala de alertas e os rótulos em texto.
- Preserve a imagem do Zezinho, fonte Geist, fundo suave, cartões, navegação inferior e atalhos. Use alvos de toque de pelo menos 44 px nas ações principais. Teste os rótulos longos, conteúdo rolável e ações inferiores com o teclado e a 390 px.
- Use `Modal` com `<dialog>`, `showModal()`, título associado e retorno do foco. A tecla Tab circula no diálogo superior. Escape e clique externo respeitam operações pendentes. Nos detalhes, o conteúdo rola entre cabeçalho e ações. Voltar do editor restaura o foco no lápis da seção. O caminho da agenda determina se fechar retorna pelo histórico ou abre Hoje.
- Mantenha controles nativos para datas, horas, opções de unidade e dias da semana. O seletor pesquisável de entradas mantém a semântica de combobox, lista de opções, seleção por teclado e Escape.

## Inventário de rotas e componentes

Os nomes abaixo correspondem aos arquivos em `src/components`, salvo indicação em contrário.

| Superfície | Componentes e estados |
| --- | --- |
| Todas | `app/layout`, `app-shell`, `bottom-nav`, `setup-notice`, `scheduled-entry-refresh` (sem UI), `modal`. Marca, saída, navegação, avisos de configuração, erros, atualização de agendamentos e diálogos. |
| `/login` | `app/login/page` e `app/login/login-form`. Cartão, senha, envio pendente e erro de acesso. |
| `/` | `app/page`, `today-summary`, `home-medication-stock-list`, `medication-stock-quantity`, `medication-commercial-names`, `special-control-badge`. Hoje, próximo horário, entrada, alertas, previsão pendente ou indisponível, saldo, itens, atalhos de cadastro vazio e detalhes. `medication-restock-forecast` mantém a apresentação alternativa da previsão e seus testes. |
| `/itens` e `/medicamentos` | `catalog-page`, `catalog-list`, `item-row`, `item-create-dialog`, `item-form`. Carregamento, ativos, busca, estado vazio, arquivados, restauração, cadastro, edição de item, detalhes de medicamento e impressão. |
| Cadastro e edição de medicamento | `medication-fields`, `medication-dosage-fields`, `medication-names-field`, `medication-schedule-fields`. Produto, marcas, controle especial, frequência, horários, via, período e instruções. Comprimidos têm concentração opcional, associação expansível, quantidade por tomada e confirmação de troca de forma. Outras formas usam unidade explícita para compras e ajustes. |
| Detalhes em Hoje, catálogo e agenda | `medication-details-dialog`, `medication-calculated-stock`. Contexto da dose, saldo manual ou previsão de comprimidos, referência e memória de cálculo. A edição por seção mantém a concentração opcional e a quantidade por tomada em Posologia. Nessa seção, o estoque calculado em comprimidos admite informar uma contagem atual. Cadastros legados podem manter os horários em branco ao editar a tomada, com o mesmo tipo e frequência. |
| `/entradas` | `entry-create-dialog`, `record-type-choice`, `entry-form`, `entry-date-field`, `searchable-item-select`, `medication-summary`, `entry-history`. Saldo inicial por ajuste, compra e ajuste, ausência de opções, busca, data em Recife, agendamentos, edição e exclusão com confirmação. |
| `/agenda` e `app/@modal/(.)agenda` | `calendar-modal`, `calendar-schedule`, `medication-calendar`. Acesso direto e interceptado, carga, erro, período vazio, dia, semana com rolagem interna, data, próximo horário, doses sem horário e detalhes aninhados. `@modal/default`, `@modal/page` e `@modal/[...catchAll]` liberam o slot sem interface. |
| `/medicamentos/imprimir` | `medication-print-preview`, `medication-print-sheet`. Preparação, erro, lista vazia, prévia dimensionada, aviso de redução e botão que chama `window.print()`. |
| PWA | `app/manifest.ts`, metadados e viewport em `app/layout`, ícones e atalhos públicos. Áreas seguras da barra, topo e agenda usam utilitários com `env(safe-area-inset-*)`. A página 404 é a padrão do Next. |

## CSS e medidas dinâmicas

- `src/app/globals.css` contém importação, tokens, base tipográfica e fundo, foco, toque, movimento reduzido e bloqueio de rolagem do documento enquanto houver diálogo aberto.
- `medication-print.module.css` concentra as dimensões físicas da prévia, tipografia de impressão, `@page` A4 retrato com margem de 10 mm e paginação em `@media print`. O conteúdo usa 190 × 276 mm com folga para arredondamento. O ResizeObserver mede a tabela, escala a prévia e ajusta o zoom de impressão. O evento `afterprint` refaz a medição.
- A agenda fornece quantidade e largura de colunas por variáveis dinâmicas. A prévia fornece escala e largura medidas. As demais regras visuais ficam nos utilitários e componentes.

## Ajuste de estoque na Posologia

O mesmo editor abre pelos detalhes no catálogo de medicamentos, pelo nome ou saldo em Hoje e pelas doses na agenda direta ou interceptada. Para comprimidos com estoque em unidades, a posologia diária ou semanal oferece o campo opcional de saldo total contado agora. O campo abre vazio e aceita zero e frações com até três casas decimais. Para salvar com ajuste, a posologia resultante precisa de horários e quantidade por tomada. Em branco, o formulário salva apenas a posologia, inclusive nos cadastros legados que já permitem preservar horários ausentes.

O saldo informado é gravado como ajuste absoluto com quantidade comprada igual a zero. A transação primeiro salva a posologia, deixando o gatilho registrar uma versão quando houver mudança, e só então insere o ajuste com o relógio do PostgreSQL, na precisão original. A estimativa usa a nova referência imediatamente, com as regras existentes para doses no instante da contagem e para a meia-noite em Recife. Uma contagem também pode ser salva sem mudar a posologia. As versões e movimentações anteriores ficam no histórico, e o ajuste fracionário pode ser editado em Entradas.

A migração `20261227043900_allow_fractional_tablet_stock_adjustments.sql` altera apenas a validação do gatilho de estoque. A exceção para saldo fracionário vale em ajustes de comprimidos com estoque em unidades. Compras por unidade, itens manuais contados e gotas continuam exigindo inteiros. A migração não regrava registros. O gatilho usa o classificador existente e mantém revogado o acesso direto à sua função.

## Validação

Execute `npm ci`, `npm test`, `npm run lint`, `npx next typegen`, `npx tsc --noEmit`, `npm run build` e `git diff --check`. Para QA, use uma instância local exclusiva do PostgreSQL com as migrações e registros sintéticos. Confira login e saída, estados vazios e de erro, busca, cadastro, alterações por seção, frações, formas ambíguas e personalizadas, registros com campos legados, entradas, agenda direta e interceptada, foco aninhado, rolagem e Voltar. Valide o evento de impressão e a página A4 gerada. Registre capturas sem dados reais ou credenciais.

### Evidência do ajuste na Posologia

- TDD com seis regressões reproduzidas antes da implementação e uma falha adicional no gatilho PostgreSQL para o saldo fracionário. A suíte final passou com 186 testes, além de ESLint, geração de tipos, TypeScript, build de produção e `git diff --check`.
- PostgreSQL 18 local e exclusivo com registros sintéticos. Cinco arquivos de testes SQL e 129 comparações entre PostgreSQL e TypeScript passaram. As comparações cobrem as doses na fronteira do saldo e na virada do dia em Recife.
- Chromium a 390 e 1440 px, com login local e dados sintéticos. O roteiro abriu Posologia pelo catálogo, pelos dois atalhos em Hoje e pela agenda direta e interceptada. Conferiu saldo vazio, inválido, fracionário e zero, atualização imediata da estimativa, ajuste com posologia igual, foco de retorno e edição do ajuste em Entradas. Uma falha de inserção provocada em sandbox confirmou a reversão da posologia e da versão. As capturas do editor e do saldo acompanham a entrega. O manifesto e os ícones da PWA responderam, e a impressão gerou uma única página A4 nas duas larguras.

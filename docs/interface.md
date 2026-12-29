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
| `/` | `app/page`, `medication-calendar`, `home-medication-stock-section`, `home-medication-stock-list`, `medication-stock-quantity`, `medication-commercial-names`, `special-control-badge`. Calendário no dia de Recife, navegação por data e semana, horário atual e próximo, cadastro, diálogo de medicamentos e estoque, arquivados, impressão e itens gerais conforme a preferência. |
| `/itens` | `catalog-page`, `catalog-list`, `item-row`, `item-create-dialog`, `item-form`. Carregamento, ativos, estado vazio, busca de arquivados, restauração, cadastro, edição e `item-stock-balance`. |
| Cadastro e edição de medicamento | `medication-fields`, `medication-dosage-fields`, `medication-names-field`, `medication-schedule-fields`. Produto, marcas, controle especial, frequência, horários, via, período e instruções. Comprimidos têm concentração opcional, associação expansível, quantidade por dose e confirmação de troca de forma. Outras formas usam unidade explícita de estoque. |
| Detalhes em Hoje, arquivados e Agenda | `medication-details-dialog`, `medication-calculated-stock`, `stock-balance-form`. Contexto da dose, edição de Saldo, previsão de comprimidos, referência e memória de cálculo. A edição por seção mantém a concentração opcional e a quantidade por dose em Posologia. Cadastros legados podem manter os horários em branco ao editar a dose, com o mesmo tipo e frequência. |
| `/configuracoes` | `app/configuracoes`. Preferência de exibição dos itens gerais, disponível com o mesmo acesso do app. |
| `/entradas` (endereço direto) | `entry-create-dialog`, `record-type-choice`, `entry-form`, `entry-date-field`, `searchable-item-select`, `medication-summary`, `entry-history`. Saldo inicial por ajuste, compra e ajuste, ausência de opções, busca, data em Recife, agendamentos, edição e exclusão com confirmação. |
| `/agenda` e `app/@modal/(.)agenda` | `calendar-modal`, `calendar-schedule`, `medication-calendar`. Acesso direto e interceptado, carga, erro, período vazio, dia, semana com rolagem interna, data, próximo horário, doses sem horário e detalhes aninhados. `@modal/default`, `@modal/page` e `@modal/[...catchAll]` liberam o slot sem interface. |
| `/medicamentos/imprimir` | `medication-print-preview`, `medication-print-sheet`. Preparação, erro, lista vazia, prévia dimensionada, aviso de redução e botão que chama `window.print()`. |
| PWA | `app/manifest.webmanifest/route`, metadados e viewport em `app/layout`, ícones e atalhos públicos. Áreas seguras da barra, topo e agenda usam utilitários com `env(safe-area-inset-*)`. A página 404 é a padrão do Next. |

## CSS e medidas dinâmicas

- `src/app/globals.css` contém importação, tokens, base tipográfica e fundo, foco, toque, movimento reduzido e bloqueio de rolagem do documento enquanto houver diálogo aberto.
- `medication-print.module.css` concentra as dimensões físicas da prévia, tipografia de impressão, `@page` A4 retrato com margem de 10 mm e paginação em `@media print`. O conteúdo usa 190 × 276 mm com folga para arredondamento. O ResizeObserver mede a tabela, escala a prévia e ajusta o zoom de impressão. O evento `afterprint` refaz a medição.
- A agenda fornece quantidade e largura de colunas por variáveis dinâmicas. A prévia fornece escala e largura medidas. As demais regras visuais ficam nos utilitários e componentes.

## Validação

Execute `npm ci`, `npm test`, `npm run lint`, `npx next typegen`, `npx tsc --noEmit`, `npm run build` e `git diff --check`. Para QA, use uma instância local exclusiva do PostgreSQL com as migrações e registros sintéticos. Confira login e saída, estados vazios e de erro, busca, cadastro, alterações por seção, frações, formas ambíguas e personalizadas, registros com campos legados, entradas, agenda direta e interceptada, foco aninhado, rolagem e Voltar. Valide o evento de impressão e a página A4 gerada. Registre capturas sem dados reais ou credenciais.

## Saldo e Posologia

Em Hoje ou na Agenda, abra os detalhes do medicamento e use o lápis de **Saldo**. O campo começa vazio. Informe o total contado agora, inclusive zero. Comprimidos em unidades e saldos por volume ou massa aceitam frações com até três casas decimais. Gotas e outras unidades são inteiras. A contagem registra um ajuste absoluto, datado pelo relógio do PostgreSQL, e passa a ser a referência da previsão pela posologia quando ela é calculável. A contagem e a estimativa não confirmam doses administradas. O fluxo usa os ajustes e as migrações de estoque existentes.

Hoje e Agenda compartilham o calendário. Seus cartões mostram o **Saldo estimado** para o momento atual com as referências persistidas. O dia e o horário do cartão identificam a dose. O saldo é o mesmo em cartões passados, atuais e futuros do medicamento. A Agenda mostra **Saldo** para contagens manuais disponíveis, **Saldo de referência** para comprimidos com horário fixo e estoque em unidade incompatível, e sinaliza quando falta uma base confiável. O relógio do navegador atualiza na virada do minuto e ao voltar para a aba, sem consultar o servidor por dose. O fluxo de entradas agendadas continua atualizando os dados do servidor quando um movimento entra em vigor.

A edição da posologia dispensa nova contagem. O PostgreSQL usa a posologia anterior até o instante da mudança, incluindo a dose prevista para esse instante, e grava o saldo projetado em um registro separado dos movimentos. A partir daí, a projeção segue a nova posologia. Um saldo físico no mesmo instante ou posterior prevalece. Quando a continuidade não é calculável, os detalhes pedem uma contagem em **Saldo**. Uma posologia com dados insuficientes também precisa ser completada para gerar previsão. Cadastros anteriores às mudanças podem estimar pela posologia atual desde o último saldo informado. As versões de posologia, compras, ajustes e agendamentos continuam disponíveis no banco.

## Navegação e exibição de itens gerais

A barra inferior tem Hoje e Agenda. Hoje abre no calendário em **Dia**, na data de Recife. **Medicamentos e estoque** abre um diálogo com todos os ativos por urgência de reposição, inclusive os que não têm dose nessa data. A busca aceita nome, princípio ativo ou marca e recebe o foco ao abrir. No diálogo, **Arquivados** abre a busca e o desarquivamento e **Imprimir A4** leva à prévia. **Novo medicamento** abre o cadastro em Hoje. Nos detalhes, os lápis editam cada seção e **Arquivar** fica no fim quando o acesso é pela lista de estoque. Links antigos para `/medicamentos` redirecionam para Hoje. O atalho `#novo-medicamento` continua apontando para o botão de cadastro. A engrenagem abre **Configurações**. A aba Entrada, o atalho de Hoje e o atalho do PWA foram retirados. O endereço direto `/entradas` mantém o histórico e a manutenção de compras, ajustes e agendamentos. A lista mostra os 20 movimentos mais recentes dentro do filtro, incluindo medicamentos arquivados e registros agendados.

Com **Mostrar itens gerais** ligado, o atalho **Itens gerais** em Hoje abre o catálogo. Os dois locais permitem editar o saldo manual pelo lápis. Desligar a opção oculta os itens e seus controles em Hoje, no catálogo, nas Entradas e no manifesto. Links diretos para `/itens` redirecionam para Hoje.

A configuração vem ligada e fica em um cookie por navegador, com validade de um ano. O servidor aplica a preferência antes de renderizar essas superfícies. O manifesto acompanha o cookie e é servido sem cache HTTP. O sistema operacional pode manter atalhos de instalações anteriores até atualizar o manifesto.

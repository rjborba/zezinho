# Zezinho

Aplicativo mobile-first para cadastrar itens, medicamentos e registrar entradas de estoque.

O logo usa uma ilustração cartoon personalizada do Zezinho.

## O que já está pronto

- Cadastro de itens em unidade, mililitros ou quilos
- Abas separadas de Itens e Medicamentos, cada uma com cadastro em modal, lista de ativos e consulta dos arquivados em modal separado com busca e desarquivamento
- Medicamentos com posologia diária, por dias da semana ou livre; via de administração; período definido ou indeterminado; e dosagem
- Um horário por dose nas posologias diária e semanal, exibido também nas Entradas
- Opção “Imprimir A4” em Medicamentos, com prévia ajustada a uma única folha e grupos por horário; cada medicamento aparece em todas as suas tomadas, com princípio ativo, nomes comerciais, dosagem, posologia, quantidade por tomada quando cadastrada, via e orientações. Medicamentos sem horário aparecem ao final; permite imprimir ou salvar como PDF pelo navegador
- Agenda de medicamentos acessível por “Agenda” como ação destacada e separada das abas na barra inferior, em modal de tela inteira em `/agenda`, com visualizações de dia e semana, navegação por data e horário atual de Recife; fechar ou voltar retorna à tela anterior, e links diretos também abrem a agenda em tela inteira. Doses seguem os dias e o período de uso cadastrados, com detalhes ao tocar e indicação dos medicamentos sem horário definido
- Medicamentos identificados pelo nome e concentração, com nomes comerciais em destaque logo abaixo do título
- Dosagem com até 10 componentes, cada um com princípio ativo, quantidade e unidade próprios; associações exibidas como 400 mg + 80 mg
- Nomes comerciais opcionais cadastrados um a um, com inclusão por botão/Enter, remoção individual e busca pelo princípio ativo ou marca no cadastro e nas Entradas
- Próxima compra de medicamentos estimada pela última entrada, quantidade por dose, horários, dias da semana e período de uso; alertas graduais em 5, 3 e 1 dia
- Estoque de medicamentos em unidades, ml, mg, g ou gotas, independente da dosagem
- Edição do nome e da unidade dos itens, mantendo os valores das entradas
- Arquivamento e desarquivamento de itens
- Registro de compras com a quantidade adquirida e o saldo que ainda restava
- Nova entrada em modal, com opções filtradas por tipo
- Data e hora da entrada editáveis, no fuso de Recife, para registrar compras passadas ou agendar compras futuras
- Edição e exclusão de entradas já registradas
- Ajustes de estoque independentes de compras, com saldo absoluto (inclusive zero), data de referência e agendamento; editáveis no histórico sem apagar as movimentações anteriores
- Estoque estimado dos medicamentos em Hoje, atualizado pelos horários e dias cadastrados; detalhes ao tocar no saldo, com referência, consumo previsto e recompra, sem registrar tomadas como administradas
- Última reposição calculada automaticamente
- Estimativa de consumo médio por dia após duas compras do mesmo item
- Histórico das entradas mais recentes
- Interface responsiva, otimizada para celular
- Resumo denso de medicamentos em Hoje, com princípio ativo, nomes comerciais, dosagem e quantidade em estoque, sem blocos repetidos de reposição ou consumo
- PostgreSQL com acesso direto via Drizzle no servidor
- Implantação no Coolify a partir do branch `main`

A posologia alimenta estimativas sem gerar recomendações médicas ou movimentações automáticas de estoque. Medicamentos também podem ser editados e arquivados.

O campo booleano `items.requires_special_control` registra apenas medicamentos sujeitos a controle especial, e não a exigência geral de receita ou a retenção de receita de antibióticos. A migração `20261026013847_replace_prescription_with_special_control.sql` substitui o campo anterior e mantém marcadas somente quetiapina e mirtazapina entre os medicamentos ativos revisados. O valor `false` não significa que o medicamento seja isento de receita. O cadastro e a edição de medicamentos permitem marcar ou desmarcar “Controle especial”; novos registros começam desmarcados e precisam de revisão manual — o aplicativo não classifica automaticamente pelo nome. A leitura do estoque expõe esse campo como `requiresSpecialControl`. O formulário mantém a seleção ao editar a posologia ou dosagem, e formulários antigos sem esse campo preservam o valor existente. O selo “Controle especial” aparece no resumo de Hoje, no cadastro de medicamentos, nos cartões e detalhes da agenda e na impressão/PDF A4 somente quando o campo está marcado. Na impressão, o selo usa texto e contorno para continuar identificável em preto e branco.

Aplique a migração `20261030035855_allow_special_control_edits.sql` para permitir salvar a opção pelo aplicativo, mantendo as políticas RLS existentes. O teste `tests/special-control.sql` verifica inclusão, alteração e preservação de posologia e estoque pelo papel `anon`, com rollback dos dados de teste.

A agenda destaca os grupos “Agora” e “Próximo”, com contagem regressiva, e identifica horários passados e posteriores. A linha abaixo da data permite saltar para o próximo grupo, inclusive em outro dia; ao abrir hoje, a agenda posiciona a rolagem perto do próximo horário. Os rótulos acompanham o horário de Recife e não indicam se as doses foram tomadas. Medicamentos sem horário ficam em um grupo próprio dentro de cada dia.

Para cadastrar uma associação, informe o nome completo no campo “Nome de identificação” e use “Adicionar princípio ativo” na dosagem. Identifique cada princípio ativo e sua quantidade/unidade; a lista mantém a ordem informada e aceita unidades diferentes. O nome do componente é opcional quando há apenas um. As dosagens antigas continuam legíveis e passam para o formato de componentes ao salvar uma edição. A busca também encontra os nomes dos componentes.

Medicamentos com múltiplos componentes precisam da quantidade de estoque por dose para gerar a previsão de compra. Por exemplo, uma associação de 400 mg + 80 mg que usa 1 comprimido por tomada deve ter estoque em unidades e quantidade por dose igual a 1. O app não soma as dosagens nem usa a quantidade de um ingrediente para deduzir o consumo da associação.

Entradas futuras aparecem como agendadas no histórico. Só passam a contar no estoque, na última reposição, no consumo médio e na previsão de medicamentos na data e hora escolhidas. A tela se atualiza quando chega esse horário; não é preciso registrar a entrada novamente. Compras passadas são ordenadas pela data informada, não pelo momento em que foram cadastradas. Ao registrar uma entrada passada ou futura, informe o saldo que restava antes daquela compra, na data escolhida.

Em Entradas, “Ajustar estoque” registra um saldo absoluto na unidade do item, sem inventar uma compra. O campo `stock_entries.entry_type` distingue `purchase` de `adjustment`; ajustes têm quantidade comprada zero e guardam o saldo em `remaining_quantity`. Eles não alteram a última reposição nem geram consumo médio artificial. O saldo mais recente, por data de referência, serve de base para a previsão dos medicamentos; para saldos após as doses do dia, escolha um horário posterior à última dose. Ajustes futuros só entram em vigor no horário escolhido. O histórico permite editar ou excluir o ajuste e recalcula o saldo a partir das movimentações restantes. Não é possível converter compras em ajustes na edição.

Aplique a migração `20261026210836_add_stock_adjustments.sql` antes de publicar esta versão. O teste `tests/stock-adjustments.sql` verifica permissões, edição, exclusão e restrições usando o papel `anon`, com rollback de todos os dados de teste.

O estoque estimado desconta somente tomadas posteriores ao saldo de referência e até o horário atual de Recife, respeitando dias da semana e o período de uso. O valor exibido não fica negativo; zero aparece como estimado esgotado. Medicamentos conforme necessidade, sem horários completos ou sem quantidade por dose confirmada mantêm o saldo registrado, com a pendência explicada ao tocar. Não se deduz quantidade de comprimidos a partir de mg. Não há baixa persistida por dose nem confirmação de administração.

Na tela Hoje, cada medicamento mostra o saldo atual estimado e a data da última tomada que o estoque cobre. “Acaba em x dias” conta os dias do calendário de Recife até essa data; se a última dose disponível for hoje, mostra “Acaba hoje”. O cálculo respeita horários, quantidade por dose e dias da semana, inclusive quando a última dose disponível e a primeira sem estoque caem no mesmo dia. As linhas usam amarelo-claro quando faltam de 4 a 5 dias, amarelo mais forte de 2 a 3 dias e vermelho para hoje, amanhã ou estoque estimado esgotado, sempre acompanhadas por texto. A previsão de compra mantém o prazo da primeira tomada que o estoque não cobre. Uso conforme necessidade e dados incompletos não recebem uma data inventada nem alerta de prazo.

Quando ainda não existe um saldo em vigor, o primeiro movimento é um ajuste absoluto previsto para o mesmo dia e há histórico completo, a tela Hoje pode estimar o saldo atual somando ao saldo agendado as doses que ainda ocorrerão até a referência. Essa projeção aparece explicada nos detalhes; ela não altera o ajuste salvo. Compras futuras nunca contam como estoque atual. Sem informações suficientes, o saldo futuro aparece identificado como agendado, sem ser apresentado como uma contagem atual.

A migração `20261027000435_add_medication_schedule_history.sql` registra as posologias em `medication_schedule_history`, com leitura protegida por RLS e gravação apenas por trigger privada. Edições passam a valer a partir do seu horário, sem reescrever consumo anterior. O histórico começa na migração: saldos anteriores sem cobertura exigem nova conferência. Mudanças de unidade ou intervalos com consumo desconhecido também exigem novo ajuste. O teste `tests/medication-schedule-history.sql` verifica a gravação automática e a impossibilidade de clientes reescreverem o histórico, sempre com rollback.

## Cadastro, tomada e reposição

- **Medicamento** reúne identificação, forma e concentração por princípio ativo. Se a identificação já é o princípio ativo único, não é preciso repeti-lo. A forma farmacêutica fica em `medication.productForm` e as concentrações continuam em `dosage`.
- **Posologia** reúne a quantidade por tomada, a unidade de administração, a frequência, os horários, a via e o período. O intervalo inclui as duas datas no calendário de Recife. Uso contínuo mantém o contrato `indefinite`, sem datas. Os sinais do período indicam a vigência da agenda. Nenhuma tela confirma que uma tomada ocorreu.
- **Estoque** permite registrar um saldo inicial como ajuste na mesma transação do cadastro, após a primeira versão de posologia. Vazio aguarda uma movimentação. Zero é um ajuste válido. O banco exige inteiros nos saldos de unidades e gotas, embora o consumo estimado aceite três casas decimais.

A nova propriedade opcional `medication.intake` guarda quantidade, unidade e modo de desconto. No modo `same`, comprimido e cápsula correspondem a `unidade`, mL a `ml` e gota a `gotas`. O servidor valida a correspondência e copia a quantidade para `stockPerDose`. Assim, uma tomada registrada de 0,5 comprimido reduz a estimativa em 0,5 unidade. É apenas aritmética de estoque. A concentração em mg nunca participa da conta. Para unidades diferentes, perdas ou descarte, o modo `manual` guarda o desconto explícito. A troca da unidade de estoque exige confirmação no editor e não converte saldos anteriores.

**Compatibilidade.** Aplique a migração `20261226054500_require_confirmed_consumption.sql` junto da versão que usa essa regra. Ela mantém a assinatura e os privilégios da função interna. Nenhuma linha é atualizada. A previsão SQL e a interface só usam `stockPerDose` explícito, inclusive nas versões históricas. Cadastros antigos sem esse campo deixam de receber estimativas por inferência e mostram “Confirme a quantidade por tomada”. Para configurar, abra os detalhes e edite Estoque por dose. Se houve tomadas sem consumo confirmado desde a referência ou mudança de unidade, confira o saldo e registre um ajuste. As versões anteriores continuam intactas. A agenda e o A4 mostram a quantidade administrada somente quando cadastrada em `intake`. O desconto pode incluir descarte.

**Decisões de interface.** A separação entre produto, tomada e agenda segue a [referência da Apple](https://support.apple.com/en-us/105064). O estoque ao fim do cadastro segue a prioridade de [reposição do Medisafe](https://help-center.medisafe.com/en/articles/8103161-can-i-get-reminded-when-it-is-time-to-refill-my-med). A tela Hoje destaca o próximo horário e abre a agenda, com alertas de reposição em texto e cor, inspirados no foco em rotina do [MyTherapy](https://www.mytherapyapp.com/). Não há envio de lembretes.

**Forma e unidade.** A lista inclui “Outra forma” para texto livre. Comprimido e cápsula, inclusive plurais e variantes de caixa ou acento reconhecidas, aparecem como sufixo na tomada. “Usar unidade diferente” abre a escolha explícita. Soluções e outras formas ambíguas exigem escolher a unidade. Não há conversão entre mL e gotas. A edição de forma mantém o texto legado ou a ausência de forma até alteração explícita. A troca exige confirmar que a tomada e o desconto permanecem registrados. Revise divergências em Posologia ou Estoque por dose. Essa mudança reaproveita o JSON existente e dispensa nova migração.

A aplicação usa Tailwind CSS v4 e shadcn/ui adaptado ao Zezinho. Consulte o [inventário de rotas, componentes e exceções de CSS](docs/interface.md).

## Consulta direta da previsão de estoque

A função administrativa `public.get_medication_stock_forecast()` retorna somente medicamentos ativos, ordenados por urgência e pela primeira dose prevista que o estoque não cobre. Usa os saldos de compras/ajustes, desconta o consumo conforme cada versão da posologia e considera horários de Recife, dias da semana, doses fracionadas e o período de uso. Ela não modifica estoque nem registra doses como administradas.

```sql
select name, estimated_remaining,
  first_uncovered_at at time zone 'America/Recife' as primeira_dose_sem_estoque,
  days_left, status, note
from public.get_medication_stock_forecast();
```

Para buscar apenas os próximos sete dias, acrescente `where status = 'estimated' and days_left <= 7`. O parâmetro opcional `p_at` permite uma data de referência reproduzível: `public.get_medication_stock_forecast('2026-11-15T22:00:00-03:00')`. A função não antecipa compras futuras; uma projeção para uma data futura usa somente os movimentos e as posologias já cadastrados.

`estimated_remaining` é o saldo atual estimado. `first_uncovered_at` é o prazo para reposição, e não o horário da última dose disponível. Nesta consulta administrativa, `days_left` conta os dias até esse prazo; na interface, “Acaba hoje”, “Acaba amanhã” e “Acaba em x dias” usam a última dose disponível. Portanto, esses contadores podem ser diferentes. `exhausted` identifica saldo estimado zero; esses medicamentos vêm primeiro. Os estados `covered` (saldo cobre o tratamento), `ended` (período encerrado) e `unavailable` (dados insuficientes ou uso conforme necessidade) aparecem depois das previsões com data. `note` explica estimativas indisponíveis. `stock_reference_at`, `stock_reference_quantity` e `scheduled_reference` permitem conferir a referência usada.

A função e os auxiliares de cálculo são `SECURITY INVOKER`, com execução restrita ao proprietário e `service_role`. A integração administrativa pode consultar a função via SQL. O usuário de banco do aplicativo não tem permissão de execução. As políticas e os dados existentes permanecem sob as permissões de cada chamador.

Para validar o cálculo contra o TypeScript do aplicativo, execute `node scripts/check-medication-forecast.mjs` e rode o SQL gerado no banco com as migrações aplicadas. O verificador compara saldos e prazos de reposição, convertendo o contador do aplicativo para a regra administrativa. Ele usa apenas cenários sintéticos e não grava dados. `tests/medication-stock-forecast.sql` verifica a consulta integrada, ordenação, compras futuras, arquivamento e permissões, com rollback de todas as suas inserções.

## Rodar localmente

```bash
npm install
cp .env.example .env.local
npm run dev
```

Sem `ZEZINHO_DATABASE_URL`, a interface mostra dados de exemplo. Com o banco configurado, o login compartilhado é obrigatório.

Para verificar validações e tipos: `npm test`, `npm run lint` e `npm run build`.

Para verificar as restrições de dosagem no banco, execute `tests/medication-dosage.sql` em um banco de teste com todas as migrações aplicadas. O teste usa o papel `anon` e desfaz as próprias inserções e alterações ao terminar.

## Configurar o PostgreSQL na VPS

Aplique os arquivos de `db/migrations/` em ordem. Eles são a fonte do esquema, das políticas de acesso, das restrições e dos gatilhos. As definições Drizzle mapeiam as tabelas existentes para consultas tipadas.

No Coolify, configure `ZEZINHO_DATABASE_URL` como variável de execução. O usuário de conexão do aplicativo herda as permissões do papel `anon`. Configure também o hash da senha compartilhada e a chave de sessão conforme `.env.example`.

Um push no `main` executa o workflow `Zezinho checks` no GitHub. Na VPS, o timer `zezinho-coolify.timer` consulta o resultado a cada 90 segundos e só envia ao Coolify o commit exato aprovado. O deploy atualiza o Next.js e preserva o volume PostgreSQL.

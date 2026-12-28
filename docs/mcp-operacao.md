# Operação privada do Zezinho para o Alfredo

Plano para execução **após autorização de promoção**. O repositório não cria serviço, rede, segredo ou conexão no Hermes por conta própria. Consulte a [matriz de ações](mcp.md).

## Decidir a rede antes de habilitar

O serviço escuta somente `127.0.0.1:8787/mcp`. A porta é configurável. O host e o caminho são fixos. Uma URL pública com bearer ainda exporia o protocolo à internet. Não criar domínio, ingress, middleware de autenticação web, túnel, port share, regra de encaminhamento, label de proxy ou publicação de porta para ele.

| Onde roda o Hermes | Implantação na mesma VPS Linux | Verificação |
| --- | --- | --- |
| Processo no host | Usar o contêiner separado abaixo com `--network host`. Acessar PostgreSQL pelo endereço privado da bridge alcançável pelo host. A rede host permite ao processo alcançar outros serviços locais, portanto usar imagem verificada, usuário sem privilégios e sem socket Docker | No host, apenas 127.0.0.1 na porta 8787 |
| Contêiner em rede isolada | Usar `--network container:$HERMES_CONTAINER` no lugar de host. O loopback é compartilhado com Hermes. O namespace precisa alcançar o PostgreSQL pela rede interna. Recriar o MCP ao substituir o contêiner Hermes | Conferir o listener dentro desse namespace. Nem mesmo o loopback do host deve responder nesse caso |
| Containers em bridges distintas, sem rota interna ao banco | Preparar rede interna dedicada com o administrador antes da ativação. Montar o MCP junto do namespace Hermes e tornar o PostgreSQL acessível apenas nessa rede interna e na rede original da UI. Avaliar o acesso de rede do Hermes ao banco, restringir pg_hba e nunca entregar a senha de banco ao Hermes | Não resolver com bind em 0.0.0.0, IP público ou publicação de 5432 |

O loopback de um contêiner comum é diferente do loopback do host. O encaminhamento de porta para a interface da bridge não alcança um listener ligado somente ao loopback do contêiner. [Rede host do Docker](https://docs.docker.com/engine/network/drivers/host/) e [compartilhamento de namespace](https://docs.docker.com/engine/network/#container-networks).

O Next continua na porta própria de sua imagem, 3218. O proxy público deve apontar exclusivamente para a UI. Auditar também proxies com rede host, regras catch-all, IPv6, firewall, redirecionamentos locais, serviços de compartilhamento e SSRF. O proxy não deve encaminhar nenhuma variante de caminho ao listener. Opcionalmente bloquear `/mcp` e subcaminhos no proxy da UI. Não confiar no filtro de Host como barreira de rede. Usuários e serviços no mesmo namespace podem tentar conectar, por isso autenticação continua obrigatória.

## Preparar o banco

1. Conferir backup e revisão das migrações. Em sessão administrativa privada com o banco correto selecionado, executar `select current_database(), current_user;`. Conferir nome, ambiente e papel. Nunca publicar o PostgreSQL. Usar psql local ao serviço ou sessão administrativa interna, sem senha em linha de comando.
2. Aplicar uma única vez as migrações **pendentes** de [db/migrations](../db/migrations/), em ordem. Sobre a base já atualizada de d6aa55d a nova é [20261227050000_mcp_receipts.sql](../db/migrations/20261227050000_mcp_receipts.sql). O esquema separado não dá acesso a anon ou authenticated.
3. Executar os scripts abaixo a partir da raiz da revisão aprovada, por conexão administrativa interna previamente configurada no psql. No contêiner do banco é possível enviar os mesmos arquivos por stdin. Cada script de permissões é de uso único. Conferir antes se o papel de cluster já existe. Não reaproveitar um papel de outro serviço.

```sh
psql -X -v ON_ERROR_STOP=1 -c 'select current_database(), current_user'
# Apenas se a migração ainda estiver pendente
psql -X -v ON_ERROR_STOP=1 -1 -f db/migrations/20261227050000_mcp_receipts.sql
psql -X -v ON_ERROR_STOP=1 -f db/mcp-role.sql
```

No psql interativo definir senha exclusiva com `\password zezinho_mcp`. Usar autenticação SCRAM, restringir origem no pg_hba ao serviço e proteger a conexão privada. Se o banco restringe CONNECT, conceder ao papel somente no banco do Zezinho. Confirmar RLS, ausência de privilégios herdados indevidos e acesso negado à função administrativa.

```sql
select has_table_privilege('zezinho_mcp','public.items','delete') as pode_excluir_cadastro,
       has_function_privilege('zezinho_mcp','public.get_medication_stock_forecast(timestamptz)','execute') as pode_prever_admin,
       has_schema_privilege('anon','zezinho_mcp','usage') as web_acessa_recibos;
```

Os três resultados devem ser falsos. Começar só com leitura. Para habilitar gravações, após autorização, executar `psql -X -v ON_ERROR_STOP=1 -f db/mcp-write.sql`. Para exclusão de movimentos executar adicionalmente `psql -X -v ON_ERROR_STOP=1 -f db/mcp-delete.sql`. O arquivamento usa a coluna de reativação já permitida na etapa de escrita. O listener separa a autorização por ferramenta. Todos os tokens desta instância usam o mesmo papel SQL, portanto ele tem a união das permissões provisionadas. O papel não possui a tabela, não ignora RLS, não pode apagar cadastros nem modificar recibos existentes.

## Iniciar o listener separado

Usar a imagem da revisão aprovada, construída com [.coolify/Dockerfile](../.coolify/Dockerfile), sem reutilizar o ambiente da UI. O comando padrão da imagem continua sendo o Next. O comando abaixo o substitui apenas no contêiner privado. Alternativa em instalação Node 24 na VPS com o mesmo acesso de rede e supervisor dedicado, executar `npm ci --omit=dev` e `npm run mcp` a partir da raiz. Apenas o processo MCP recebe as variáveis abaixo.

- Definir `PG_CONTAINER`, `DB_NETWORK` e `IMAGE` conforme o inventário autorizado. A imagem deve ser imutável, por digest ou ID conferido. Para Hermes no host, identificar o IP da bridge sem inspecionar variáveis de ambiente. Confirmar que o IP é interno, não conflita com outras redes e não depende de DNS exclusivo do Docker. Preferir endereço interno estável. Se mudar na recriação do banco, atualizar a URL e recriar o listener. Para namespace compartilhado que já alcança o banco, preferir o nome DNS da rede interna.
- Gerar cada token separadamente com 32 bytes aleatórios em hex minúsculo no cofre. Exemplo em terminal privado com arquivo restrito e sem saída em tela, `(umask 077 && openssl rand -hex 32 > token-leitura)` em diretório seguro fora do checkout. Nunca colocar tokens em histórico, chat, Git, URL, argumentos ou logs. Transferir diretamente para o gerenciador de segredos. Evitar debug HTTP e coleta de corpos, parâmetros SQL e saídas de ferramentas. Restringir também histórico e provedor do modelo do Hermes aos dados autorizados.
- Criar `/etc/zezinho-mcp.env` fora do repositório, dono root e modo 0600. Preencher placeholders no ambiente protegido. A senha na URI precisa de percent-encoding. Não incluir segredo web, credencial administrativa ou `ZEZINHO_DATABASE_URL`.

```dotenv
ZEZINHO_MCP_ENABLED=true
ZEZINHO_MCP_PORT=8787
ZEZINHO_MCP_DATABASE_URL=postgresql://zezinho_mcp:<SENHA_CODIFICADA>@<HOST_INTERNO>:5432/<BANCO>
ZEZINHO_MCP_READ=<HEX_EXCLUSIVO_64>
```

Omitir variáveis opcionais por completo. `ZEZINHO_MCP_WRITE` autoriza R+W e `ZEZINHO_MCP_DESTRUCTIVE` autoriza R+D. Cada uma precisa de outro token. D só em sessão supervisionada, idealmente temporário. O serviço desligado por padrão encerra sem abrir porta. Se habilitado exige URL dedicada e ao menos um segredo válido. O processo lê configuração na partida. Administradores Docker podem inspecionar o ambiente, restrinja esse acesso.

```sh
docker inspect --format '{{with index .NetworkSettings.Networks "'${DB_NETWORK}'"}}{{.IPAddress}}{{end}}' "$PG_CONTAINER"
docker port "$PG_CONTAINER"
docker image inspect --format '{{index .Config.Labels "org.opencontainers.image.revision"}}' "$IMAGE"

# Hermes no host
MCP_NETWORK=host
# Somente para Hermes em contêiner, usar no lugar da linha anterior
# MCP_NETWORK="container:$HERMES_CONTAINER"

docker run -d --name zezinho-mcp --restart unless-stopped \
  --network "$MCP_NETWORK" --label traefik.enable=false \
  --user node --cap-drop ALL --security-opt no-new-privileges \
  --read-only --tmpfs /tmp:rw,nosuid,nodev,size=64m \
  --env-file /etc/zezinho-mcp.env \
  "$IMAGE" node --import tsx src/mcp/main.ts
```

Não prosseguir se a revisão não corresponder ao artefato ou se houver publicação do banco. Sem `-p`, sem `--privileged`, sem volumes da UI. Com rede host, nenhuma regra Docker de publicação é necessária, portanto a inspeção do socket é indispensável.

## Conectar o Alfredo

No perfil privado do Alfredo, com suporte MCP instalado, armazenar o mesmo segredo R como `MCP_ZEZINHO_API_KEY` em `~/.hermes/.env` com modo 0600. Incluir `127.0.0.1,localhost` no `NO_PROXY` do processo preservando as demais exceções. Mesclar somente a entrada abaixo em `~/.hermes/config.yaml`. A referência a variável permanece literal no YAML. Não configurar OAuth ou transporte SSE legado.

```yaml
mcp_servers:
  zezinho:
    url: "http://127.0.0.1:8787/mcp"
    headers:
      Authorization: "Bearer ${MCP_ZEZINHO_API_KEY}"
```

Rodar `hermes mcp test zezinho` como o usuário do perfil. Reiniciar o processo para recarregar variáveis e iniciar nova sessão ou usar `/reload mcp` após alterar apenas a configuração. Conferir sete ferramentas em R. O [guia oficial do Hermes](https://hermesagent.com/docs/user-guide/features/mcp) documenta URL, headers, filtros e teste.

Quando autorizado, W pode substituir R no perfil, com o token de escrita e 14 ferramentas. Para D em perfil supervisionado usar outra entrada, outra variável e o filtro a seguir. Aplique também o fluxo de confirmação da [matriz](mcp.md). O filtro do cliente apenas reduz o catálogo, a permissão efetiva é a do servidor.

```yaml
mcp_servers:
  zezinho_restrito:
    url: "http://127.0.0.1:8787/mcp"
    headers:
      Authorization: "Bearer ${MCP_ZEZINHO_DESTRUCTIVE}"
    tools:
      include: [catalogo, detalhes, entradas, arquivar, excluir_entrada]
```

## Comprovar isolamento e revogar

- Dentro do namespace do Hermes, `ss -lnt 'sport = :8787'` deve mostrar só 127.0.0.1. Para contêiner usar no host `sudo nsenter -t "$(docker inspect -f '{{.State.Pid}}' "$HERMES_CONTAINER")" -n ss -lnt 'sport = :8787'`. Sem token, `curl --noproxy '*' -i -X POST http://127.0.0.1:8787/mcp` deve dar 401 e nenhum header CORS. Com o segredo, usar o teste do Hermes. Descoberta valida transporte e permissões, não disponibilidade do banco. Para validar o banco usar o ensaio sintético abaixo ou leitura autorizada separadamente.
- De outra máquina, sem token, verificar `curl --noproxy '*' --connect-timeout 3 -i http://IP_PUBLICO:8787/mcp` e IPv6 quando disponível. Exigir recusa ou timeout. **Qualquer resposta HTTP direta, inclusive 401, reprova o isolamento.** Verificar igualmente que 5432 não está publicada. Em `https://DOMINIO_DA_UI/mcp`, POST externo nunca pode dar negociação MCP, desafio Bearer do listener ou catálogo. O Next pode retornar 401 web para POST sem sessão. Verificar rotas do proxy e ausência de upstream para 8787, pois o status sozinho não comprova a separação. Não enviar token real a URLs públicas.
- Por POST o servidor exige Host literal, caminho sem query e bearer válido. Nega Origin inclusive null, cookies, cabeçalhos de proxy previstos no código e sessão MCP. Só aceita JSON UTF-8, um pedido por vez por corpo, 64 KiB no máximo inclusive chunked. Sem compressão de entrada. Limita a 24 conexões, 120 solicitações autenticadas por escopo por minuto por processo e 1 MiB de conteúdo JSON por resultado antes da representação dupla. Cabeçalhos de até 8 KiB. Sem CORS. Respostas 400, 401, 403, 404, 405, 413, 415 e 429 indicam falha de transporte ou limite. Não registrar payload na investigação.
- Para revogar ou rotacionar, parar o processo, retirar ou substituir o segredo e recriar o contêiner com o novo arquivo. `docker restart` sozinho conserva o ambiente antigo. Reconfigurar o perfil e testar a rejeição do token antigo internamente. Para desativar, `docker stop zezinho-mcp` e `docker rm zezinho-mcp`, retirar a entrada do Hermes e revogar o login do papel dedicado se não houver outra instância. Preservar os recibos e o inventário. Reverter o binário para o digest aprovado anterior se necessário. A UI independe do processo MCP.

## Reproduzir em sandbox

Node 24, npm, Python com venv, PostgreSQL com initdb e pg_ctl no PATH e usuário sem privilégios de root. Testado com PostgreSQL 18.7. Os testes criam cluster temporário próprio em /tmp com socket Unix privado, sem listener TCP do PostgreSQL. Ignoram URL de banco externa. Aplicam as migrações, políticas e testes SQL. O cliente Python inicializa o processo real, valida os schemas e exerce leitura, escrita, falha, negação, concorrência, retenção, replay e reinício. O modo UI inicia o build local com senha efêmera e registros sintéticos. Instalar as bibliotecas nativas e fontes do Chromium na máquina de QA.

```sh
npm ci
npm test
npm run lint
npx next typegen
npx tsc --noEmit
npm run build
python3 .coolify/test_dispatch.py
QA=$(mktemp -d)
python3 -m venv "$QA/venv"
. "$QA/venv/bin/activate"
python3 -m pip install mcp==1.30.0
export PATH="$(pg_config --bindir):$PATH"
npm run test:mcp
npm install --prefix "$QA/browser" playwright@1.66.1
"$QA/browser/node_modules/.bin/playwright" install chromium
NODE_PATH="$QA/browser/node_modules" npm run test:mcp -- --ui
git diff --check
```

O teste de impressão intercepta o botão para verificar a chamada a window.print e usa o Chromium separadamente para validar o MediaBox A4. Não envia trabalho para impressora. Não configura a VPS, o Hermes ou o Coolify.

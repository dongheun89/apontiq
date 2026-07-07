# Wasmer Test Sandbox

Este documento registra o spike para validar se a Wasmer pode hospedar o Apontiq no
plano gratuito. A decisão atual é usar Wasmer como **sandbox efêmero de teste**:
serve para validar URL pública, domínio, Resend e fluxo admin/viewer, mas não deve
guardar reviews definitivos.

## Resultado em 2026-07-06

- CLI autenticada e pacote local validado com `wasmer package build --check`.
- Deploy stateless temporário em Wasmer subiu com sucesso e foi apagado.
- App `apontiq-review-hub` publicado em
  `https://apontiq-review-hub.wasmer.app`.
- `/healthz` e `/login` responderam `200` na URL pública após trocar o runtime para
  `wasmer/edgejs-quickjs`.
- Login admin com as credenciais da `.env` redirecionou para `/` e `/admin` respondeu
  `200`.
- `SESSION_SECRET` local foi preenchido na `.env` para deixar novos deploys reproduzíveis.
- Runtime antigo `wasmer/edgejs@0.0.2` falhou localmente com import N-API ausente
  (`unofficial_napi_create_env`).
- Runtime novo `wasmer/edgejs-quickjs@0.0.6` roda o servidor atual quando o teste local
  usa `wasmer run --net .`; sem `--net`, `node:http.listen` falha com `ENOTSUP`.
- Deploy stateful com volume falhou: `us-socal1` e `be-mons1` recusaram novos apps,
  apesar de aparecerem na documentação como regiões com volume.
- `health_checks` também falhou na CLI 7.2.0 com `invalid type: map, expected a
  Value::Tagged enum`; por isso o manifesto não inclui essa seção.
- Comandos de secrets da CLI falharam com `app not found` neste app; preferir dashboard
  até a CLI ser revalidada.
- Como fallback de sandbox, um manifesto temporário `.wasmer-app.secrets.yaml` foi gerado
  a partir da `.env`, usado no deploy e removido em seguida. Os valores ficam no ambiente
  do app na Wasmer, não no repositório.
- Conclusão: Wasmer é viável como sandbox gratuito com o runtime atual. O repo já suporta
  Postgres externo via `STORE_DRIVER=postgres` e `DATABASE_URL`; falta configurar um banco
  real no ambiente Wasmer e validar persistência após redeploy.

## Estado Preparado no Repo

- `app.yaml`: app `apontiq-review-hub` em modo teste, com
  `DATA_FILE=/tmp/review-hub/apontiq-sandbox-db.json`, sem volume persistente. Não define
  `STORE_DRIVER=postgres` até `DATABASE_URL` estar configurada.
- `wasmer.toml`: pacote usando `wasmer/edgejs-quickjs` para executar
  `/app/src/server.js`.
- `.wasmerignore`: evita enviar `.env`, `.git`, `data/`, backups e logs.
- `GET /healthz`: retorna JSON simples para validação manual ou monitoramento externo,
  incluindo `storage` (`json-file` ou `postgres`).

## Pré-Requisitos

- Conta na Wasmer e CLI instalada.
- Repositório testado localmente com `npm test`.
- Domínio `apontiq.com` gerenciado no Cloudflare.
- Resend já configurado para `reviews@apontiq.com`.

## Secrets

Não coloque secrets em `app.yaml` nem em `wasmer.toml`. Cadastre pelo dashboard da
Wasmer em `Settings > Secrets`. A CLI 7.2.0 falhou com `app not found` ao gerenciar
secrets deste app, então só use a CLI depois de validar em um app descartável.

> Não use esse ambiente como fonte de verdade. O store fica em `/tmp` e pode sumir.

Se algum token foi enviado como variável de ambiente direta durante o spike, rotacione
esse token no provedor correspondente antes de retomar testes públicos. Versões antigas
do app podem continuar inspecionáveis no dashboard.

No sandbox atual, as envs foram aplicadas por manifesto temporário porque a CLI de
secrets falhou. Antes de ampliar o uso, prefira mover esses valores para Secrets no
dashboard da Wasmer ou rotacionar tokens sensíveis.

```bash
wasmer login

OWNER=<seu-usuario-ou-namespace>
APP=$OWNER/apontiq-review-hub

wasmer package build --check
wasmer deploy --publish-package --bump --owner "$OWNER" --no-default

# Se a CLI de secrets estiver validada no seu ambiente:
wasmer app secrets create --app "$APP" SESSION_SECRET "troque-por-um-valor-longo"
wasmer app secrets create --app "$APP" ADMIN_EMAIL "voce@empresa.com"
wasmer app secrets create --app "$APP" ADMIN_PASSWORD "senha-inicial-forte-12plus"
wasmer app secrets create --app "$APP" EMAIL_PROVIDER_URL "https://api.resend.com/emails"
wasmer app secrets create --app "$APP" EMAIL_PROVIDER_TOKEN "re_xxx"
wasmer app secrets create --app "$APP" EMAIL_FROM "Apontiq <reviews@apontiq.com>"
```

Adicione também `LLM_API_KEY`, `LLM_BASE_URL`, `LLM_MODEL`, `LLM_TEMPERATURE` e
`LLM_MAX_TOKENS` se a formatação por IA for usada no ambiente público.

## Deploy do Sandbox

O teste local precisa de rede habilitada para o servidor Node abrir socket.

```bash
npm ci --omit=dev
npm test
npm start
curl http://localhost:4000/healthz

wasmer login
wasmer package build --check
wasmer run --net .
curl http://localhost:4000/healthz
wasmer deploy --publish-package --bump --owner <seu-usuario-ou-namespace>
wasmer app info
```

Se o deploy falhar por dependências npm, o próximo ajuste é confirmar se o fluxo da
Wasmer instalou `package-lock.json` ou se o pacote local precisa incluir `node_modules`
gerado por `npm ci --omit=dev`.

Evite rodar `wasmer app create --use-local-manifest` dentro do repositório: a CLI pode
reescrever `app.yaml` e remover campos do spike. Prefira o fluxo com `deploy --no-default`
ou crie o app pelo dashboard.

O campo `health_checks` ficou fora do `app.yaml` porque a CLI Wasmer 7.2.0 falhou ao
validar essa seção com `invalid type: map, expected a Value::Tagged enum`. Enquanto isso,
valide disponibilidade com `curl /healthz` e monitore externamente se necessário.

O manifesto atual não define região nem volume. Na execução de 2026-07-06, o backend
recusou novos apps com volume em `be-mons1` e `us-socal1`; por isso o sandbox usa `/tmp`.

## Domínio

No dashboard da Wasmer, abra o app, entre em `Settings > Domains` e adicione
`app.apontiq.com`. A Wasmer mostrará o registro DNS esperado. No Cloudflare, crie o
`CNAME` exatamente como indicado pela Wasmer e mantenha SSL automático habilitado.
Não aponte tráfego de colegas para esse domínio antes de configurar secrets e confirmar
`/healthz` com `200`.

Depois da propagação:

```bash
curl https://app.apontiq.com/healthz
```

Use a URL pública ao testar convites por email; os magic links usam o host da requisição
que gera o convite.

## Validação Funcional

Use a URL atual do app até configurar domínio customizado:
`https://apontiq-review-hub.wasmer.app`.

- Login admin em `https://app.apontiq.com`.
- Criar viewer de teste.
- Criar review estruturado e atribuir ao viewer.
- Enviar convite pelo Resend.
- Abrir magic link em janela anônima.
- Alterar status de finding como admin e comentar como viewer.
- Reiniciar/redeployar sabendo que os dados podem ser recriados do zero.

## Backups e Rollback

O sandbox não tem backup de dados enquanto grava em `/tmp`. Para uso com colegas,
configure Postgres externo conforme `docs/infra/postgres-wasmer-plan.md` antes de
aumentar tráfego ou configurar domínio customizado como URL principal.

## Próximo Ajuste Operacional

Antes de convidar colegas:

- Cadastrar `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `SESSION_SECRET`, `EMAIL_PROVIDER_*` e
  `LLM_*` pelo dashboard da Wasmer.
- Criar banco Postgres externo, rodar `npm run db:postgres:smoke` e validar
  `DATABASE_URL`/Postgres externo conforme `docs/infra/postgres-wasmer-plan.md`.
- Mudar `DATA_FILE` temporariamente se precisar forçar novo seed de admin no sandbox.
- Confirmar criação de review descartável, convite Resend e acesso viewer.
- Configurar `app.apontiq.com` só depois desses checks.

## Referências

- Wasmer deploy: https://docs.wasmer.io/edge/get-started/
- Frameworks suportados: https://docs.wasmer.io/edge/learn/supported-frameworks-and-languages/
- JS service worker: https://docs.wasmer.io/edge/guides/js-wintercg/
- App config, volumes e healthchecks: https://docs.wasmer.io/edge/configuration/
- Secrets: https://docs.wasmer.io/edge/learn/secrets/
- Regiões: https://docs.wasmer.io/edge/learn/regions/
- Domínios customizados: https://docs.wasmer.io/edge/learn/custom-domains/

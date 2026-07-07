# Agent Handoff

Este documento orienta a continuidade do projeto caso outro agente ou pessoa assuma o
trabalho. Ele resume o que foi feito, o estado atual, os riscos conhecidos e a sequencia
recomendada para avancar sem depender do historico da conversa.

## Contexto do Produto

O app nasceu para substituir o envio manual de arquivos `.md` ou comentarios enormes em
PRs. A proposta atual e hospedar um review completo, controlar acesso por viewer e entregar
no PR apenas um comentario curto com link para o review. O nome publico escolhido para o
dominio foi **Apontiq**; o dominio `apontiq.com` foi criado no Cloudflare e conectado ao
Resend para email transacional.

O uso inicial e individual/small team, mas a documentacao ja considera evolucao para
produto: roadmap, debitos tecnicos, ADRs, features, infra e internacionalizacao.

## Estado Atual

- App Node.js ESM, sem build step, com UI server-rendered em `src/server.js` e `src/views.js`.
- Persistencia default: JSON em `data/db.json`.
- Persistencia opcional: Postgres via `STORE_DRIVER=postgres` e `DATABASE_URL`.
- Sandbox publico atual: app Wasmer `apontiq` (app_id `da_2l9IzteUxBz6`) em
  `https://apontiq.wasmer.app`. O app antigo `apontiq-review-hub` (app_id
  `da_nVEIoteUVYje`) foi substituido e DEVE ser deletado (`wasmer app delete
  seu-usuario/apontiq-review-hub`); ambos apontam para o mesmo Neon, entao
  deletar nao perde dados.
- Deploy Wasmer atual **ja roda em Neon Postgres** (`/healthz` -> `storage: "postgres"`),
  nao mais JSON efemero em `/tmp`.
- Runtime Wasmer atual: `wasmer/edgejs-quickjs`.
- `app.yaml` agora fixa modo Postgres (`STORE_DRIVER=postgres`, `DATABASE_SSL=require`,
  `DATABASE_POOL_MAX`); `DATA_FILE` removido. Secrets (incl. `DATABASE_URL`) NAO ficam no
  `app.yaml` versionado — entram via manifesto de deploy `.wasmer-app.postgres.local.yaml`.
- `.env` local ja tem `STORE_DRIVER=postgres`, `DATABASE_SSL=require` e a `DATABASE_URL` do
  Neon, alem de `SESSION_SECRET`, admin, email e LLM.

Nao exponha secrets. `.env`, `.env.*`, `data/` e `.wasmer-app.*.yaml` estao no
`.gitignore`.

## O Que Ja Foi Implementado

- `AGENTS.md` com regras do repo: toda alteracao atualiza `README.md`; mudancas de
  experiencia tambem atualizam a documentacao embutida em `src/views.js`.
- Documentacao organizada em `docs/product`, `docs/features`, `docs/adr` e `docs/infra`.
- Roadmap de produto, proximas acoes e roadmap de debitos tecnicos.
- ADRs para JSON store, SQLite, direcao monorepo NestJS/React, magic links, Resend,
  Wasmer e Postgres para persistencia no Wasmer.
- Convites por email via provedor HTTP. Para Resend, use:
  `EMAIL_PROVIDER_URL=https://api.resend.com/emails`,
  `EMAIL_PROVIDER_TOKEN=<api-key>` e `EMAIL_FROM="Apontiq <reviews@apontiq.com>"`.
- Internacionalizacao inicial em `pt-BR` e `en` para convites por email e comentario PR.
- API JSON paralela a UI atual.
- Status, historico e comentarios por finding.
- Comentario curto para PR.
- Adapter Postgres com schema, healthcheck, migracao JSON -> Postgres e runtime selector.
- Scripts:
  - `npm run db:postgres:smoke`
  - `npm run db:postgres:migrate-json`
  - `npm run wasmer:postgres:check-env`
  - `npm run wasmer:postgres:manifest`
- Gerador de manifesto local `.wasmer-app.postgres.local.yaml` para fallback quando a
  CLI/dashboard de secrets da Wasmer nao for suficiente. O arquivo contem secrets, e deve
  ser removido apos o deploy.

## Validacoes Ja Realizadas

- `npm test`: 67 testes passando.
- `wasmer package build --check`: passando.
- Postgres local descartavel em Docker foi validado com o adapter.
- `npm run db:postgres:smoke` passou contra Postgres local.
- `npm run db:postgres:migrate-json ./data/db.json` importou dados de JSON para Postgres.
- App Node com `STORE_DRIVER=postgres` respondeu `/healthz` com `storage: "postgres"`.
- `wasmer run --net` com Postgres local respondeu `/healthz` com `storage: "postgres"`.
- Uma corrida de criacao de schema foi corrigida com `pg_advisory_lock`.
- Nao havia manifesto temporario `.wasmer-app.postgres.*.yaml` sobrando apos a validacao.

Em 2026-07-07, validacao com `DATABASE_URL` externa real (Neon) concluida localmente:
`.env` com `STORE_DRIVER=postgres` + `DATABASE_SSL=require` + `DATABASE_URL` do Neon;
`wasmer:postgres:check-env` OK; `db:postgres:smoke` OK (schema aplicado no Neon);
`migrate-json ./data/db.json` importou users=2, reviews=2, magicLinks=1 para o Neon;
app Node e `wasmer run --net` responderam `/healthz` com `storage: "postgres"` apontando
para o Neon. `app.yaml` atualizado para modo Postgres (nao-secrets: `STORE_DRIVER`,
`DATABASE_SSL`, `DATABASE_POOL_MAX`; `DATA_FILE` removido).

Em 2026-07-07, cutover remoto concluido. A CLI de secrets falha neste app (`app not found`
no endpoint de secrets, embora deploy e `wasmer app get` funcionem), entao os secrets
foram aplicados via `npm run wasmer:postgres:manifest` + `wasmer deploy --path`, com o
manifesto removido logo apos. Remoto valida `https://apontiq.wasmer.app/healthz` ->
`{"service":"apontiq","storage":"postgres"}`; `/login` 200 e `/` 302. A prova de
persistencia foi feita: multiplos redeploys mantiveram os dados (store e Neon duravel).

Nota sobre dominio `.wasmer.app`: NAO ha campo `domains` para subdominios `.wasmer.app` no
manifesto (so dominios custom tem fluxo proprio). O subdominio segue o `name:` do app.
Renomear o app de `apontiq-review-hub` para `apontiq` (mudando `name:` no manifesto) fez o
Wasmer CRIAR um app novo (novo app_id `da_2l9IzteUxBz6`) em vez de renomear in-place, dando
a URL limpa `apontiq.wasmer.app`; o app antigo ficou orfao (a deletar). Por isso o
`app_id` no `app.yaml`/gerador de manifesto foi atualizado para o novo.

## Principais Arquivos

- `README.md`: referencia principal do projeto.
- `AGENTS.md`: regras para contribuidores/agentes.
- `src/config.js`: leitura de envs.
- `src/infrastructure/application-runtime.js`: escolha entre JSON e Postgres.
- `src/infrastructure/json-application-ports.js`: adapter JSON.
- `src/infrastructure/postgres-application-ports.js`: adapter Postgres.
- `src/infrastructure/postgres-schema.js`: schema aplicado pelo runtime.
- `docs/infra/postgres-schema.sql`: schema SQL documentado.
- `docs/infra/postgres-wasmer-plan.md`: plano operacional do Postgres no Wasmer.
- `docs/infra/neon-postgres-setup.md`: guia para criar banco externo gratuito.
- `docs/infra/wasmer-hosting-spike.md`: runbook do deploy Wasmer.
- `docs/infra/domain-email-resend-setup.md`: dominio, DNS e Resend.
- `docs/product/technical-debt-roadmap.md`: direcao tecnica futura.

## Proximo Objetivo Recomendado

**CONCLUIDO em 2026-07-07:** Postgres externo (Neon) validado local e remotamente; o
sandbox Wasmer roda em Neon. O procedimento abaixo fica como referencia/runbook (ex.: para
recriar o ambiente ou trocar de banco). O proximo objetivo real e a secao **Depois do
Postgres** mais abaixo, comecando pela prova de persistencia apos redeploy.

### Runbook (referencia): validar Postgres externo no sandbox Wasmer

1. Criar banco Postgres externo gratuito. Neon e a candidata documentada em
   `docs/infra/neon-postgres-setup.md`.
2. Obter `DATABASE_URL` com SSL, por exemplo `?sslmode=require`.
3. Atualizar `.env` local sem commitar:

   ```bash
   STORE_DRIVER=postgres
   DATABASE_URL='postgresql://...?...sslmode=require'
   ADMIN_PASSWORD='uma-senha-com-12plus'
   ```

4. Rodar:

   ```bash
   npm run db:postgres:smoke
   npm run wasmer:postgres:check-env
   npm run db:postgres:migrate-json ./data/db.json
   ```

5. Validar no runtime Wasmer local:

   ```bash
   wasmer run --net \
     --env STORE_DRIVER=postgres \
     --env DATABASE_URL="$DATABASE_URL" \
     .
   curl http://localhost:4000/healthz
   ```

   Esperado: `storage: "postgres"`.

6. Configurar no Wasmer remoto: `STORE_DRIVER`, `DATABASE_URL`, `SESSION_SECRET`,
   `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `EMAIL_PROVIDER_*` e `LLM_*` se usados.
7. Se secrets via dashboard/CLI nao funcionarem, usar manifesto local:

   ```bash
   npm run wasmer:postgres:manifest
   wasmer deploy --publish-package --bump --owner seu-usuario --path .wasmer-app.postgres.local.yaml
   rm .wasmer-app.postgres.local.yaml
   ```

8. Validar remoto:

   ```bash
   curl https://apontiq.wasmer.app/healthz
   ```

   Esperado: `storage: "postgres"`.

9. Criar review descartavel, viewer de teste, convite Resend e confirmar persistencia
   apos novo deploy.

## Criterios de Aceite do Proximo Ciclo

- `npm test` passa.
- `wasmer package build --check` passa.
- `npm run db:postgres:smoke` passa com a `DATABASE_URL` real.
- `npm run wasmer:postgres:check-env` passa sem imprimir secrets.
- Wasmer remoto retorna `/healthz` com `storage: "postgres"`.
- Um review criado no remoto continua disponivel apos redeploy.
- README e docs relacionadas sao atualizadas ao final.

## Riscos e Cuidados

- Nao commitar `DATABASE_URL`, tokens Resend, `SESSION_SECRET`, `.env` ou manifesto local.
- O remoto agora persiste em Neon; a durabilidade depende do banco Neon (backup/retencao
  sao responsabilidade do provedor + configuracao). O plano gratuito do Neon pode pausar/
  suspender por inatividade — a primeira request apos pausa e mais lenta (cold start).
- Secrets do app vivem no config do app na Wasmer (via manifesto de deploy) e, por segundos
  durante o deploy, no `.wasmer-app.postgres.local.yaml` local (gitignored, removido apos).
- Deploy pela CLI de secrets falha (`app not found`); use o manifesto de deploy.
- O subdominio `.wasmer.app` acompanha o `name:` do app; nao ha como fixa-lo via bloco
  `domains` no manifesto (isso so vale para dominios custom, ex.: `app.apontiq.com`).
  Mudar `name:` cria um app novo — atualize o `app_id` junto e delete o app antigo.
- Deploy com `name:` diferente do app existente CRIA um novo app (nao renomeia). Mantenha
  `name:` + `app_id` coerentes no `app.yaml` e no gerador de manifesto.
- `ADMIN_PASSWORD` deve ter 12+ caracteres em ambiente publico.
- `EMAIL_PROVIDER_TOKEN` e o nome correto para a API key do Resend neste app, nao
  `RESEND_API_KEY`.
- `app.apontiq.com` so deve apontar para Wasmer depois de banco, secrets, email e
  `/healthz` estarem validados.
- A direcao NestJS/React/monorepo existe como ADR, mas nao deve ser iniciada antes de
  estabilizar persistencia e operacao do sandbox.

## Depois do Postgres

Prioridade sugerida:

1. Revisar seguranca operacional: secrets, sessao, backup, logs e retencao de reviews.
2. Consolidar internacionalizacao da UI completa.
3. Refinar entrega por PR: integracao futura com GitHub/GitLab ou webhook.
4. Evoluir arquitetura incrementalmente para monorepo apenas quando houver ganho real.
5. Transformar roadmap em ciclos pequenos com ADR/feature spec antes de cada mudanca.

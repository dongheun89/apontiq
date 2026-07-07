# Plano Postgres no Wasmer

Este plano registra a implementação de Postgres externo gerenciado para tirar o sandbox
Wasmer do store efêmero, sem perder o fallback JSON local.

## Estado Atual

- Local: `data/db.json`.
- Wasmer: app `apontiq` (`https://apontiq.wasmer.app`) já roda em Neon Postgres
  (`STORE_DRIVER=postgres`); o `DATA_FILE` efêmero em `/tmp` foi removido do `app.yaml`.
- Runtime: `wasmer/edgejs-quickjs`; teste local precisa de `wasmer run --net .`.
- Código: `STORE_DRIVER=json|postgres`, adapter Postgres, schema e migração JSON já
  implementados.
- Secrets: preferir dashboard da Wasmer, pois a CLI falhou com `app not found` neste app.
- URL validada: `https://apontiq.wasmer.app`.

## Direção

Usar Postgres externo com `DATABASE_URL` em secret/env. Neon é a primeira candidata para o
spike por oferecer plano gratuito com Postgres, sem cartão, 100 CU-hours mensais por
projeto e 0,5 GB por projeto. Supabase também é alternativa gratuita com Postgres, mas
traz mais superfície de produto do que precisamos para a primeira validação.

Não commitar connection string, senha, token ou manifesto temporário com secrets. Se for
necessário usar manifesto temporário até resolver a CLI, gerar localmente, fazer deploy e
remover o arquivo em seguida.

## Implementado no Repo

- Dependência `pg`.
- `STORE_DRIVER`, `DATABASE_URL`, `DATABASE_POOL_MAX` e `DATABASE_SSL`.
- Runtime de ports em `src/infrastructure/application-runtime.js`.
- Adapter Postgres em `src/infrastructure/postgres-application-ports.js`.
- Schema em `docs/infra/postgres-schema.sql`.
- Smoke test: `npm run db:postgres:smoke`.
- Migração idempotente JSON -> Postgres: `npm run db:postgres:migrate-json`.
- Gate de envs Wasmer/Postgres: `npm run wasmer:postgres:check-env`.
- Manifesto local gitignored para fallback de deploy: `npm run wasmer:postgres:manifest`.
- `/healthz` retorna `storage: "json-file"` ou `storage: "postgres"` conforme o store.
- `npm test` cobre JSON fallback, API atual e contrato do schema Postgres.

## Validação Local em 2026-07-06

- Postgres descartável em Docker (`postgres:16-alpine`) subiu em `127.0.0.1:55432`.
- `npm run db:postgres:smoke` aplicou schema e executou `SELECT 1`.
- `npm run db:postgres:migrate-json ./data/db.json` importou dados reais válidos do JSON
  local.
- Smoke e migração rodando em paralelo expuseram uma corrida de criação de schema; o
  schema agora usa `pg_advisory_lock` para serializar boot/migração concorrentes.
- App Node com `STORE_DRIVER=postgres` respondeu `/healthz` com `storage: "postgres"`.
- `wasmer run --net --env STORE_DRIVER=postgres --env DATABASE_URL=... --env PORT=4300 .`
  respondeu `/healthz` com `storage: "postgres"`, validando `pg` no `edgejs-quickjs`
  contra Postgres TCP local.
- 2026-07-07: validação com `DATABASE_URL` externa real (Neon) concluída — smoke, migração
  do `data/db.json` e `/healthz` com `storage: "postgres"` no app Node e sob
  `wasmer run --net`. Cutover remoto feito via manifesto de deploy; o app remoto
  `https://apontiq.wasmer.app/healthz` retorna `storage: "postgres"`.
- Pendente: prova formal de persistência (criar review no remoto, redeployar, confirmar).

## Próximo Passo Operacional

1. Criar um banco Postgres gratuito para sandbox e obter `DATABASE_URL` com SSL. Use
   `docs/infra/neon-postgres-setup.md` para o passo a passo.
2. Rodar localmente:

   ```bash
   export STORE_DRIVER=postgres
   export DATABASE_URL='postgres://...'
   npm run db:postgres:smoke
   npm run db:postgres:migrate-json ./data/db.json
   npm run wasmer:postgres:check-env
   npm run wasmer:postgres:manifest
   ```

3. Validar localmente no Wasmer com envs explícitas:

   ```bash
   wasmer run --net \
     --env STORE_DRIVER=postgres \
     --env DATABASE_URL='postgres://...' \
     .
   ```

   O `app.yaml` define algumas envs, então prefira `--env` para este teste.
4. Configurar no Wasmer:
   - `STORE_DRIVER=postgres`
   - `DATABASE_URL` como secret
   - `SESSION_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`
   - `EMAIL_PROVIDER_*` e `LLM_*`, se usados
5. Se o dashboard ou CLI de secrets não for viável, usar manifesto local:

   ```bash
   npm run wasmer:postgres:manifest
   wasmer deploy --publish-package --bump --owner seu-usuario --path .wasmer-app.postgres.local.yaml
   rm .wasmer-app.postgres.local.yaml
   ```

   O manifesto contém secrets; ele é gitignored, mas deve ser removido depois do deploy.
6. Redeployar e validar criação de review, convite Resend,
   acesso viewer, comentários/status por finding e persistência após novo deploy.

## Fora de Escopo Inicial

- Multi-tenant completo, organizations e billing.
- ORM pesado antes de haver necessidade clara.
- Migração para NestJS/React no mesmo goal.
- Backups avançados além do que o provedor gratuito já oferece.

## Critérios de Aceite

- JSON segue funcionando sem `DATABASE_URL`.
- Postgres é ativado explicitamente por env.
- `npm run db:postgres:smoke` passa com a `DATABASE_URL` real.
- `npm run wasmer:postgres:check-env` passa sem imprimir secrets.
- Manifesto temporário, se usado, fica no padrão `.wasmer-app.*.yaml` e é removido após
  o deploy.
- Wasmer local já lê o Postgres local; Wasmer remoto ainda precisa validar a
  `DATABASE_URL` externa.
- Um review criado no Wasmer continua disponível após redeploy.
- README, ADRs, docs de infra e próximas ações ficam atualizados.

## Prompt Para Continuação Operacional

```text
Goal: Validar Postgres no sandbox Wasmer do Apontiq.

Contexto:
- O repo já tem STORE_DRIVER=postgres, adapter Postgres, schema e migração JSON.
- O deploy Wasmer remoto já roda em Neon Postgres (validado em 2026-07-07).
- Não commitar secrets.

Escopo:
1. Criar banco Postgres gratuito externo e obter DATABASE_URL com SSL seguindo
   docs/infra/neon-postgres-setup.md.
2. Rodar npm run db:postgres:smoke com a DATABASE_URL real.
3. Rodar npm run db:postgres:migrate-json se houver dados JSON a preservar.
4. Rodar npm run wasmer:postgres:check-env.
5. Configurar STORE_DRIVER=postgres e DATABASE_URL no Wasmer ou gerar manifesto local com npm run wasmer:postgres:manifest.
6. Validar wasmer run --net --env STORE_DRIVER=postgres --env DATABASE_URL=... .
7. Fazer deploy e confirmar /healthz com storage=postgres.
8. Criar review descartável e confirmar persistência após redeploy.

Restrições:
- Não commitar secrets.
- Não remover o JSON fallback.
- Atualizar README.md e documentação relacionada conforme AGENTS.md.
```

## Referências

- Wasmer app config: https://docs.wasmer.io/edge/configuration/
- Wasmer secrets: https://docs.wasmer.io/edge/learn/secrets/
- Wasmer volumes: https://docs.wasmer.io/edge/learn/volumes/
- Neon pricing: https://neon.com/pricing
- Supabase pricing: https://supabase.com/pricing

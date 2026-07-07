# Neon Postgres Setup

Este guia cria o Postgres externo usado pelo sandbox Wasmer. Não commite a
`DATABASE_URL`; trate a connection string como secret.

## Criar Banco

1. Acesse https://console.neon.tech e crie um projeto no plano gratuito.
2. Escolha uma região próxima do app. Se houver opção no Brasil, prefira; caso contrário,
   use a menor latência disponível.
3. No dashboard do projeto, clique em **Connect**.
4. Copie a connection string em formato `DATABASE_URL`.
5. Garanta que a URL tenha `sslmode=require`. A Neon exige conexões com SSL/TLS.

Exemplo de formato, sem valores reais:

```text
postgresql://USER:PASSWORD@HOST/neondb?sslmode=require&channel_binding=require
```

A Neon mostra conexão pooled por padrão. Para o primeiro smoke test, a pooled costuma ser
suficiente. Se aparecer erro ligado a prepared statements, schema/migração ou pooler,
copie a connection string direta desativando **Connection pooling** no modal.

## Validar Localmente

No terminal, exporte a URL só na sessão atual:

```bash
export STORE_DRIVER=postgres
export DATABASE_URL='postgresql://...'
npm run db:postgres:smoke
npm run wasmer:postgres:check-env
npm run wasmer:postgres:manifest
```

Se houver dados em `data/db.json` que precisam ser preservados:

```bash
npm run db:postgres:migrate-json ./data/db.json
```

Depois suba localmente com Postgres:

```bash
npm start
curl http://localhost:4000/healthz
```

O healthcheck deve retornar `storage: "postgres"`.

## Validar no Runtime Wasmer Local

```bash
wasmer run --net \
  --env STORE_DRIVER=postgres \
  --env DATABASE_URL="$DATABASE_URL" \
  .
```

Em outro terminal:

```bash
curl http://localhost:4000/healthz
```

O objetivo é confirmar que `edgejs-quickjs` consegue abrir conexão TCP/TLS com o Postgres.

Em 2026-07-06, essa validação passou com um Postgres local descartável em Docker e
`DATABASE_URL` apontando para `127.0.0.1:55432` com `sslmode=disable`. Para Neon, mantenha
`sslmode=require`.

Re-validada em 2026-07-07 (Wasmer CLI 7.2.0, `postgres:16` em Docker): a cadeia
completa `smoke` -> `migrate-json` -> app Node `/healthz` -> `wasmer run --net` `/healthz`
retornou `storage: "postgres"`. Pegadinha: sob `wasmer run --net` o app escuta em **IPv6**
(`*:4000`), então `curl http://127.0.0.1:4000/healthz` (IPv4) não conecta. Use
`curl http://localhost:4000/healthz` ou `curl "http://[::1]:4000/healthz"`.

## Configurar Wasmer Remoto

Preferir o dashboard da Wasmer enquanto a CLI de secrets continuar falhando neste app.
Configure:

- `STORE_DRIVER=postgres`
- `DATABASE_URL`
- `SESSION_SECRET`
- `ADMIN_EMAIL`
- `ADMIN_PASSWORD` com 12+ caracteres
- `EMAIL_PROVIDER_URL`, `EMAIL_PROVIDER_TOKEN`, `EMAIL_FROM`, se convites estiverem ativos
- `LLM_*`, se formatação por IA estiver ativa

Se precisar usar o fallback de manifesto local:

```bash
npm run wasmer:postgres:check-env
npm run wasmer:postgres:manifest
wasmer deploy --publish-package --bump --owner seu-usuario --path .wasmer-app.postgres.local.yaml
rm .wasmer-app.postgres.local.yaml
```

Depois valide:

```bash
curl https://apontiq-review-hub.wasmer.app/healthz
```

## Critérios de Aceite

- `npm run db:postgres:smoke` passa.
- `npm run wasmer:postgres:check-env` passa sem imprimir secrets.
- `npm run wasmer:postgres:manifest`, se usado, gera apenas `.wasmer-app.*.yaml`
  gitignored e o arquivo é removido após deploy.
- `wasmer run --net ...` retorna `/healthz` com `storage: "postgres"`.
- App remoto retorna `/healthz` com `storage: "postgres"`.
- Review descartável criado no remoto continua disponível após redeploy.

## Referências

- Neon connection string: https://neon.com/docs/connect/connect-from-any-app
- Neon pricing: https://neon.com/pricing
- Wasmer secrets: https://docs.wasmer.io/edge/learn/secrets/

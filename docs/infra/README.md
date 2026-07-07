# Infraestrutura

Esta pasta registra decisões e procedimentos de operação quando o Apontiq sair do uso
local.

## Tópicos Futuros

- Deploy em Wasmer, VPS, Fly.io, Render ou similar.
- Configuração de `SESSION_SECRET`, `LLM_API_KEY` e demais variáveis.
- Backup e restauração de dados.
- Troca do runtime de `data/db.json` para Postgres no Wasmer ou SQLite em host
  single-node.
- Logs, métricas e alertas.
- Política de retenção de reviews e dados sensíveis.

## Estado Atual

O app roda localmente com Node.js e persiste dados em `data/db.json` por padrão. O código
já suporta `STORE_DRIVER=postgres` com `DATABASE_URL`, mas a Wasmer ainda grava em `/tmp`
até o banco real ser configurado. `app.apontiq.com` só deve ser apontado depois de validar
banco, secrets, criação de review, convite Resend e acesso viewer.

## API JSON

- `api-contracts.md`: contratos de `/api/*`, incluindo sessão, reviews, assignments,
  viewers, magic links, settings e jobs de IA.
- A API JSON usa os mesmos cookies, CSRF e gates de acesso da UI server-rendered.

## Domínio e Email

- `domain-email-resend-setup.md`: passo a passo para comprar domínio, configurar DNS,
  verificar `apontiq.com` no Resend e preencher `EMAIL_PROVIDER_*`.

## Hospedagem

- `wasmer-hosting-spike.md`: runbook do sandbox Wasmer, incluindo CLI, manifesto,
  secrets, teste local com `--net`, `health_checks`, regiões com volume bloqueadas e
  condições para uso com domínio customizado.
- `postgres-wasmer-plan.md`: plano operacional para validar Postgres externo no sandbox
  Wasmer, com comandos, critérios de aceite e prompt de continuação.
- `neon-postgres-setup.md`: guia para criar o Postgres gratuito, copiar `DATABASE_URL`,
  rodar smoke test e configurar secrets no Wasmer.

## Monorepo

- `monorepo-incremental-plan.md`: gates e sequência para sair de `src/` para `apps/*` e
  `packages/*` sem criar workspace vazio nem mover código antes de haver ganho real.

## Persistência

- `postgres-wasmer-plan.md`: caminho recomendado para tirar o Wasmer de `/tmp`.
- `neon-postgres-setup.md`: runbook prático para provisionar e validar o banco.
- `postgres-schema.sql`: schema relacional usado pelo adapter Postgres.
- `npm run wasmer:postgres:check-env`: comando para validar envs locais antes de ativar
  Postgres no Wasmer remoto, sem imprimir secrets.
- `npm run wasmer:postgres:manifest`: gera manifesto local `.wasmer-app.*.yaml`
  gitignored para fallback quando dashboard/CLI de secrets não forem viáveis.
- `sqlite-schema.sql`: schema inicial para `users`, `reviews`, `assignments`,
  `finding_states`, `finding_status_events`, `magic_links` e metadados.
- `sqlite-migration.md`: roteiro idempotente para migrar o JSON quando a troca de store
  for realmente necessária em host local/single-node.

O runtime padrão continua sendo o JSON store. Use `STORE_DRIVER=postgres` apenas com
`DATABASE_URL` configurada.

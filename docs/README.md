# Apontiq Docs

Esta pasta organiza a evolução do Apontiq além do README principal.

## Estrutura

- `product/roadmap.md`: visão de produto, fases e direção.
- `product/next-actions.md`: backlog priorizado e candidatos a próximos `/goal`.
- `product/technical-debt-roadmap.md`: evolução arquitetural, débitos técnicos e direção
  monorepo.
- `agent-handoff.md`: resumo de continuidade para outro agente ou pessoa assumir o
  projeto sem depender do histórico da conversa.
- `features/`: specs de features, fluxos e decisões de produto.
- `features/TEMPLATE.md`: modelo para novas specs de feature.
- `adr/`: Architecture Decision Records para decisões técnicas relevantes.
- `adr/TEMPLATE.md`: modelo para novas ADRs.
- `infra/`: notas de deploy, operação, segurança e infraestrutura futura.
- `infra/api-contracts.md`: contratos da API JSON paralela à UI atual.
- `infra/monorepo-incremental-plan.md`: gates e sequência para a reorganização futura em
  monorepo.
- `infra/domain-email-resend-setup.md`: domínio `apontiq.com`, DNS e Resend.
- `infra/wasmer-hosting-spike.md`: runbook do sandbox gratuito na Wasmer e limites de
  persistência do JSON store atual.
- `infra/postgres-wasmer-plan.md`: plano para substituir `/tmp` no Wasmer por Postgres
  externo gerenciado.
- `infra/neon-postgres-setup.md`: passo a passo para criar o banco gratuito, obter
  `DATABASE_URL`, validar localmente e configurar Wasmer.
- `infra/postgres-schema.sql`: schema Postgres implementado para o adapter relacional.
- `infra/sqlite-schema.sql`: schema inicial planejado para SQLite.
- `infra/sqlite-migration.md`: roteiro idempotente para migrar `data/db.json`.

## ADRs Atuais

- `adr/2026-07-04-json-file-store.md`: uso de `data/db.json` na fase manual.
- `adr/2026-07-04-sqlite-before-postgres.md`: caminho de evolução para banco.
- `adr/2026-07-04-monorepo-nestjs-react-direction.md`: direção para monorepo com NestJS e React/Vite.
- `adr/2026-07-04-login-viewer-access-policy.md`: acesso por login e atribuição.
- `adr/2026-07-04-finding-status-json-store.md`: status por finding no JSON store.
- `adr/2026-07-04-finding-status-history-json-store.md`: histórico simples de status.
- `adr/2026-07-04-viewer-magic-links.md`: magic links controlados para viewers.
- `adr/2026-07-04-sqlite-migration-contract.md`: contrato inicial da migração SQLite.
- `adr/2026-07-06-public-domain-and-resend.md`: nome público, domínio e Resend.
- `adr/2026-07-06-wasmer-hosting-spike.md`: Wasmer aceita como teste efêmero e rejeitada
  para reviews definitivos no runtime JSON atual.
- `adr/2026-07-06-postgres-for-wasmer-persistence.md`: Postgres externo aceito como
  persistência do sandbox Wasmer; validado local e remotamente (Neon) em 2026-07-07.

## Como Usar

Antes de um `/goal` de implementação relevante, registre ou atualize a spec em `features/`
e, se houver decisão técnica duradoura, crie uma ADR em `adr/`. Ao concluir a mudança,
atualize `README.md` e, se a experiência dentro do app mudar, atualize também `docsPage`
em `src/views.js`.

Se outro agente ou pessoa assumir o trabalho, comece por `agent-handoff.md` para entender
estado atual, validações já feitas, pendências e próximo ciclo recomendado.

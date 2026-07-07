# ADR: Contrato Inicial de Migração Para SQLite

- Status: Aceita
- Data: 2026-07-04

## Contexto

A ADR `2026-07-04-sqlite-before-postgres.md` definiu SQLite como próximo banco antes de
Postgres, mas ainda faltava um contrato concreto para migrar o JSON atual com segurança.
O app já possui entidades além de reviews: assignments, estados por finding, histórico e
magic links.

## Decisão

Registrar o schema inicial em `docs/infra/sqlite-schema.sql` e o roteiro idempotente em
`docs/infra/sqlite-migration.md`. O runtime continua usando `data/db.json` até existir
necessidade operacional clara.

O schema normaliza `users`, `reviews`, `assignments`, `finding_states`,
`finding_status_events` e `magic_links`. O conteúdo estruturado completo do review fica em
`reviews.data_json` para preservar o contrato atual; estados e eventos ficam separados
para consultas futuras.

## Alternativas Consideradas

- Migrar runtime agora: rejeitado porque adiciona dependência e risco antes de haver dor
  operacional real.
- Guardar todos os campos em um único JSON por review: rejeitado porque dificulta filtros,
  auditoria e histórico.
- Pular para Postgres: rejeitado pela ADR anterior; ainda é cedo para essa operação.

## Consequências

- Positivas: existe contrato testável antes da troca de store; a migração pode ser
  revisada sem tocar produção local.
- Negativas: ainda haverá duplicação entre schema planejado e store JSON até a migração
  real.
- Riscos ou pontos de revisão: manter o schema alinhado quando novas entidades forem
  adicionadas ao JSON.

## Revisão

Reavaliar antes de implementar o driver SQLite em `src/store.js` ou se aparecer requisito
de múltiplos admins simultâneos, backups automáticos ou deploy hospedado.

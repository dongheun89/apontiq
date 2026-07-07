# ADR: Evoluir Para SQLite Antes de Postgres

- Status: Parcialmente substituída para hospedagem Wasmer; mantida para local/single-node
- Data: 2026-07-04

## Revisão de 2026-07-06

A ADR `2026-07-06-postgres-for-wasmer-persistence.md` prioriza Postgres externo para o
sandbox Wasmer, porque o app publicado usa `/tmp` efêmero e o deploy com volume falhou
nas regiões testadas. Esta ADR continua válida para uso local, VPS pequena ou host
single-node com disco persistente.

## Contexto

O store JSON é suficiente para o fluxo manual inicial, mas algumas necessidades previstas
pedem banco: histórico de status, auditoria, busca por atributos, migrações e operação
mais segura fora do uso local. Ainda não há exigência clara de multi-tenant pesado,
replicação ou alta concorrência.

## Decisão

Quando `data/db.json` deixar de ser suficiente em ambiente local, VPS pequena ou host
single-node com disco persistente, migrar primeiro para SQLite. Para o sandbox Wasmer, a
decisão posterior de 2026-07-06 prioriza Postgres externo porque o store atual fica em
`/tmp` e o volume persistente não ficou disponível no spike.

Postgres segue como opção natural para produto hospedado com múltiplas organizações, alta
concorrência, observabilidade operacional e necessidades administradas de backup/restore;
no Wasmer, ele também passa a ser a opção pragmática para sair do estado efêmero.

O desenho futuro deve preservar entidades já existentes: `users`, `reviews`,
`assignments`, `settings/meta`, `magic_links` e tabelas separadas como
`finding_states` e `finding_status_events`.

O contrato inicial foi detalhado depois em `2026-07-04-sqlite-migration-contract.md`,
com schema em `docs/infra/sqlite-schema.sql` e roteiro em
`docs/infra/sqlite-migration.md`.

## Alternativas Consideradas

- Pular direto para Postgres: reduz uma migração futura, mas aumenta custo operacional e
  complexidade cedo demais.
- Permanecer indefinidamente no JSON: simples, mas limita auditoria, consultas e evolução
  do modelo.
- Usar banco embutido alternativo: só vale se resolver um problema claro melhor que
  SQLite, o que ainda não apareceu.

## Consequências

- Positivas: SQLite mantém distribuição simples, melhora consistência, permite migrações
  e prepara o modelo relacional.
- Negativas: ainda não resolve operação multi-instância nem colaboração concorrente em
  escala.
- Riscos ou pontos de revisão: desenhar migração idempotente do JSON e manter backup antes
  de qualquer conversão.

## Revisão

Reavaliar quando o produto exigir hospedagem multi-tenant, integrações com GitHub/GitLab
em volume, múltiplos admins simultâneos ou backups/restore gerenciados.

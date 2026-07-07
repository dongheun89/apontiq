# Migração JSON Para SQLite

## Objetivo

Preparar a troca futura de `data/db.json` por SQLite sem mudar o runtime agora. A
migração deve ser repetível, preservar IDs existentes e nunca transformar reviews em
conteúdo público.

## Arquivos

- `docs/infra/sqlite-schema.sql`: schema inicial versionado.
- `data/db.json`: fonte de verdade atual.
- `data/apontiq.sqlite`: destino sugerido para a primeira execução futura.

## Regras de Idempotência

1. Fazer backup de `data/db.json` antes de qualquer escrita.
2. Abrir transação e aplicar `sqlite-schema.sql`.
3. Usar os IDs existentes como chaves primárias.
4. Usar `INSERT ... ON CONFLICT ... DO UPDATE` para entidades principais.
5. Usar `UNIQUE (review_id, user_id)` em `assignments` para evitar duplicidade.
6. Reexecutar a migração deve produzir os mesmos registros, sem duplicar eventos ou links.
7. Só trocar o runtime para SQLite depois de comparar contagens e fazer leitura manual.

## Mapeamento

| JSON | SQLite | Observação |
|---|---|---|
| `meta.secret` | `app_meta(key='secret')` | Valor em JSON string. |
| `meta.settings` | `app_meta(key='settings')` | Mantém objeto para evolução simples. |
| `users[]` | `users` | Preserva `passwordHash`; não recalcula senha. |
| `reviews[]` | `reviews` | `data` vira `data_json`; HTML legado fica em `body_html`. |
| `reviews[].findingStates` | `finding_states` | Uma linha por `review_id` + `finding_id`. |
| `reviews[].findingStatusHistory` | `finding_status_events` | `from/to` viram `previous_status/next_status`. |
| `reviews[].findingComments` | `finding_comments` | Comentários internos por finding, com autor e data. |
| `assignments[]` | `assignments` | Mantém acesso por atribuição. |
| `magicLinks[]` | `magic_links` | Migra apenas `tokenHash`; token cru nunca existe no destino. |

## Pseudofluxo

```text
read data/db.json
begin transaction
apply sqlite-schema.sql
upsert app_meta(secret, settings)
upsert users by id
upsert reviews by id
upsert assignments by id, also protected by (review_id, user_id)
upsert finding_states by (review_id, finding_id)
upsert finding_status_events by id
upsert finding_comments by id
upsert magic_links by id
insert schema_migrations version if missing
commit
compare counts with JSON source
```

## Verificações Pós-Migração

- Admin consegue listar todos os reviews.
- Viewer atribuído acessa o review; viewer não atribuído recebe `403`.
- Status e histórico aparecem em um review estruturado.
- Comentários por finding aparecem apenas para usuários com acesso ao review.
- Magic links usados, expirados e revogados mantêm seus estados.
- `magic_links` não contém coluna ou valor de token cru.

## Fora de Escopo

- Trocar `src/store.js` para SQLite.
- Adicionar dependência de driver SQLite.
- Migração automática no boot.
- Multi-tenant, backups gerenciados e operação multi-instância.

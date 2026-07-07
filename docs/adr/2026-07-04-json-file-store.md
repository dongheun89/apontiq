# ADR: Usar JSON File Store na Fase Manual

- Status: Aceita
- Data: 2026-07-04

## Contexto

O Apontiq nasceu como ferramenta auto-hospedada e local para compartilhar reviews
longos sem poluir PRs. O produto ainda tem poucos usuários, baixo volume de escrita e
precisa priorizar fricção baixa de instalação, inspeção e backup.

## Decisão

Manter `data/db.json` como store primário nesta fase. O arquivo guarda `users`,
`reviews`, `assignments` e `meta`, com escrita atômica por arquivo temporário e `rename`.
Estado derivado do trabalho em reviews, como `findingStates` e `findingStatusHistory`,
deve ficar separado do conteúdo original do review, mas ainda dentro do objeto `review`
enquanto o store for JSON.

## Alternativas Consideradas

- SQLite desde já: oferece consultas, transações e migrações, mas adiciona complexidade
  antes de haver volume ou operação que justifique.
- Postgres desde já: adequado para multi-tenant e operação distribuída, mas pesado para o
  uso local inicial.
- Arquivos separados por entidade: facilita leitura manual parcial, mas aumenta risco de
  inconsistência sem transações.

## Consequências

- Positivas: instalação simples, backup trivial, debug por inspeção direta e nenhuma
  dependência de banco.
- Negativas: concorrência limitada, sem consultas eficientes, sem migrações formais e
  risco maior se o arquivo crescer muito.
- Riscos ou pontos de revisão: adicionar testes para rotas críticas e evitar writes
  paralelos complexos enquanto o store for arquivo único.

## Revisão

Reavaliar quando houver uso por múltiplos admins, necessidade de auditoria, volume alto de
reviews, deploy permanente ou qualquer requisito de consulta cruzada que torne o JSON
limitante.

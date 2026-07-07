# Feature: Histórico Simples de Status

## Problema

O Apontiq mostra o status atual de cada finding, mas não registra quando esse estado
mudou. Isso dificulta entender progresso e contexto sem perguntar fora da ferramenta.

## Objetivo

Registrar cada alteração real de status feita por admin e mostrar uma atividade recente
simples no review, sem criar comentários, discussão ou notificações.

## Escopo

- Incluído: histórico para reviews estruturados; eventos com `findingId`, status anterior,
  status novo, admin responsável e timestamp; visualização em modo leitura para admin e
  viewer; teste automatizado.
- Fora de escopo: comentários por finding, discussão, notificações, histórico em reviews
  HTML legados, edição/apagamento de eventos e auditoria completa.

## Fluxo

1. Admin abre um review estruturado.
2. Admin altera o status de um finding.
3. Sistema salva o status atual e adiciona um evento ao histórico.
4. Admins e viewers veem a atividade recente daquele finding em modo leitura.
5. Reenviar o mesmo status não cria novo evento.

## Interface e Dados

- Persistência: `review.findingStatusHistory[]`.
- Evento: `id`, `findingId`, `from`, `to`, `userId`, `userRole`, `createdAt`.
- Status sem estado salvo continua sendo tratado como `open`.
- A renderização mostra no máximo os eventos recentes por finding para manter o relatório
  escaneável.

## Critérios de Aceite

- [x] Alterar status registra evento com status anterior, novo status, admin e timestamp.
- [x] Alterar para o mesmo status não duplica histórico.
- [x] Viewer vê histórico, mas não consegue alterar status.
- [x] Histórico aparece no review estruturado em modo leitura.
- [x] Reviews HTML legados não são alterados.
- [x] README, docs internas e backlog foram atualizados.
- [x] `npm test` cobre persistência e acesso.

# ADR: Persistir Histórico de Status no JSON Store

- Status: Aceita
- Data: 2026-07-04

## Contexto

O Apontiq já persiste o status atual de cada finding em `review.findingStates`. Para
acompanhar progresso, agora precisa registrar mudanças de status sem adicionar comentários,
discussão ou uma camada completa de auditoria. O store atual ainda é `data/db.json`.

## Decisão

Persistir eventos simples em `review.findingStatusHistory`, como array dentro do review:

```json
{
  "findingStatusHistory": [
    {
      "id": "uuid",
      "findingId": "finding-1-exemplo",
      "from": "open",
      "to": "resolved",
      "userId": "admin-user-id",
      "userRole": "admin",
      "createdAt": 1783200000000
    }
  ]
}
```

Eventos são append-only nesta fase. Uma alteração para o mesmo status não gera evento.
Findings sem estado salvo são tratados como `open`, então a primeira mudança registra
`from: "open"`.

## Alternativas Consideradas

- Guardar histórico dentro de `findingStates`: rejeitado porque mistura estado atual com
  log de eventos.
- Criar coleção global no JSON: rejeitado por aumentar complexidade e dificultar leitura
  manual enquanto o store ainda é arquivo único.
- Implementar auditoria completa agora: rejeitado porque o objetivo é apenas contexto de
  acompanhamento, sem comentários ou trilha regulatória.

## Consequências

- Positivas: simples de migrar futuramente para `finding_status_events`, mantém o review
  original intacto e permite exibir atividade recente sem consultas globais.
- Negativas: eventos podem ficar órfãos se o `findingId` mudar por edição de título/ordem.
- Riscos ou pontos de revisão: limitar renderização a eventos recentes para evitar
  relatórios longos; revisar IDs explícitos por finding antes de auditoria mais forte.

## Revisão

Reavaliar quando houver SQLite/Postgres, comentários por finding, múltiplos admins ou
necessidade de auditoria completa.

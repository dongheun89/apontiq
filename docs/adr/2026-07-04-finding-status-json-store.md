# ADR: Persistir Status por Finding no JSON Store

- Status: Aceita
- Data: 2026-07-04

## Contexto

O Apontiq precisa acompanhar o estado de cada finding sem alterar o conteúdo original
do review estruturado. O app ainda usa `data/db.json` como store e não possui migração,
banco relacional ou tabela própria para estados.

## Decisão

Persistir o estado atual de cada finding em `review.findingStates`, separado de
`review.data`. O objeto usa o `findingId` determinístico como chave e o status como valor:

```json
{
  "findingStates": {
    "finding-1-n-1-ao-listar-assinaturas": "resolved"
  }
}
```

Status aceitos: `open`, `resolved`, `ignored`, `discussing`. Findings sem entrada salva
devem ser tratados como `open`.

## Alternativas Consideradas

- Embutir status dentro de `review.data.findings[]`: rejeitado porque mistura estado de
  acompanhamento com o conteúdo original importado/gerado.
- Criar coleção global `findingStates`: rejeitado por aumentar complexidade do JSON store
  antes de haver necessidade de consultas globais.
- Migrar agora para SQLite/Postgres: rejeitado por ser maior que a necessidade desta
  feature.

## Consequências

- Positivas: implementação simples, mantém o review original intacto, facilita migração
  futura para tabela `finding_states`.
- Negativas: se título/ordem do finding mudar, o `findingId` também muda e estados antigos
  podem ficar órfãos.
- Riscos ou pontos de revisão: quando houver edição frequente de findings ou necessidade
  de auditoria, revisar o identificador e considerar IDs estáveis no contrato do review.

## Revisão

Reavaliar quando o store migrar para SQLite/Postgres, quando houver histórico/auditoria ou
quando findings passarem a ter IDs explícitos no contrato estruturado.

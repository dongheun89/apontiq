# Feature: Status por Finding

## Problema

O Apontiq já permite compartilhar reviews completos e links diretos para findings, mas
não mostra quais achados ainda estão abertos, resolvidos, ignorados ou em discussão. O
admin precisa acompanhar isso fora da ferramenta.

## Objetivo

Permitir que admins atualizem o status de cada finding em reviews estruturados, enquanto
viewers visualizam o status e usam filtros para acompanhar o progresso.

## Escopo

- Incluído: status `open`, `resolved`, `ignored`, `discussing`; persistência em
  `review.findingStates`; edição por admin; visualização por viewer; filtros por status.
- Fora de escopo nesta primeira entrega: comentários por finding, histórico/auditoria,
  notificações, status em reviews HTML legados e integração com GitHub/GitLab. O histórico
  simples foi tratado depois em `docs/features/finding-status-history.md`.

## Fluxo

1. Admin abre um review estruturado.
2. Cada finding mostra status atual; padrão é `Aberto`.
3. Admin altera o status em um seletor dentro do review.
4. A página pai salva a alteração via rota autenticada.
5. Viewers abrem o mesmo review e veem o status, sem controle de edição.
6. Admins e viewers filtram findings por status.

## Interface e Dados

- Rota nova: `POST /reviews/:id/findings/:findingId/status`.
- Acesso: admin.
- Corpo: `status` e `_csrf`.
- Persistência: `review.findingStates[findingId] = status`.
- IDs: os mesmos permalinks `finding-<posição>-<titulo-normalizado>`.

## Critérios de Aceite

- [x] Status padrão é `Aberto` para findings sem estado salvo.
- [x] Admin consegue alterar status dentro do review.
- [x] Viewer vê o status, mas não vê seletor de edição.
- [x] Status persiste no store ativo separado do conteúdo do review.
- [x] Filtro por status funciona junto com busca e severidade.
- [x] Reviews HTML legados não são alterados.
- [x] README, docs internas e ADR foram atualizados.

## Notas Técnicas

O iframe do review é sandboxed sem `allow-same-origin`; por isso, alterações de status
devem usar `postMessage` para a página pai, e a página pai faz o `POST` autenticado com
CSRF. A rota `/raw` isolada renderiza status em modo leitura; o seletor só aparece quando
o HTML está embutido pela página `/reviews/:id`. Não adicionar comentários ou auditoria
completa nesta versão.

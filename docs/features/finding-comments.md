# Feature: Comentários por Finding

## Problema

Hoje o Apontiq permite acompanhar status por finding, mas a conversa ainda precisa
voltar para comentários longos no PR ou outro canal. Isso espalha contexto e dificulta
acompanhar decisões por achado.

## Objetivo

Permitir uma discussão curta e interna em cada finding, mantendo o review completo como
fonte de contexto e sem sincronização externa nesta fase.

## Escopo

- Incluído: listar comentários por finding; admin e viewers atribuídos podem comentar;
  comentários ficam presos ao review/finding; API JSON equivalente; renderização segura.
- Fora de escopo: edição/exclusão de comentário, threads aninhadas, menções, anexos,
  notificações e sincronização com GitHub/GitLab.

## Fluxo

1. Usuário abre um review estruturado ao qual tem acesso.
2. Cada finding mostra comentários existentes.
3. Usuário escreve um comentário curto e envia.
4. Sistema valida acesso, finding e conteúdo, persiste o comentário e atualiza o bloco na tela.

## Interface e Dados

- Rotas HTML/AJAX: `POST /reviews/:id/findings/:findingId/comments`.
- API JSON: `GET /api/reviews/:id/comments` e
  `POST /api/reviews/:id/findings/:findingId/comments`.
- Dados no review: `findingComments[]` com `id`, `findingId`, `body`, `userId`,
  `userRole`, `userEmail` e `createdAt`.
- Comentários são texto puro escapado na renderização.

## Critérios de Aceite

- [x] Admin e viewer atribuído conseguem comentar em finding válido.
- [x] Viewer não atribuído não consegue comentar nem ler review.
- [x] Comentário vazio ou longo demais é recusado.
- [x] Comentários aparecem no review estruturado e na API JSON.
- [x] README e docs internas foram atualizados.
- [x] `npm test` cobre use case, API e fluxo server-rendered.

## Notas Técnicas

Comentários são internos nesta fase. A decisão sobre sincronizar com GitHub/GitLab deve
ser tomada em uma spec separada, com mapeamento claro de identidade e permissões.

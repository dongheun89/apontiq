# Feature: Magic Link para Viewer

## Problema

Viewers precisam receber email e senha inicial antes de abrir um review. Isso cria fricção
para compartilhar revisões com colegas, especialmente quando o objetivo é só facilitar a
leitura de um review atribuído.

## Objetivo

Permitir que o admin gere um magic link para um viewer existente. Ao abrir o link, o viewer
é autenticado e continua vendo apenas os reviews atribuídos a ele.

## Escopo

- Incluído: gerar link por viewer; token aleatório; expiração; revogação; consumo
  controlado; manter login/senha existente; testes automatizados.
- Fora de escopo desta primeira fase: criação automática de viewer por convite, links
  públicos de review, SSO e magic links multiuso sem expiração. Envio por email foi
  adicionado depois em `docs/features/email-invitations.md`.

## Fluxo

1. Admin acessa o painel e clica em `Gerar magic link` para um viewer.
2. Sistema mostra o link uma única vez para cópia manual.
3. Viewer abre o link antes de expirar e recebe uma sessão normal.
4. Viewer cai na home dele e vê apenas reviews já atribuídos.
5. Admin pode revogar links ativos antes do uso.

## Interface e Dados

- Persistência: `magicLinks[]` no JSON store ou tabela `magic_links` no Postgres.
- Registro: `id`, `userId`, `tokenHash`, `createdBy`, `createdAt`, `expiresAt`,
  `usedAt`, `revokedAt`, `revokedBy`.
- O token cru só aparece no momento da criação; o store guarda apenas hash.
- Links são de uso único nesta fase.

## Critérios de Aceite

- [x] Admin gera magic link para viewer existente.
- [x] Token cru não é persistido no store ativo.
- [x] Link expira e pode ser revogado.
- [x] Abrir link válido autentica o viewer.
- [x] Link não concede acesso a reviews não atribuídos ao viewer.
- [x] Login/senha existentes continuam funcionando.
- [x] Envio por email ficou fora da primeira fase e foi tratado em feature posterior.
- [x] README, docs internas e backlog foram atualizados.
- [x] `npm test` cobre geração, consumo, expiração e revogação.

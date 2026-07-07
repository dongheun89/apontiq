# Feature: Preparação de Internacionalização

## Problema

O produto nasceu em português, mas o Apontiq pode ser usado por times com pessoas que
preferem inglês. Antes de escalar aquisição, precisamos evitar que novos textos
user-facing fiquem espalhados em templates e use cases sem uma estratégia de idioma.

## Objetivo

Criar a base de i18n com `pt-BR` como padrão e `en` como próximo idioma suportado,
começando pelos textos que saem do app para fora: convite por email e comentário curto
para PR.

## Escopo

- Incluído: normalização de locale, dicionário inicial, interpolação simples,
  `APP_LOCALE`, comentário PR localizado e convite por email localizado.
- Fora de escopo: seletor de idioma na UI, preferência por usuário/workspace, tradução
  completa de todas as telas, tradução automática do conteúdo dos reviews e pacotes de
  i18n externos.

## Fluxo

1. Operador define `APP_LOCALE=pt-BR` ou `APP_LOCALE=en`.
2. Sistema normaliza o valor para um locale suportado.
3. Comentários de PR e convites por email usam textos do dicionário.
4. Conteúdo do review, títulos e findings continuam no idioma enviado pelo usuário.

## Interface e Dados

- Configuração nova: `APP_LOCALE`.
- Dados novos: nenhum.
- Módulo novo: `src/i18n.js`.
- Saídas afetadas: `GET /reviews/:id/pr-comment`, `GET /api/reviews/:id/pr-comment` e
  convites de magic link por email.

## Critérios de Aceite

- [x] `pt-BR` segue sendo o comportamento padrão.
- [x] `APP_LOCALE=en` altera textos de sistema em email e comentário PR.
- [x] Conteúdo do review não é traduzido automaticamente.
- [x] README, docs internas e roadmap foram atualizados.
- [x] Testes cobrem normalização, fallback e saídas localizadas.

## Notas Técnicas

Não adicionar dependência de i18n nesta fase. A API deve ser pequena o suficiente para
ser movida para um pacote compartilhado no futuro, quando houver `apps/api` e `apps/web`.

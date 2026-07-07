# Feature: Entrega de Review via Comentário no PR

## Problema

Reviews gerados por IA costumam ficar longos para comentário de PR e ruins de enviar como
arquivo `.md`. O time precisa de uma forma curta de sinalizar o resultado no PR e manter o
conteúdo completo em um local legível e controlado.

## Objetivo

Permitir que o admin copie um comentário curto em Markdown com resumo, principais achados
e link para o review completo no Apontiq.

## Estado Atual

Implementado:

- Botão `Comentário PR` no painel e na tela do review.
- Rota `GET /reviews/:id/pr-comment` com `text/plain`.
- Comentário para reviews estruturados com veredito, repo/PR, resumo, contagem por
  severidade, até 5 achados principais e link absoluto.
- Rótulos de sistema localizados por `APP_LOCALE` (`pt-BR` ou `en`), sem traduzir conteúdo
  do review.
- Comentário mínimo para reviews HTML.
- Mesmo controle de acesso de `/reviews/:id`.

## Fluxo

1. Admin cria ou edita um review.
2. Admin atribui viewers.
3. Admin clica em `Comentário PR`.
4. Sistema copia um Markdown curto para a área de transferência.
5. Admin cola o comentário no PR.
6. Colega abre o link e faz login para ler o review completo.

## Fora de Escopo

- Postar automaticamente no GitHub/GitLab.
- Link público sem login.
- Incluir status por finding no comentário curto; o status é acompanhado no review completo.
- Comentários inline por arquivo/linha.

## Critérios de Aceite

- [x] Comentário estruturado inclui top findings ordenados por severidade.
- [x] Link absoluto respeita host/proxy usado no acesso.
- [x] Viewer não atribuído não consegue acessar a rota.
- [x] Review HTML gera comentário mínimo.
- [x] `APP_LOCALE=en` localiza rótulos do comentário sem traduzir título/resumo/achados.
- [x] README e docs embutidas foram atualizadas.

## Próximos Refinamentos

- Permitir configurar limite de achados no comentário.
- Avaliar integração por token manual antes de GitHub App.

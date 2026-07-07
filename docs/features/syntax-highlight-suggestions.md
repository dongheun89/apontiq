# Feature: Syntax Highlight nas Sugestões

## Problema

Sugestões de código em reviews estruturados já aparecem em blocos legíveis, mas trechos
maiores ficam difíceis de escanear sem realce básico de sintaxe.

## Objetivo

Realçar visualmente sugestões de código com base em `suggestion.language`, preservando o
contrato atual, a sanitização e o comportamento seguro para linguagens desconhecidas.

## Escopo

- Incluído: realce simples para linguagens comuns; fallback escapado para linguagem
  desconhecida; CSS no relatório; testes automatizados.
- Fora de escopo: editor de código, execução de código, mudança no formato estruturado,
  highlight perfeito para todas as linguagens e dependências com build step.

## Abordagem

- Criar highlighter local e pequeno em `src/syntax-highlight.js`.
- Escapar todo texto antes de inserir HTML.
- Gerar apenas `<span>` com classes controladas pelo app.
- Aplicar o highlighter apenas em `suggestion.before`, `suggestion.after` e
  `suggestion.code`.

## Critérios de Aceite

- [x] Sugestões com linguagem reconhecida recebem spans de highlight.
- [x] Linguagens desconhecidas continuam renderizando texto escapado, sem spans.
- [x] HTML malicioso em sugestões é escapado.
- [x] O contrato do review estruturado não muda.
- [x] README, docs internas e backlog foram atualizados.
- [x] `npm test` cobre highlighter e renderização.

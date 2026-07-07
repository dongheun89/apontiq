# Feature: Filtros por Categoria e Arquivo

## Problema

Reviews estruturados maiores já têm busca, severidade e status, mas ainda exigem varrer
a lista inteira quando o revisor quer focar em uma categoria ou em um arquivo específico.

## Objetivo

Permitir que admins e viewers filtrem findings por `category` e `file`, combinando esses
filtros com busca, severidade e status sem mudar o formato do review.

## Escopo

- Incluído: chips por categoria, seletor por arquivo, contagens por opção e combinação
  com filtros existentes.
- Fora de escopo: filtros em reviews HTML legados, persistência de preferências,
  parâmetros de filtro na URL e agrupamento visual por diretório.

## Fluxo

1. Usuário abre um review estruturado.
2. A toolbar mostra categorias presentes e arquivos presentes no review.
3. Usuário seleciona uma categoria, um arquivo ou ambos.
4. O relatório exibe apenas findings que atendem todos os filtros ativos.
5. Permalinks continuam apontando para os mesmos `findingId`.

## Interface e Dados

- Dados usados: `findings[].category` e `findings[].file`, já existentes no contrato.
- Persistência: nenhuma alteração em `data/db.json`.
- IDs: mantém `finding-<posição>-<titulo-normalizado>`.
- Arquivos usam seletor para evitar uma barra de filtros longa em reviews grandes.

## Critérios de Aceite

- [x] Categoria filtra junto com busca, severidade e status.
- [x] Arquivo filtra junto com busca, severidade e status.
- [x] Contagens de status continuam funcionando após mudança de status.
- [x] Permalinks e botão `Copiar link` não mudam.
- [x] Reviews HTML legados não são alterados.
- [x] README, docs internas e backlog foram atualizados.
- [x] `npm test` cobre a renderização dos novos filtros.

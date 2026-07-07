# Feature: Visões Agregadas de Acompanhamento

## Problema

Reviews estruturados já têm filtros e status por finding, mas o admin ainda precisa
inferir o progresso olhando chips e itens individuais. Em reviews maiores, falta uma
leitura rápida de volume pendente por status, severidade, categoria e arquivo.

## Objetivo

Mostrar um resumo agregado no review estruturado para responder rapidamente: quantos
findings existem, quantos seguem abertos/em discussão, quais severidades dominam e onde
o trabalho está concentrado.

## Escopo

- Incluído: bloco de acompanhamento no review estruturado; contagens por status,
  severidade, categoria e arquivo; uso de `findings[]`, `findingStates`,
  `category` e `file` já existentes.
- Fora de escopo: gráficos interativos, dashboard separado no painel admin, métricas
  históricas, filtros persistidos e exportação.

## Fluxo

1. Usuário abre um review estruturado.
2. Sistema calcula agregados a partir dos findings e status atuais.
3. Usuário vê resumo antes dos filtros e pode decidir onde focar.
4. Ao alterar status, a lista e os filtros continuam refletindo o estado atual após salvar.

## Interface e Dados

- Telas/rotas afetadas: `/reviews/:id/raw` para reviews estruturados, renderizado dentro
  do iframe do review.
- Dados novos: nenhum.
- Dados usados: `findings[].severity`, `findings[].category`, `findings[].file` e
  `review.findingStates`.
- Estados: categorias e arquivos sem valor são omitidos; contagens vazias aparecem como
  `0` onde fizer sentido para status/severidade.

## Critérios de Aceite

- [x] Review estruturado mostra resumo agregado por status, severidade, categoria e arquivo.
- [x] Agregados reutilizam dados existentes, sem nova persistência.
- [x] Reviews sem categoria ou arquivo continuam renderizando sem erro.
- [x] README e docs internas foram atualizados.
- [x] Testes cobrem cálculo de agregados e renderização.

## Notas Técnicas

A primeira versão deve ser server-rendered junto com `renderReviewDoc`, sem dependências
novas. Se o painel admin ganhar dashboard global depois, reaproveitar o cálculo de domínio
em vez de duplicar lógica na view.

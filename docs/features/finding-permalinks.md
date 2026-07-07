# Feature: Permalinks por Finding

## Problema

O comentário do PR aponta para o review completo, mas discussões sobre um achado
específico ainda exigem que a pessoa procure manualmente pelo finding dentro do relatório.

## Objetivo

Cada finding de um review estruturado deve ter uma âncora estável e um botão para copiar
um link direto para aquele finding, usando a página normal do review.

## Escopo

- Incluído: IDs determinísticos por posição e título, hash na URL, botão `Copiar link`
  em cada finding e suporte ao hash na página com iframe.
- Fora de escopo: reviews HTML legados, mudança no modelo de dados, status por finding,
  comentários inline e integração com GitHub/GitLab.

## Fluxo

1. Usuário abre um review estruturado.
2. Cada finding exibe um botão `Copiar link`.
3. Usuário copia o permalink de um finding.
4. O link usa o formato `/reviews/:id#finding-N-slug-do-titulo`.
5. Ao abrir o link, a página carrega o iframe em `/reviews/:id/raw#finding-N-slug-do-titulo`.
6. Filtros e busca continuam funcionando normalmente.

## Interface e Dados

- Tela afetada: HTML renderizado para reviews estruturados.
- ID do finding: `finding-<posição>-<titulo-normalizado>`.
- Dados novos no servidor: nenhum.
- Modelo de dados: sem alterações.

## Critérios de Aceite

- [x] Cada finding estruturado tem `id` determinístico por posição e título.
- [x] Cada finding tem botão `Copiar link`.
- [x] O link copiado aponta para `/reviews/:id#finding...`, não para `/raw`.
- [x] Abrir `/reviews/:id#finding...` repassa o hash para o iframe.
- [x] Filtros e busca continuam escondendo/exibindo findings corretamente.
- [x] Reviews HTML legados não são alterados.
- [x] README e documentação embutida foram atualizados.

## Notas Técnicas

O HTML do review roda dentro de iframe sandbox sem `allow-same-origin`, então o documento
renderizado deve derivar a URL pública substituindo `/raw` por `/reviews/:id` a partir de
`location.href`. A página pai deve repassar `window.location.hash` para o `src` do iframe.

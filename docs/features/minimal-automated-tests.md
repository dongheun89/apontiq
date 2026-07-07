# Feature: Testes Automatizados Mínimos

## Problema

O Apontiq já tem fluxos críticos de parsing, compartilhamento, permissões e status por
finding, mas ainda dependia de validação manual. Isso aumenta o risco de regressão em
mudanças pequenas.

## Objetivo

Adicionar uma base mínima de testes com `node:test`, sem novas dependências, cobrindo os
contratos que mais quebrariam o uso real.

## Escopo

- Incluído: script `npm test`; parser Markdown/JSON; validação de erros; comentário PR;
  gates principais de acesso; alteração/persistência de status por finding.
- Fora de escopo: Playwright/E2E completo, cobertura total, refatoração grande do
  servidor, migração de store e dependências extras.

## Abordagem

- Unit tests importam módulos diretamente.
- Teste de integração sobe `src/server.js` como subprocesso em porta livre.
- Cada execução usa `DATA_FILE` em diretório temporário, sem tocar `data/db.json`.
- O cliente de teste mantém cookies/CSRF manualmente para exercitar as rotas reais.

## Critérios de Aceite

- [x] `npm test` executa todos os testes com `node --test`.
- [x] Parser aceita os fixtures Markdown e JSON em `examples/`.
- [x] Parser retorna erros acionáveis para entrada inválida.
- [x] Comentário PR estruturado e legado são cobertos.
- [x] Admin acessa review; viewer atribuído acessa; viewer não atribuído recebe `403`.
- [x] Admin altera status de finding; viewer recebe `403`; `findingStates` persiste no JSON temporário.
- [x] README e backlog foram atualizados.

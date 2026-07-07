# Roadmap de Débitos Técnicos

Este roadmap orienta a evolução arquitetural do Apontiq. A direção é um monorepo com
`apps/api` em NestJS, `apps/web` em React/Vite e pacotes internos para domínio e casos de
uso. A execução deve ser incremental: primeiro reduzir acoplamento, depois trocar a
estrutura.

## Norte Arquitetural

- Separar frontend e backend sem reescrever tudo de uma vez.
- Mover regras de negócio para módulos testáveis fora de HTTP, HTML e persistência.
- Usar DDD de forma pragmática: linguagem, boundaries, use cases e repositories; evitar
  camadas sem regra real.
- Manter segurança atual: acesso por assignment, magic links sem token cru e iframe
  sandboxed para reviews HTML legados.
- Priorizar Postgres externo para persistência operacional no Wasmer; manter SQLite como
  fallback local/single-node.

## Dívidas Atuais

- `src/server.js` concentra roteamento, autenticação, autorização e montagem de respostas;
  agora usa ports assíncronos, mas ainda mistura HTTP, UI server-rendered e coordenação de
  use cases.
- `src/api-json.js` já isola handlers JSON paralelos, mas ainda está no runtime Node
  stdlib e deve virar controller/adapters quando a API for extraída para NestJS.
- `src/views.js` concentra shell visual, formulários, docs internas e scripts de browser.
- `src/render-review.js` mistura renderização HTML, CSS, JS do relatório e regras de
  status/filtros.
- `src/store.js` segue como adapter JSON/fallback; Postgres já existe em
  `src/infrastructure/postgres-application-ports.js`.
- Testes cobrem fluxos críticos, mas ainda são majoritariamente integração HTTP ou módulos
  utilitários; faltam testes de aplicação/domínio.

## Fase 1 — Boundaries Sem Trocar Stack

Objetivo: criar arquitetura interna explícita mantendo Node stdlib e HTML atual.

- Criar módulos internos para `domain`, `application` e `infrastructure` dentro de `src/`.
- Extrair casos de uso:
  - `CreateReview`
  - `UpdateReview`
  - `AssignViewers`
  - `UpdateFindingStatus`
  - `CreateMagicLink`
  - `ConsumeMagicLink`
  - `FormatReviewWithAI`
- Definir ports de persistência para users, reviews, assignments, finding status, magic
  links e settings.
- Manter `src/store.js` como adapter JSON por trás desses ports.
- Critério de conclusão: rotas chamam use cases; regras principais têm testes unitários
  sem subir servidor.

Progresso:

- [x] Reviews e assignments: criação/edição de review e atribuição de viewers passam por
  use cases em `src/application/` e ports JSON em `src/infrastructure/`.
- [x] Finding status e magic links: alteração de status, consumo, criação e revogação de
  magic links passam por use cases e ports.
- [x] Settings e jobs de IA: leitura/gravação de configurações, validação/formatação e
  controle assíncrono de jobs passam por use cases e ports.

## Fase 2 — Contratos HTTP JSON

Objetivo: preparar separação front/back sem quebrar a UI server-rendered.

- Definir API JSON para login, sessão, reviews, viewers, assignments, status de finding,
  magic links, settings e jobs de IA.
- Criar handlers JSON paralelos às telas atuais, usando os mesmos use cases.
- Documentar contratos em `docs/infra/api-contracts.md` antes de mover frontend.
- Critério de conclusão: fluxo admin/viewer consegue ser exercitado por API JSON em
  testes, enquanto UI atual continua funcionando.

Progresso:

- [x] Contratos documentados em `docs/infra/api-contracts.md`.
- [x] Handlers `/api/*` criados em paralelo à UI atual, reaproveitando use cases/ports.
- [x] Teste de integração exercita sessão, reviews, assignments, status, viewers, magic
  links, settings e jobs de IA pela API JSON.

## Fase 3 — Monorepo

Objetivo: reorganizar o repo para suportar back e front separados.

- Estrutura-alvo:

```text
apps/
  api/     # NestJS API
  web/     # React + Vite
packages/
  domain/
  application/
  shared/
```

- Introduzir workspace npm somente quando houver ao menos um pacote compartilhado real.
- Mover testes por camada: domínio/aplicação em pacotes; integração HTTP em `apps/api`.
- Critério de conclusão: `npm test` continua rodando tudo a partir da raiz.

Progresso:

- [x] Plano incremental criado em `docs/infra/monorepo-incremental-plan.md`.
- [x] ADR de monorepo revisada contra o estado atual de boundaries internos e API JSON.
- [x] Decisão registrada: não criar workspace vazio; mover primeiro apenas pacote
  compartilhado real, começando por domínio puro quando houver consumidor.

## Fase 4 — Backend NestJS

Objetivo: migrar o backend para NestJS mantendo regras fora do framework.

- Criar módulos Nest por boundary: `Reviews`, `Users`, `AccessControl`, `MagicLinks`,
  `AIFormatting` e `Settings`.
- Controllers devem apenas validar entrada, chamar use case e formatar resposta.
- Providers Nest devem injetar ports; domínio não importa Nest.
- Manter adapter JSON no início; trocar para Postgres no Wasmer depois de paridade e
  smoke test do driver.
- Critério de conclusão: as rotas críticas têm testes equivalentes aos testes atuais de
  integração.

## Fase 5 — Frontend React/Vite

Objetivo: substituir páginas server-rendered por app web separado.

- Começar pelo painel admin e viewer home.
- Depois migrar formulário de review, tela de sucesso, settings e magic links.
- Manter o review estruturado renderizado de forma isolada até decidir se vira componente
  React; HTML legado deve continuar em iframe sandboxed.
- Critério de conclusão: web consome API JSON sem depender de templates server-side.

## Fase 6 — Persistência e Operação

Objetivo: deixar o produto pronto para hospedagem real.

- Validar adapter Postgres no Wasmer usando `DATABASE_URL` real e schema relacional.
- Executar migração idempotente de `data/db.json` quando houver banco real.
- Manter o plano SQLite documentado para host local/single-node com disco persistente.
- Adicionar backup/restore documentado, logs estruturados e healthcheck.
- Resolver operação do sandbox Wasmer: Postgres, fluxo completo de convite e domínio
  customizado antes de uso com colegas.

Progresso:

- [x] Healthcheck público `/healthz` e guia de backup inicial para o spike Wasmer.
- [x] Sandbox Wasmer publicado: `edgejs-quickjs` roda o servidor Node atual; teste local
  exige `wasmer run --net .`; URL pública responde `/healthz`.
- [x] Login admin remoto validado com envs da `.env` aplicadas no deploy Wasmer.
- [x] ADR e plano de Postgres externo criados para substituir `/tmp` no Wasmer.
- [x] Adapter Postgres, schema, smoke test, migração JSON -> Postgres e seleção
  `STORE_DRIVER=json|postgres` implementados.
- [x] Postgres local descartável validado com smoke, migração e `wasmer run --net`
  retornando `/healthz` com `storage: "postgres"`.
- [ ] `DATABASE_URL` real ainda precisa ser criada/configurada e validada no Wasmer.
- [ ] Logs estruturados e rotina de restore testada ainda pendentes.

## Próximo Goal Técnico Recomendado

**Validar Postgres real no sandbox Wasmer antes de avançar em monorepo.**

Escopo sugerido:

- Criar banco Postgres gratuito externo e configurar `DATABASE_URL` como secret.
- Rodar `npm run db:postgres:smoke` com a `DATABASE_URL` real.
- Provar compatibilidade do driver no Node local, `wasmer run --net .` e Wasmer remoto.
- Validar criação de review, convite Resend, acesso viewer e persistência após redeploy.
- Atualizar README e docs conforme `AGENTS.md`.

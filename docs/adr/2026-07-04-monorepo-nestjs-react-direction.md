# ADR: Direção Para Monorepo Com NestJS e React

- Status: Aceita
- Data: 2026-07-04

## Contexto

O Apontiq começou como app Node.js simples, server-rendered e persistido em
`data/db.json`. Esse formato acelerou validação do produto, mas o crescimento recente já
mostra acoplamento entre rotas, templates, store, regras de acesso, IA e renderização de
reviews. Também existe intenção de separar frontend e backend, escalar a arquitetura e
usar padrões como Clean Architecture e DDD.

## Decisão

Adotar como direção arquitetural um monorepo com:

- `apps/api`: backend NestJS.
- `apps/web`: frontend React + Vite.
- `packages/domain`: entidades, value objects e regras puras.
- `packages/application`: use cases e ports.
- `packages/shared`: contratos/tipos compartilhados quando houver necessidade real.

A migração será incremental. Antes de criar `apps/api` e `apps/web`, o código atual deve
ganhar boundaries internos e use cases testáveis. O domínio não deve importar Nest,
React, HTTP, HTML ou adapters de persistência.

Revisão em 2026-07-05: os boundaries internos e a API JSON paralela já existem, mas a
decisão continua sendo não criar workspace vazio. O menor próximo movimento estrutural é
extrair pacotes somente quando houver um consumidor real em mais de uma camada/app. O
plano operacional está em `docs/infra/monorepo-incremental-plan.md`.

## Alternativas Consideradas

- Manter app único modular: menor custo agora, mas adia a separação front/back desejada.
- Dois repositórios: separação forte, porém cria overhead de versionamento, CI e contratos
  antes de haver time ou deploys independentes.
- Next.js full-stack: produtivo, mas reduz a separação explícita entre API e frontend.
- Fastify/Hono: mais leves, mas menos alinhados com a preferência por uma arquitetura
  framework-first com módulos e DI.

## Consequências

- Positivas: boundaries mais claros, melhor base para API JSON, frontend independente,
  testes por camada e futura operação como produto hospedável.
- Negativas: mais estrutura, mais decisões de build/workspace e risco de abstração antes
  da complexidade justificar.
- Riscos ou pontos de revisão: evitar reescrita big bang; cada etapa deve preservar
  comportamento, testes e documentação.
- Gate novo: `npm test` deve seguir rodando a partir da raiz durante qualquer
  reorganização.

## Revisão

Reavaliar antes de criar o workspace monorepo se ainda não houver um pacote compartilhado
real. Casos de uso e API JSON mínima já existem; o próximo sinal necessário é consumo
concreto por `apps/api`, `apps/web` ou outro pacote.

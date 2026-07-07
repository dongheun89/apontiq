# ADR: Postgres Externo Para Persistência no Wasmer

- Status: Aceita; implementação concluída e validada local e remotamente (Neon, 2026-07-07)
- Data: 2026-07-06
- Substitui parcialmente: `2026-07-04-sqlite-before-postgres.md` para hospedagem Wasmer

## Contexto

O sandbox Wasmer já publica o Apontiq em uma URL pública, mas o runtime atual grava o
store JSON em `/tmp`. Esse caminho é suficiente para demonstração descartável, mas não
serve para reviews reais, convites de colegas ou validação de produto com histórico.

A decisão anterior de evoluir para SQLite continua coerente para uso local, VPS pequena
ou host single-node com disco persistente. No Wasmer, porém, o deploy com volume falhou
nas regiões testadas em 2026-07-06, e a própria documentação de volumes alerta que eles
não são ideais para bancos por terem semântica read-write-many em apps com autoscaling.

## Decisão

Usar Postgres externo gerenciado como próxima persistência do ambiente Wasmer. O app
recebe `STORE_DRIVER=postgres` e `DATABASE_URL` por secret/env e mantém o JSON store como
fallback local.

O repo agora inclui adapter Postgres com `pg`, schema, smoke test e migração idempotente
do JSON. Antes de trocar o deploy Wasmer, ainda precisa provar que a `DATABASE_URL` real
funciona no Node local, em `wasmer run --net .` e no app remoto com `edgejs-quickjs`. Se
`pg` não funcionar nesse runtime, avaliar cliente HTTP/driverless ou trocar o host antes
de insistir na operação completa.

## Alternativas Consideradas

- Manter JSON em `/tmp`: simples, mas perde dados em restart/redeploy.
- SQLite em volume Wasmer: bom para single-node, mas bloqueado no spike e frágil para o
  modelo atual de volumes.
- MySQL/PlanetScale: tem caminho documentado na Wasmer, mas troca a preferência técnica
  atual e aumenta divergência com a direção planejada de produto.
- Postgres externo: adiciona dependência gerenciada, mas resolve persistência sem custo
  inicial alto e preserva compatibilidade com futuras migrações, DDD e NestJS.

## Consequências

- Positivas: dados sobrevivem a redeploy, o sandbox pode validar fluxo real e o modelo
  relacional fica mais próximo da arquitetura futura.
- Negativas: exige migrations, secrets, SSL, estratégia de backup e cuidado com cold start
  do banco gratuito.
- Riscos: compatibilidade do driver com `edgejs-quickjs`, limites de plano gratuito,
  latência entre Wasmer São Paulo e a região do banco e necessidade de rotação da
  `DATABASE_URL` se ela aparecer em manifestos temporários.

## Revisão

Revisar após `SELECT 1` com a `DATABASE_URL` real, criação de review, convite Resend,
login viewer e redeploy confirmando persistência. Se Postgres externo não rodar de forma
confiável no Wasmer, decidir entre outro runtime/host ou um banco acessível por HTTP.

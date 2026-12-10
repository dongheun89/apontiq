# Roadmap

## Onde estamos

Os seis comandos (`scan`, `init`, `preflight`, `status`, `resolve`, `reply`) e a [GitHub Action](/pt-BR/github-action) estão entregues e testados. A Action foi testada de ponta a ponta, com classificação pela assinatura, num repositório sandbox ([#37](https://github.com/douglaskurotaki/apontiq/issues/37)). O pacote está no npm desde a 0.1.0; da 0.1.1 em diante, cada versão sai da tag com atestado de proveniência ([#35](https://github.com/douglaskurotaki/apontiq/issues/35)).

Ainda há pouco histórico de review real nos repositórios do piloto: os priors por caminho, o efeito das Regras do time e a medição do preflight foram testados com fixtures, não em escala.

## Próximos passos

Cada item é uma issue aberta. Comente nela se o caso é o seu.

| Item | Issue |
|---|---|
| Validar em escala: rodar num segundo repositório e medir os critérios de pronto | [#85](https://github.com/douglaskurotaki/apontiq/issues/85) |
| Duplicata semântica: confirmar pelo modelo que duas threads apontam o mesmo problema | [#86](https://github.com/douglaskurotaki/apontiq/issues/86) |
| Dados de produção sob demanda para decidir achados | [#87](https://github.com/douglaskurotaki/apontiq/issues/87) |
| Painel web com o diagnóstico e o fechamento | [#88](https://github.com/douglaskurotaki/apontiq/issues/88) |
| GitHub App com servidor: instalação em um clique e PRs de fork | [#10](https://github.com/douglaskurotaki/apontiq/issues/10), adiado pelo [ADR-0009](https://github.com/douglaskurotaki/apontiq/blob/main/docs/adr/0009-sem-servidor-por-enquanto.md) |

A lista completa está nas [issues do repositório](https://github.com/douglaskurotaki/apontiq/issues). O que muda a cada versão fica no [CHANGELOG](https://github.com/douglaskurotaki/apontiq/blob/main/CHANGELOG.md).

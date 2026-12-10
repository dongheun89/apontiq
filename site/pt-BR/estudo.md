# Estudo aberto: o que acontece com os achados de review em repositórios públicos

O Apontiq rodou o próprio `scan`, sem classificador, em 24 repositórios públicos ativos que recebem review de bots, e contou o que tinha acontecido com cada thread de review dos PRs mergeados quando o `scan` rodou. Esta página traz o método, a lista dos repositórios, os números agregados e como reproduzi-los. O que pode e o que não pode ser publicado está no [ADR-0012](https://github.com/douglaskurotaki/apontiq/blob/main/docs/adr/0012-estudo-aberto.md).

## O que medimos

Para cada PR mergeado criado na janela, o `apontiq scan --no-classify` lê as threads de review (um comentário ancorado numa linha do diff, mais as respostas) e dá a cada thread um estado, como o GitHub o mostrava quando o `scan` rodou, só por sinais mecânicos:

| Estado | Sinal |
|---|---|
| Corrigido | O autor do PR ou o autor do commit respondeu na thread citando um commit do PR |
| Resolvido, linha alterada | Marcada como resolvida, e a linha mudou depois do comentário (thread desatualizada) |
| Resolvido, sem mudança | Marcada como resolvida, com a linha intacta |
| Alterado sem registro | A linha mudou, a thread não foi resolvida e ninguém citou uma correção |
| Ignorado | Nenhum dos anteriores: não resolvida, linha intacta, nenhuma correção citada |

Cada thread conta para quem a abriu: um bot (conta do tipo Bot), um colega (uma pessoa que não é o autor do PR) ou o autor do PR (self-review). Resposta escrita por bot não é resposta de ninguém, a mesma regra do [Placar dos revisores](/pt-BR/comandos/scan#placar-dos-revisores). Dois números derivados:

- **Mudou o código** soma corrigido, resolvido com a linha alterada e alterado sem registro.
- **Sem resposta de pessoa** é a fatia das threads em que nenhuma pessoa escreveu nada depois do comentário de abertura.

## Como os repositórios foram escolhidos

O critério foi escrito em 2026-12-10, antes de qualquer busca ou `scan`, para a escolha não poder ser ajustada aos resultados. Ele é mecânico: qualquer pessoa pode rodar as mesmas buscas e verificações.

**Janela.** PRs mergeados criados de 2026-09-11 (90 dias antes de 2026-12-10) até o dia do `scan`.

**Universo.** Para cada um destes 10 bots de review, a busca de issues do GitHub `is:pr is:public is:merged merged:2026-11-26..2026-12-09 reviewed-by:app/<bot>`, ordenada pela data de criação (mais novos primeiro), com os 300 primeiros resultados:

`coderabbitai`, `copilot-pull-request-reviewer`, `gemini-code-assist`, `cursor`, `greptile-apps`, `sourcery-ai`, `claude`, `chatgpt-codex-connector`, `qodo-code-review`, `devin-ai-integration`.

O universo é o conjunto dos repositórios desses PRs.

**Ordem.** O universo é ordenado pelo SHA-256 (hex) do `dono/nome` em minúsculas. Ninguém escolhe essa ordem, e ela não favorece tamanho, linguagem nem bot.

**Percurso.** Nessa ordem, um repositório entra quando passa por todas as verificações, nesta ordem:

1. Público, não arquivado e não é fork. Ficam de fora os repositórios do mantenedor do Apontiq e das organizações com que o mantenedor trabalha.
2. De 60 a 1.000 PRs mergeados criados na janela (contagem da busca `repo:<dono/nome> is:pr is:merged created:>=2026-09-11`). O piso deixa os repositórios ativos; o teto deixa os do tamanho de um time e mantém o estudo dentro da cota da API do GitHub.
3. Pelo menos 5 pessoas diferentes (contas que não são bots) foram autoras de PRs mergeados criados na janela, contadas nos 100 mais recentes.
4. Um bot abriu pelo menos uma thread de review num dos 50 PRs mergeados mais recentes criados na janela, lendo as 10 primeiras threads de cada PR.
5. No máximo 5 repositórios por linguagem principal (a que o GitHub informa) e 1 por dono.

O percurso para em 24 repositórios.

**Scan.** Cada repositório rodou `apontiq scan --repo <dono/nome> --since 2026-09-11 --no-classify --json`. Um `scan` que parou no limite da API rodou de novo depois que o limite voltou e continuou de onde tinha parado. Um repositório cujo `scan` não terminasse por outro motivo seria trocado pelo próximo do percurso.

## Os repositórios

As buscas rodaram em 2026-12-10 e trouxeram 3.000 PRs de 1.500 repositórios. O percurso verificou os 345 primeiros, na ordem do hash, até chegar a 24:

| Verificação | Repositórios que ficaram de fora |
|---|---|
| Privado, arquivado ou fork | 10 |
| Menos de 60 ou mais de 1.000 PRs mergeados na janela | 134 |
| Menos de 5 pessoas autoras de PRs mergeados | 99 |
| Nenhuma thread de review aberta por bot | 0 |
| A linguagem já tinha 5 repositórios | 72 |
| O dono já tinha um repositório | 6 |

Nenhum repositório do mantenedor ou das organizações com que o mantenedor trabalha estava no universo. Os 24 repositórios, listados só para o estudo poder ser reproduzido (nenhum número desta página é de um deles):

| Repositório | Linguagem principal |
|---|---|
| [alucryd/oxyromon](https://github.com/alucryd/oxyromon) | Rust |
| [alva-ai/toolkit-ts](https://github.com/alva-ai/toolkit-ts) | TypeScript |
| [asheshgoplani/agent-deck](https://github.com/asheshgoplani/agent-deck) | Go |
| [braintrustdata/bt](https://github.com/braintrustdata/bt) | Rust |
| [cameri/nostream](https://github.com/cameri/nostream) | TypeScript |
| [ClickHouse/walshadow](https://github.com/ClickHouse/walshadow) | Rust |
| [doobidoo/mcp-memory-service](https://github.com/doobidoo/mcp-memory-service) | Python |
| [floci-io/floci-az](https://github.com/floci-io/floci-az) | Java |
| [flutter/flutter-intellij](https://github.com/flutter/flutter-intellij) | Java |
| [generaltranslation/gt](https://github.com/generaltranslation/gt) | TypeScript |
| [getarcaneapp/arcane](https://github.com/getarcaneapp/arcane) | Go |
| [glincker/thesvg](https://github.com/glincker/thesvg) | TypeScript |
| [google/site-kit-wp](https://github.com/google/site-kit-wp) | TypeScript |
| [googleapis/google-cloud-java](https://github.com/googleapis/google-cloud-java) | Java |
| [keras-team/keras](https://github.com/keras-team/keras) | Python |
| [lancedb/lancedb](https://github.com/lancedb/lancedb) | Rust |
| [langfuse/langfuse-docs](https://github.com/langfuse/langfuse-docs) | MDX |
| [launchdarkly/ld-relay](https://github.com/launchdarkly/ld-relay) | Go |
| [openWB/openwb-ui-settings](https://github.com/openWB/openwb-ui-settings) | Vue |
| [ORO-AI/oro](https://github.com/ORO-AI/oro) | Python |
| [PrimeIntellect-ai/prime-rl](https://github.com/PrimeIntellect-ai/prime-rl) | Python |
| [relayprotocol/relay-docs](https://github.com/relayprotocol/relay-docs) | MDX |
| [Station-House/marin-neuron-hunt](https://github.com/Station-House/marin-neuron-hunt) | Python |
| [yuzono/anime-extensions](https://github.com/yuzono/anime-extensions) | Kotlin |

## Resultados

Os `scan`s rodaram em 2026-12-10, a partir da branch `main`, entre os commits `2c48e08` e `694d400`. As mudanças entre os dois não afetam uma execução sem classificador, menos uma: o `scan` de um repositório parou primeiro num erro da API do GitHub que ele não tratava ([#164](https://github.com/douglaskurotaki/apontiq/issues/164)) e terminou quando a correção chegou à `main`. Nenhum repositório foi trocado.

### Totais

| | |
|---|---|
| Repositórios | 24 |
| PRs mergeados na janela | 9.590 |
| PRs com threads de review | 4.561 (48%) |
| Threads de review | 18.498 |
| Abertas por bots | 14.863 (80%) |
| Abertas por colegas | 3.324 (18%) |
| Abertas pelo autor do PR | 311 (1,7%) |

22 contas de bot diferentes abriram threads. Em 17 dos 24 repositórios, duas ou mais abriram.

### Por tipo de revisor

Todos os repositórios somados. As cinco primeiras fatias somam 100% em cada linha. O `recusado` depende do classificador e fica de fora.

| Revisor | Threads | Corrigido | Resolvido, linha alterada | Resolvido, sem mudança | Alterado sem registro | Ignorado | Mudou o código | Sem resposta de pessoa |
|---|---|---|---|---|---|---|---|---|
| Bot | 14.863 | 14% | 36% | 25% | 4,7% | 21% | 54% | 68% |
| Colega | 3.324 | 8,8% | 42% | 18% | 21% | 10% | 72% | 42% |
| Autor do PR (self-review) | 311 | 30% | 34% | 15% | 7,4% | 14% | 71% | 47% |

Marcadas como resolvidas sem resposta de nenhuma pessoa: 44% das threads de bots, 28% das de colegas e 31% das do autor do PR.

O repositório mediano, para os maiores não ditarem os números. Só contam os repositórios com pelo menos 20 threads daquele tipo de revisor, e uma linha precisa de pelo menos 5 deles:

| Revisor | Repositórios | Corrigido | Resolvido, linha alterada | Resolvido, sem mudança | Alterado sem registro | Ignorado | Mudou o código | Sem resposta de pessoa |
|---|---|---|---|---|---|---|---|---|
| Bot | 23 | 10% | 30% | 30% | 3,9% | 12% | 56% | 66% |
| Colega | 11 | 9,5% | 40% | 15% | 21% | 11% | 74% | 50% |
| Autor do PR (self-review) | 6 | 22% | 31% | 13% | 6,5% | 7,9% | 75% | 57% |

### Por bot

Bots que abriram threads em pelo menos 3 dos repositórios, em ordem de threads. Não é um ranking: cada linha mistura as configurações e os hábitos de review de repositórios diferentes (veja [Limites](#limites)).

| Bot | Repositórios | Threads | Mudou o código | Resolvido, sem mudança | Ignorado | Sem resposta de pessoa |
|---|---|---|---|---|---|---|
| `greptile-apps[bot]` | 11 | 6.227 | 61% | 26% | 14% | 65% |
| `coderabbitai[bot]` ¹ | 5 | 2.612 | 35% | 15% | 51% | 87% |
| `gemini-code-assist[bot]` | 5 | 1.838 | 50% | 32% | 18% | 52% |
| `cursor[bot]` ¹ | 5 | 639 | 48% | 42% | 10% | 68% |
| `chatgpt-codex-connector[bot]` | 6 | 482 | 46% | 14% | 41% | 85% |
| `github-advanced-security[bot]` | 8 | 268 | 62% | 35% | 3,4% | 85% |
| `copilot-pull-request-reviewer[bot]` | 7 | 57 | 63% | 32% | 5,3% | 61% |

O `github-advanced-security[bot]` é o code scanning do GitHub (CodeQL e outras ferramentas), que publica os alertas como threads de review.

¹ Mais da metade das threads deste bot vem de um repositório só, então a linha dele pende para os hábitos desse repositório.

Outras 15 contas de bot abriram 2.740 threads em menos de 3 repositórios. Elas contam na linha Bot acima, sem linha própria ([ADR-0012](https://github.com/douglaskurotaki/apontiq/blob/main/docs/adr/0012-estudo-aberto.md)).

### Como ler os números

- Os bots abriram 80% das threads de review.
- 44% das threads de bots foram marcadas como resolvidas sem nenhuma pessoa escrever nada, e 68% não tiveram resposta de pessoa nenhuma. Nas threads de colegas, as fatias são 28% e 42%.
- Pelo sinal mecânico, 54% das threads de bots mudaram o código, contra 72% das threads de colegas. 25% das threads de bots foram resolvidas com a linha intacta, contra 18% das de colegas.
- 21% das threads de bots e 10% das de colegas ainda estavam ignoradas quando o `scan` rodou: nenhuma correção citada, não resolvidas e com a linha intacta.
- Só 14% das threads de bots têm uma resposta que cita o commit da correção. Uma decisão escrita só em palavras, como uma recusa ou uma correção descrita sem commit, depende do classificador e não entra nesta conta.

## Limites

- **Só sinais mecânicos.** Uma thread só conta como corrigida quando o autor do PR ou o autor do commit cita um commit nela. Uma correção que ninguém registrou aparece como resolvida ou alterada, então a fatia de corrigido é um piso, não uma estimativa das correções reais.
- **Resolvido é sinal, não prova.** A linha de uma thread resolvida pode ter mudado por outro motivo, e uma thread resolvida com a linha intacta pode ter sido corrigida em outro ponto do arquivo.
- **Sem classificador.** A recusa com motivo (`recusado`), os temas graves e a repetição do mesmo achado por dois revisores dependem do classificador e ficam fora deste estudo. Uma recusa aparece aqui como resolvida ou ignorada.
- **O que o `scan` lê.** As 100 primeiras threads, os 20 primeiros comentários de cada thread e os 100 últimos commits de cada PR. Só PRs mergeados: um PR fechado sem merge fica de fora.
- **24 repositórios que usam bots de review.** O universo saiu de PRs que bots revisaram nas duas semanas antes do estudo, então os números descrevem repositórios que usam bots de review, não o código aberto em geral.
- **90 dias, lidos uma vez.** O estado é o que o GitHub mostrava quando o `scan` rodou: uma resposta ou uma resolução feita depois do merge conta, e uma feita depois do `scan` não.
- **Código aberto público não é time de empresa.** Mantenedores, contribuidores de fora e hábitos de review mudam, e cada repositório configura os bots do seu jeito (caminhos, limiares, plano). A linha de um bot mistura essas configurações.
- **Repositório grande pesa mais.** As fatias somadas são dominadas pelos repositórios com mais threads. A mediana entre os repositórios aparece ao lado.
- **A linha de um bot fala do time tanto quanto do bot.** Ela descreve o que esses repositórios fizeram com os achados do bot, não a qualidade do bot.

## Como reproduzir

O Placar dos revisores está na branch `main` e sai na próxima versão do npm depois da 0.1.2. Até lá, rode a partir de um clone:

```bash
git clone https://github.com/douglaskurotaki/apontiq && cd apontiq && npm ci
STUDY="$(mktemp -d)"
export APONTIQ_CACHE_DIR="$STUDY/cache"
npm run dev -- scan --repo dono/nome --since 2026-09-11 --no-classify --json --out "$STUDY/dono__nome.json"
```

O relatório vai para uma pasta fora do clone, para a saída bruta nunca cair num repositório ([ADR-0004](https://github.com/douglaskurotaki/apontiq/blob/main/docs/adr/0004-dados-de-review-fora-do-repositorio.md)). O cache começa vazio, como no estudo: com um cache antigo, o `--no-classify` ainda lê os vereditos que uma execução com classificador deixou lá, e os números deixam de ser só mecânicos. Use o mesmo `APONTIQ_CACHE_DIR` quando um `scan` retomar depois do limite da API e quando ler os PRs do cache, abaixo.

Cada JSON tem o `closureByKind` (o fechamento por tipo de revisor) e o `reviewerScorecard` (uma linha por bot, mais os colegas e o autor do PR, com `findings`, `closure`, `resolvedChangedLine`, `resolvedUnchanged` e `changedCode`). As fatias somadas são a soma dessas contagens entre os repositórios, dividida pela soma das threads. "Sem resposta de pessoa" sai dos PRs do cache (`$APONTIQ_CACHE_DIR/<dono>/<nome>/pull-requests/`): uma thread cujos comentários depois do primeiro são todos de bots, ou que não tem nenhum. "Marcadas como resolvidas sem resposta de nenhuma pessoa" são as dessas threads com `isResolved`. O repositório mediano calcula primeiro a fatia de cada repositório e depois a mediana das fatias.

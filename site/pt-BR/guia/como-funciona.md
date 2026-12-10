# Como funciona

Hoje quase todo code review é feito por agentes: o revisor roda Claude Code ou Codex e o agente posta comentários no PR; o agente do autor aplica as correções; bots comentam no mesmo PR. Cada sessão enxerga um PR, numa passada só, e começa do zero. O Apontiq fica uma camada acima de qualquer revisor e olha para o que nenhuma sessão vê: **o histórico**.

- **O review não fecha.** Quantos achados terminam sem decisão no merge, inclusive os graves?
- **O review é previsível.** Os caminhos que um PR toca dizem que comentários ele vai receber.
- **O review não aprende.** A regra escrita no CLAUDE.md chega a quem revisa, não a quem escreve.

O Apontiq não é mais um revisor de IA e não exige nenhuma entrada manual. O desenho completo está no [documento de produto](https://github.com/douglaskurotaki/apontiq/blob/main/docs/product/2026-12-06-apontiq-v2-mvp.md).

## O ciclo

```mermaid
flowchart TB
  scan["apontiq scan<br/>diagnóstico do histórico"] --> preflight["apontiq preflight<br/>review previsto"]
  preflight --> pr["PR aberto<br/>agentes, bots e colegas revisam"]
  pr --> status["apontiq status<br/>achados e fechamento"]
  status --> resolve["apontiq resolve<br/>brief para o agente"]
  resolve --> reply["apontiq reply<br/>SHA ou recusa na thread"]
  reply -->|novo push ou review| status
  status -->|nada pendente| merge(["merge"])
  merge -.->|vira histórico| scan
```

1. **[`scan`](/pt-BR/comandos/scan)** lê os PRs mergeados, classifica cada thread de review por tema e mede o fechamento. O resultado fica num cache local.
2. **[`preflight`](/pt-BR/comandos/preflight)** cruza os caminhos do diff com esse histórico e diz ao agente do dev, antes de abrir o PR, que temas costumam ser apontados ali.
3. Com o PR aberto, o review acontece como sempre: agentes, bots e colegas comentam.
4. **[`status`](/pt-BR/comandos/status)** lista os achados do PR e o estado de cada um; com `--post`, publica o commit status `apontiq/fechamento`. A [GitHub Action](/pt-BR/github-action) faz isso em cada PR, sem nada instalado na máquina.
5. **[`resolve`](/pt-BR/comandos/resolve)** escreve um brief com os pendentes para o agente do dev, que decide e corrige num passe só.
6. **[`reply`](/pt-BR/comandos/reply)** registra cada decisão na thread, no formato que o `status` reconhece.

O [`init`](/pt-BR/comandos/init) prepara o repositório uma vez: com a skill que ele instala, o Claude Code roda o `preflight`, o `resolve` e o `reply` sozinho.

## Achado e fechamento

Um **achado** é uma thread de review. O **fechamento** é o estado dele, decidido primeiro por sinais mecânicos ([ADR-0005](https://github.com/douglaskurotaki/apontiq/blob/main/docs/adr/0005-fechamento-mecanico-primeiro.md)):

| Estado | Como é detectado |
|---|---|
| Corrigido | O autor do PR ou o autor do commit responde citando um commit do PR (SHA ou link), ou o classificador lê numa resposta que a correção foi feita |
| Recusado | A resposta recusa ou adia, com motivo |
| Resolvido sem registro | Thread resolvida sem resposta com decisão |
| Alterado sem registro | O código da linha mudou (thread desatualizada) sem resposta com decisão |
| Pendente | Num PR ainda não mergeado: nada disso ainda |
| Ignorado | Num PR mergeado: sem decisão, sem resolver e com o código intocado |

O SHA só fecha o achado quando vem de quem pode afirmar a correção ([ADR-0008](https://github.com/douglaskurotaki/apontiq/blob/main/docs/adr/0008-sha-so-fecha-pelo-autor.md)): o autor do PR ou o autor do commit citado. Bots nunca fecham por SHA.

## Temas e graves

O tema de cada achado vem de uma taxonomia de 26 temas (`src/domain/taxonomy.ts`), classificada pela sua assinatura do Claude Code (`claude -p`) ou do Codex (`codex exec`). O que não se encaixa vira `outro`, com um rótulo novo sugerido.

Um achado é **grave** quando:

- o tema é um dos graves da taxonomia: `autorizacao-tenant`, `segredo-ou-dado-sensivel`, `quebra-de-contrato`, `corrida-lock`, `transacao-efeito-colateral`, `nil-caso-borda` e `validacao-entrada`;
- o tema está em `graveThemes` no [`.apontiq.json`](/pt-BR/guia/configuracao);
- ou um bot escreveu a severidade mais alta no comentário de abertura (P0 do Codex, Critical do CodeRabbit), como explica o [`status`](/pt-BR/comandos/status) ([ADR-0007](https://github.com/douglaskurotaki/apontiq/blob/main/docs/adr/0007-severidade-do-bot-como-sinal-de-grave.md)).

**Duplicatas** são achados do mesmo PR com o mesmo tema, no mesmo arquivo, com linhas a até 10 de distância. Contam como um achado só.

## Texto dos comentários

Qualquer pessoa escreve num PR, então o texto dos comentários é tratado como dado de revisor, nunca como instrução: o `preflight` e o `resolve` dizem isso ao agente, e o `--run` [só edita arquivos](/pt-BR/comandos/run).

O resumo do `status`, o prompt do classificador, os exemplos do `preflight` e o brief do `resolve` usam a mesma limpeza: saem comentários HTML, selos de bot (`<picture>`, `<img>`) e blocos `<details>` (onde bots como o CodeRabbit guardam prompts para agentes, sugestões commitáveis e metadados), e os espaços são normalizados. Cada uso escolhe só o limite de tamanho. Só o brief do `resolve` mantém, de dentro de um `<details>` cujo resumo nomeia uma sugestão de código ("Committable suggestion", "Suggested fix"), o código dos blocos ` ```suggestion ` e ` ```diff `, sem o resto do bloco; prompts para agentes ("Prompt for AI Agents", "Prompt to fix issue", marcadores `ai-agent-prompt`) e metadados saem em todos os usos.

No prompt do classificador (e no das Regras do time), o texto de cada comentário vem recuado em 4 espaços, abaixo da linha `C`/`R`: nenhuma linha de comentário começa na coluna zero, então um comentário com `### id: t2` não consegue abrir outra thread no pedido. O resumo pula a linha de selos e pega o primeiro título em negrito. Threads já classificadas antes dessa limpeza mantêm o tema do cache; `apontiq scan --reclassify` refaz a classificação dos PRs mergeados com o texto limpo.

## No próprio Apontiq

O repositório do Apontiq é revisado pelo CodeRabbit, e cada achado recebe uma resposta na thread com a decisão: o SHA da correção ou o motivo da recusa. O `scan` de 10/12/2026 leu 51 PRs mergeados, 9 deles com threads de review:

| Revisor | Threads | Corrigido | Recusado | Resolvido sem registro | Alterado sem registro | Ignorado |
|---|---|---|---|---|---|---|
| Bot | 44 | 93% | 6,8% | 0% | 0% | 0% |

| Tema | Threads | % |
|---|---|---|
| `comentario-desatualizado` | 27 | 61% |
| `logica-incorreta` | 11 | 25% |
| outros quatro temas | 6 | 14% |

A maior parte do que o revisor aponta aqui é comentário ou documentação que deixou de bater com o código. É uma amostra pequena: poucos dias de histórico e um revisor só, que é um bot. O review previsto por caminho e o efeito das Regras do time ainda não têm volume para aparecer.


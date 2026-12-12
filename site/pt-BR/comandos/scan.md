# Diagnóstico: `apontiq scan`

Mede o review de um repositório a partir dos PRs mergeados: quanto fecha, sobre o que é e onde cada tema aparece.

```bash
cd ~/codigo/meu-repo
apontiq scan                          # últimos 6 meses do remote origin
apontiq scan --since 90d --out diagnostico.md
apontiq scan --repo dono/nome --max-prs 100 --model haiku
apontiq scan --classifier codex       # classifica pelo Codex em vez do Claude
apontiq scan --classifier-auth api-key   # cobra na chave de API do ambiente, não na assinatura
apontiq scan --no-classify            # só o fechamento, sem chamar o classificador
apontiq scan --refresh                # ignora os PRs do cache e lê a janela de novo
```

```
# Diagnóstico de review: dono/nome

PRs mergeados criados de 07/06/2026 a 07/12/2026.

| | |
|---|---|
| PRs | 80 (61 com threads de review) |
| Threads | 289 |
| Classificadas | 289, com claude-code:haiku |

## Fechamento

Estado de cada achado no merge. **Ignorado**: nenhuma resposta com decisão, thread não resolvida e código intocado.

| Revisor | Threads | Corrigido | Recusado | Resolvido sem registro | Alterado sem registro | Ignorado |
|---|---|---|---|---|---|---|
| Bot | 170 | 12% | 4,1% | 31% | 22% | 31% |
…
```

Depois do fechamento vêm os achados graves ignorados, o Placar dos revisores, os temas, o review previsto por caminho, as Regras do time e a medição do preflight (veja [O que o relatório mostra](#o-que-o-relatorio-mostra)). O relatório e as linhas de progresso seguem o [idioma](/pt-BR/comandos/#idioma) da CLI: pt-BR com locale `pt*`, inglês nos outros. O `--json` é o mesmo nos dois idiomas.

## Opções

| Opção | Padrão | O que faz |
|---|---|---|
| `--repo <dono/nome>` | remote `origin` | Repositório analisado |
| `--since <janela>` | `6m` | `90d`, `6w`, `6m`, `1y` ou `AAAA-MM-DD` |
| `--max-prs <n>` | todos | Usa só os n PRs mais novos da janela |
| `--refresh` | — | Ignora os PRs do cache e lê a janela de novo no GitHub (veja [Cache e retomada](#cache-e-retomada)) |
| `--classifier <nome>` | `claude` | `claude` (`claude -p`) ou `codex` (`codex exec`) |
| `--model <modelo>` | `sonnet` no claude; o do próprio codex no codex | Modelo do classificador (`haiku`, `sonnet`, `opus`… no Claude) |
| `--classifier-auth <modo>` | `subscription` | `subscription` ou `api-key`: com `api-key`, o classificador usa a chave de API ou a conta de nuvem do ambiente (veja [Classificar com chave de API](/pt-BR/guia/privacidade#modo-api-key)) |
| `--batch-size <n>` | `30` | Threads por chamada ao classificador |
| `--concurrency <n>` | `2` | Chamadas em paralelo |
| `--reclassify` | — | Classifica de novo o que já está no cache |
| `--no-classify` | — | Não chama o classificador; usa só os temas que já estão no cache |
| `--json` | — | Relatório em JSON |
| `--out <arquivo>` | stdout | Grava o relatório num arquivo |

A linha de progresso `N PRs lidos (mais antigo: <data>)` traz a data do PR mais antigo lido **dentro da janela**: a página que chega ao início da janela também traz PRs anteriores, e a data deles fica de fora. No `apontiq scan --json`, toda contagem que o relatório mostra em porcentagem vem com essa porcentagem, arredondada como no markdown: `closurePercentages`, `closureByKindPercentages` e um campo `percent` ou `percentages` ao lado das contagens do Placar, dos temas, dos caminhos, das Regras do time e da medição do preflight. 10 de 16 dá `63` no JSON e `63%` no markdown; uma amostra vazia dá `null`. As duas colunas em que o markdown divide Ignorado quando alguma thread fica sem veredito saem sempre no JSON, como `noReply` e `repliedWithoutVerdict`, ao lado de `ignorado`. As contagens e os valores exatos de `share` não mudam.

```json
"closure": { "total": 16, "corrigido": 6, "recusado": 0, "resolvido_sem_registro": 0, "alterado_sem_registro": 0, "ignorado": 10, "repliedWithoutVerdict": 0 },
"closurePercentages": { "corrigido": 38, "recusado": 0, "resolvido_sem_registro": 0, "alterado_sem_registro": 0, "ignorado": 63, "noReply": 63, "repliedWithoutVerdict": 0 }
```

Para referência de tempo: 80 PRs de um repositório público grande deram 289 threads, classificadas em cerca de 1 minuto. Dentro de um clone, a primeira execução também liga as Regras do time a temas (veja [Regras do time](#regras-do-time)), e essa parte é a mais lenta: algumas centenas de regras levam alguns minutos, com o progresso no log (`Regras: 40/180`). O resultado fica no cache, então as execuções seguintes pulam essa etapa.

### Quando o classificador não está logado {#login-do-classificador}

Se o `claude -p` ou o `codex exec` falha por autenticação (sem login, login não lido, sessão expirada, chave de API pedida), o scan para no primeiro lote que falha assim, com a causa e o próximo passo, em vez de tentar todos os lotes para falhar do mesmo jeito:

```
$ apontiq scan
Classificando 289 threads em 10 lote(s) com claude-code:sonnet…
apontiq: O classificador não conseguiu entrar: claude -p sem login válido (Not logged in · Please run /login). Rode `claude` para entrar com a sua assinatura, ou use `--no-classify` para seguir só com o fechamento mecânico.
```

No Codex, o próximo passo é `codex login`. Com `--classifier-auth api-key`, a mensagem diz que a CLI recusou a credencial do ambiente e aponta a chave (`ANTHROPIC_API_KEY`, ou `CODEX_API_KEY`/`OPENAI_API_KEY`) em vez do login; sem credencial nenhuma, o scan para antes de ler o GitHub (veja [Classificar com chave de API](/pt-BR/guia/privacidade#modo-api-key)). O comando sai com código 1. O que os lotes anteriores já classificaram fica no cache. Qualquer outro erro de lote segue como sempre: um lote posterior que falha é pulado, o log diz qual, e a próxima execução tenta de novo.

## Cache e retomada

O `scan` grava no [cache local](/pt-BR/guia/privacidade#o-que-fica-em-cache-local) os PRs mergeados que lê, a cada página de 20, então nunca perde o que já leu.

- **Execuções seguintes.** Um `scan` novo parte do cache e pede ao GitHub só o que falta: os PRs mergeados ou atualizados depois do scan anterior, pela data de atualização, então um PR aberto antes do último scan e mergeado depois também entra; e, quando a janela vai mais para trás que o cache, os PRs mais antigos.
- **Limite da API.** Quando o GitHub recusa uma consulta por limite de taxa, o `scan` para com código de saída 1, diz quantos PRs já estão no cache e a que horas o limite volta (no horário local), e rodar o mesmo comando de novo continua de onde parou. Ele não espera o limite sozinho.
- **O que o cache não vê.** Cada PR fica como foi lido. Uma resposta tardia ou uma thread resolvida depois do merge só entra se o GitHub mudar a data de atualização do PR. O `--refresh` ignora os PRs do cache e lê a janela inteira de novo; as classificações continuam no cache.

```bash
apontiq scan --repo dono/nome --since 60d --no-classify
```

Aqui o limite da API para o scan depois de 340 PRs:

```
Buscando PRs mergeados de dono/nome criados desde 2026-10-11…
  20 PRs lidos (mais antigo: 2026-12-04)
  …
  340 PRs lidos (mais antigo: 2026-11-02)
apontiq: O GitHub recusou a consulta por limite da API. 340 PRs de dono/nome já estão no cache. O limite volta às 15:42. Depois disso, rode o mesmo comando de novo: o scan continua de onde parou.
```

O mesmo comando, depois das 15:42:

```
Buscando PRs mergeados de dono/nome criados desde 2026-10-11…
  340 PRs da janela já estão no cache; o scan busca só o que mudou ou faltou.
  3 PRs lidos (mergeados ou atualizados desde o último scan)
  23 PRs lidos (mais antigo: 2026-10-30)
  …
```

Se um `scan --refresh` parar no limite, a mensagem diz como retomar. Depois de salvar uma página da nova leitura, rode de novo sem o `--refresh`: com ele, o scan recomeçaria do PR mais novo. Se parou antes de salvar qualquer página, rode de novo com o `--refresh`: sem ele, o scan retomaria do cache antigo e pularia a releitura.

## O que o relatório mostra

### Fechamento

É o estado de cada achado (thread de review) no merge, por tipo de revisor: bot, colega ou o próprio autor do PR (self-review).

| Estado | Como é detectado |
|---|---|
| Corrigido | O autor do PR ou o autor do commit responde citando um commit do PR (SHA ou link), ou o classificador lê numa resposta que a correção foi feita |
| Recusado | A resposta recusa ou adia, com motivo |
| Resolvido sem registro | Thread resolvida sem resposta com decisão |
| Alterado sem registro | O código da linha mudou (thread desatualizada) sem resposta com decisão |
| Ignorado | Nada disso: sem decisão, sem resolver e com o código intocado |

O SHA só fecha o achado quando vem de quem pode afirmar a correção ([ADR-0008](https://github.com/douglaskurotaki/apontiq/blob/main/docs/adr/0008-sha-so-fecha-pelo-autor.md)): o autor do PR ou o autor do commit citado (a conta do GitHub ligada ao e-mail do commit). O revisor escrevendo "ainda quebra em abc1234", um bot (mesmo um bot autor do PR, como o Dependabot) ou qualquer outra pessoa citando um commit não fecham nada: a resposta conta como uma resposta sem SHA, e o classificador decide. Quando o e-mail do commit não está ligado a nenhuma conta do GitHub, ou está ligado a uma conta que o GitHub não devolve mais (suspensa ou apagada), só o autor do PR fecha com aquele SHA. O mesmo vale para PRs lidos de um cache gravado antes dessa regra.

#### Sem classificador {#sem-classificador}

Sem veredito do classificador, nenhuma resposta vira Recusado, e o Corrigido só conta o SHA citado pelo autor. O `--no-classify` não faz chamada nova, mas reaproveita o cache: a thread classificada antes, com as mesmas respostas, mantém o veredito. Uma thread fica sem veredito quando nunca foi classificada (pelo `--no-classify` ou porque o lote dela falhou), ou quando recebeu resposta nova depois da classificação em cache e o scan não a classificou de novo: o tema do cache continua valendo, mas o veredito antigo não. Por isso o relatório não junta tudo em Ignorado:

- Uma linha no topo, logo abaixo do resumo, avisa que o Corrigido só conta o SHA citado. Quando só parte das threads ficou sem veredito, a linha diz quantas.
- A coluna Ignorado se divide em duas. **Sem resposta** é a thread em que nenhuma pessoa respondeu com decisão. **Com resposta, sem veredito** é a thread em que uma pessoa respondeu sem citar SHA, sem resolver a thread e sem mudar a linha: pode ter sido correção ou recusa, e só o classificador diria qual.
- Só resposta de pessoa conta. A resposta de um bot, seja o próprio revisor dizendo "Addressed in …" ou outro bot, deixa a thread em Sem resposta.
- O Placar dos revisores se divide do mesmo jeito. Ele se divide também quando só falta o veredito sobre as respostas de pessoas, numa entrada de cache anterior a esse veredito, e a legenda dele explica as duas colunas.

```bash
apontiq scan --repo dono/nome --no-classify
```

```
# Diagnóstico de review: dono/nome

PRs mergeados criados de 07/06/2026 a 07/12/2026.

| | |
|---|---|
| PRs | 80 (61 com threads de review) |
| Threads | 289 |
| Classificadas | 0 |

**Sem classificador:** o Corrigido só conta a resposta em que o autor do PR ou de um commit cita o SHA de um commit do PR. As outras respostas ficam sem veredito: sem o classificador, o relatório não sabe se foram correção ou recusa.

## Fechamento

Estado de cada achado no merge. **Sem resposta**: nenhuma resposta de pessoa com decisão, thread não resolvida e código intocado. **Com resposta, sem veredito**: uma pessoa respondeu sem citar SHA, a thread não foi resolvida e o código ficou intocado, mas falta o veredito do classificador para dizer se foi correção ou recusa. As duas colunas somam o estado `ignorado`.

| Revisor | Threads | Corrigido | Recusado | Resolvido sem registro | Alterado sem registro | Sem resposta | Com resposta, sem veredito |
|---|---|---|---|---|---|---|---|
| Bot | 170 | 2,9% | 0% | 31% | 22% | 28% | 16% |
…
```

O estado no `--json` não muda: as duas colunas continuam sendo `ignorado`. Cada contagem de fechamento (`closure`, `closureByKind` e o `closure` de cada linha do `reviewerScorecard`) ganha `repliedWithoutVerdict`, quantas das ignoradas tiveram resposta de pessoa sem veredito, e o relatório ganha `withoutVerdict`, quantas threads ficaram sem veredito. Quando toda thread tem os dois vereditos, o de todas as respostas e o só das respostas de pessoas, os dois números são 0, e o relatório fica como antes. Uma entrada de cache anterior ao veredito das pessoas só tem o primeiro: o `withoutVerdict` fica em 0, mas o Placar ainda pode se dividir. O fechamento do `status` e o portão não mudam: lá, uma resposta sem veredito continua pendente.

### Achados graves ignorados

São os temas de autorização/tenant, segredo ou dado sensível, quebra de contrato, corrida/lock, transação/efeito colateral, nil/caso de borda e validação de entrada. O relatório traz o link de cada PR onde algum deles foi ignorado.

### Placar dos revisores

Quanto cada revisor é ouvido, no histórico do próprio time. Cada bot tem uma linha, pelo login. As pessoas ficam em duas linhas, colegas e autor do PR, sem nome: o placar compara revisores, não avalia pessoas. As linhas vêm na ordem do número de achados.

```
## Placar dos revisores

Quanto cada revisor é ouvido. Cada bot tem uma linha, pelo login; as pessoas ficam em dois grupos, colegas e autor do PR, sem nome. Respostas de bots, do próprio revisor ou de outro, não contam como resposta de ninguém, por isso as fatias de um bot podem diferir da linha Bot do Fechamento.

**Resolvido, linha alterada**: thread resolvida e com a linha já mudada, provável correção. **Resolvido, sem mudança**: resolvida com a linha intacta, provável dispensa. **Mudou o código** soma corrigido, resolvido com a linha alterada e alterado sem registro: é um sinal, não prova, porque a linha pode ter mudado por outro motivo. **Tema grave**: fatia dos achados classificados que caiu em tema grave. **Graves ignorados**: fatia dos graves que chegou ao merge sem decisão. **Repete**: fatia dos achados classificados que repetem um achado aberto antes por outro revisor no mesmo PR (mesmo tema, mesmo arquivo, linhas a até 10 de distância). **Único**: fatia dos que nenhum outro revisor apontou no PR. O bot que aponta duas vezes o mesmo ponto não repete ninguém; entre pessoas, cada uma é um revisor, então o colega que repete outro colega conta.

| Revisor | Achados | PRs | Corrigido | Recusado | Resolvido, linha alterada | Resolvido, sem mudança | Alterado sem registro | Ignorado | Mudou o código | Tema grave | Graves ignorados | Repete | Único |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `coderabbitai[bot]` | 120 | 48 | 10% | 5% | 18% | 15% | 25% | 27% | 53% | 22% | 35% | 3,3% | 81% |
| Colegas | 96 | 40 | 43% | 11% | 9,4% | 5,2% | 18% | 14% | 70% | 16% | 13% | 9,4% | 72% |
| `copilot-pull-request-reviewer[bot]` | 50 | 31 | 4% | 0% | 6% | 28% | 18% | 44% | 28% | 14% | 71% | 38% | 44% |
| Autor do PR (self-review) | 23 | 15 | 26% | 4,3% | 8,7% | 4,3% | 39% | 17% | 74% | 13% | 33% | 4,3% | 87% |
```

- **Achados e PRs.** Achados conta as threads que o revisor abriu, e PRs, os PRs mergeados em que ele abriu pelo menos uma.
- **Fatias do fechamento.** Somam 100% por linha: corrigido, recusado, as duas metades do resolvido sem registro, alterado sem registro e ignorado. Sem classificador, o ignorado vira sem resposta e com resposta, sem veredito (veja [Sem classificador](#sem-classificador)). **Mudou o código** soma corrigido, resolvido com a linha alterada e alterado sem registro. É um sinal, não prova: a linha pode ter mudado por outro motivo.
- **Resolvido, dividido em dois.** *Resolvido, linha alterada* é a thread resolvida que também está desatualizada: provável correção. *Resolvido, sem mudança* é a thread resolvida com a linha intacta: provável dispensa. É o sinal mecânico mais forte de ruído de um bot. Quando uma pessoa respondeu, decidem antes o commit citado e depois o veredito do classificador: um `aceite` ou uma `recusa` levam a thread para corrigido ou recusado.
- **Resposta de bot não conta.** A resposta escrita por um bot, o próprio revisor ou outro, não é resposta de ninguém: a thread que só bots responderam fica com as flags resolvida e desatualizada. O veredito que o placar lê também deixa os bots de fora: o classificador dá um segundo veredito, só sobre as respostas de pessoas, então um "vou verificar" de uma pessoa seguido de um "Corrigido." de um bot não é correção. Por isso as fatias de um bot podem diferir da linha Bot do fechamento, que ainda lê as respostas de bot pelo veredito sobre todas as respostas. A thread com resposta de bot e de pessoa, classificada antes desse segundo veredito existir, é classificada de novo uma vez na próxima execução; com `--no-classify`, decidem as flags.
- **Com classificador.** *Tema grave* é a fatia dos achados classificados do revisor que caiu em tema grave, e *Graves ignorados*, a fatia desses que chegou ao merge sem decisão. O `--no-classify` não chama o classificador, mas ainda lê os temas que uma execução anterior deixou no cache, então essas colunas, e as duas de repetição, aparecem sempre que algum achado tem tema. Sem nenhum achado classificado, elas somem, e uma linha abaixo da tabela diz que dependem do classificador.
- **Repetição entre revisores.** *Repete* é a fatia dos achados classificados do revisor que repetem um achado aberto antes por outro revisor no mesmo PR. *Único* é a fatia dos que nenhum outro revisor apontou no PR. Dois achados apontam a mesma coisa pela [regra de duplicata](/pt-BR/comandos/status#duplicatas) do `status`: mesmo tema, mesmo arquivo e linhas a até 10 de distância, em cadeia (a perto de b e b perto de c juntam os três); a thread desatualizada conta pela linha em que foi aberta. Quem veio antes se decide pela hora do comentário de abertura: num PR em que o CodeRabbit aponta a linha 10 e o Copilot, depois, a linha 12 com o mesmo tema, o achado do Copilot repete e o do CodeRabbit não. Nenhum dos dois é único. Duas duplicatas de revisores diferentes abertas no mesmo instante empatam: nenhuma veio antes, então nenhuma conta em *Repete* nem em *Único*. Por isso as duas colunas não somam 100%: o resto são os achados que o revisor abriu primeiro e outro repetiu depois, e os empates.
- **Quem conta como outro revisor.** Cada bot, pelo login, e cada pessoa, pelo login, mesmo que as pessoas só apareçam nos grupos colegas e autor do PR. O bot que aponta duas vezes o mesmo ponto não repete ninguém. O colega que repete outro colega conta na linha Colegas: duas pessoas dizendo a mesma coisa é a repetição que a coluna mede, e a linha continua sem nome.

No `--json`, o campo `reviewerScorecard` traz uma entrada por linha, com contagens em vez de fatias: `reviewer` (o login do bot, ou `null` nos grupos de pessoas), `kind` (`bot`, `peer` ou `self`), `findings`, `prs`, `closure` (a contagem por estado, sem as respostas de bots, `total` e `repliedWithoutVerdict`), `resolvedChangedLine`, `resolvedUnchanged`, `changedCode`, `classified`, `grave`, `graveIgnored`, `repeats` e `unique`. Os dois últimos contam achados classificados, então, como o `grave`, ficam em 0 só quando não há achado classificado, nem no cache: com `--no-classify`, contam os temas que uma execução anterior deixou no cache.

### Temas

O tema de cada achado vem de uma taxonomia de 26 temas (`src/domain/taxonomy.ts`). O que não se encaixa vira um rótulo novo sugerido.

### PRs grandes

O `scan` lê, de cada PR, as primeiras 100 threads, os primeiros 20 comentários de cada thread e os últimos 100 commits. Quando um PR tem mais que isso, o relatório avisa logo abaixo do resumo: "N PRs tinham mais threads, comentários ou commits do que o scan lê". Nesses PRs, um "Corrigido em `<sha>`" ou "Fixed in `<sha>`" além do corte não é visto. O `status`, o `resolve` e o `reply` leem o PR inteiro.

### Review previsto por caminho

Lista os temas que aparecem pelo menos 2× mais num diretório do que no repositório todo, por exemplo "em `db/migrate`, 64% das threads são sobre migration". O caminho precisa de pelo menos 10 threads, e o tema de pelo menos 3. É a base do `apontiq preflight`.

## Regras do time

A seção mostra as regras que o time escreveu para os agentes e se o tema delas caiu no review depois. Vem depois do review previsto, e só aparece completa quando o scan roda dentro de um clone local do repositório analisado (o remote `origin` precisa ser o mesmo do `--repo`). Fora do clone, a seção diz que precisa dele, e o resto do relatório sai igual. No `--json`, o `teamRules` fica `{ "available": false, "reason": "no-local-clone", "repo": "dono/nome" }`; quando o git não consegue ler o histórico, o `reason` é `git-history-unreadable`, com `root` e `error`.

A mesma regra escrita em dois arquivos (AGENTS.md e CLAUDE.md) conta como duas regras, cada uma com a própria data de entrada e de remoção: apagá-la de um arquivo não a remove do outro. O histórico é lido com prefixos `a/` e `b/` fixos, então o `diff.noprefix` da configuração do dev não atrapalha.

```
## Regras do time

Regras adicionadas ao CLAUDE.md, ao AGENTS.md, às skills e a `.claude/rules/`, lidas do histórico git: 48 regras (6 removidas depois), 31 ligadas a um tema.

- AGENTS.md removido em 30/09/2026: 5 regras

- A regra "Comentário não afirma fato de outro arquivo sem spec." entrou em 21/08/2026 (CLAUDE.md, 3f2a9c1); o tema comentario-afirma-sem-trava passou de 1% (3 de 290 threads) para 3,4% (10 de 294), em 60 dias antes e depois.
```

- **De onde vêm as regras.** Do histórico git do `CLAUDE.md`, do `AGENTS.md` (na raiz ou em subpastas), das skills em `.claude/skills/**/SKILL.md` e das regras por área em `.claude/rules/**/*.md`. O front matter de um arquivo (o bloco que abre com `---` na primeira linha e fecha no `---` seguinte, onde o `.claude/rules/` guarda o `paths`) não é lido como regra. O Claude Code usa o `paths` para decidir quando carregar o arquivo; o Apontiq não o lê, então o [`preflight`](/pt-BR/comandos/preflight) continua casando a regra com o diff pelos caminhos citados no texto. Cada bullet, item numerado ou parágrafo que um commit adiciona ou edita vira uma regra, com a data e o SHA curto do commit. Títulos, blocos de código, tabelas, links soltos, chaves de front matter e linhas curtas ficam de fora, assim como o que não é regra: uma introdução que termina em dois-pontos ("Na pasta do serviço de cobrança:"), um caminho sozinho (`src/billing/invoice.ts`) e um comando sozinho (`npm test`, ou uma linha que começa com `npm`, `npx`, `pnpm`, `yarn`, `just`, `make`, `cargo`, `go`, `bundle`, `rails`, `python`, `pip`, `uv` ou `git`). "Rode `npm test` antes de abrir PR" continua sendo uma regra. Uma regra editada conta como regra nova na data da edição, e a versão anterior fica marcada como removida.
- **Tema da regra.** Uma chamada estruturada ao mesmo classificador do scan (`claude -p` ou `codex exec`, com o mesmo modelo), separada da classificação das threads e em lotes de 40 regras (com uma linha de progresso por lote, como nas threads), liga cada regra a um tema da taxonomia, a um rótulo novo (`outro`) ou a nenhum (`nenhum`, para descrições de comando e contexto). O resultado fica no cache, pelo hash do texto da regra e pela versão da taxonomia: a segunda execução não reclassifica regras iguais. Só vão ao classificador as regras que estiveram em vigor em algum momento da janela do scan (adicionadas antes do fim dela e não removidas antes do começo): num histórico longo, as removidas há meses não custam chamada nem entram no cálculo de efeito. Com `--no-classify`, só aparece o que já estava no cache.
- **Efeito.** Para cada regra com tema, compara a fatia do tema entre as threads classificadas nos 60 dias antes e nos 60 dias depois da data da regra. As duas janelas encolhem juntas para caber no período do scan, então têm sempre o mesmo tamanho. Só entram no markdown as regras com **pelo menos 20 threads classificadas em cada janela**; as outras ficam no `--json`. A diferença não prova que a regra causou a mudança.

Quando nenhuma regra tem threads suficientes, a seção diz isso: "_Nenhuma regra com dados suficientes: cada janela precisa de pelo menos 20 threads classificadas._". Quando um commit apaga um arquivo de regras inteiro (detectado no histórico, não por heurística), as remoções dele aparecem agrupadas numa linha "AGENTS.md removido em 30/09/2026: 5 regras", em vez de só engrossar a contagem de removidas. No `--json`, o campo `teamRules` traz `deletedFiles` (`file`, `removedAt`, `rules`), `unclassifiedInWindow` e todas as regras, com `file`, `sha`, `addedAt`, `removedAt`, `fileDeleted`, `theme`, `newLabel` e `effect` (`windowDays`, `before` e `after` com `threads`, `themeThreads` e `share`).

## Medição do preflight

A última seção mede o `apontiq preflight`: os temas previstos ainda caem no review?

```
## Preflight

7 de 120 PRs mergeados passaram por preflight: [#812](https://github.com/dono/nome/pull/812), [#809](https://github.com/dono/nome/pull/809), …

**Previstos que caíram:** 3 de 11 temas previstos (27%) apareceram no review mesmo assim.

| Tema | Caminhos | Com preflight | Sem preflight (linha de base) | |
|---|---|---|---|---|
| migration-schema | `db/migrate` | 1 de 5 PRs (20%) | 14 de 22 PRs (64%) | |
| autorizacao-tenant | `app/graphql/mutations` | 2 de 4 PRs (50%) | 9 de 17 PRs (53%) | poucos dados |
```

O scan lê as execuções registradas em `preflight-runs.json` no cache e liga cada PR mergeado da janela à execução mais recente antes do merge, pela branch de origem do PR ou por um head SHA que seja um dos commits do PR (o nome da branch sobrevive a um rebase; o SHA, a uma branch renomeada). Para esses PRs, compara os temas previstos com os temas das threads classificadas que o PR recebeu.

- **Previstos que caíram.** Quantos dos temas previstos apareceram no review mesmo assim, somando os PRs com preflight.
- **Por tema previsto.** Em quantos PRs com preflight o tema ainda apareceu numa thread dos caminhos previstos, contra a linha de base: os PRs sem preflight que receberam threads classificadas nesses mesmos caminhos, e em quantos deles o tema apareceu. Toda porcentagem vem com a contagem ao lado. Como o scan não lê os arquivos dos PRs, a linha de base só enxerga PRs que receberam alguma thread no caminho.
- **Poucos dados.** Com menos de 5 PRs de algum lado, a linha leva "poucos dados"; com menos de 5 PRs com preflight no total, a seção avisa que ainda não dá para concluir.

Sem nenhuma execução registrada, a seção é uma linha só, dizendo para rodar o `apontiq preflight` antes de abrir os PRs. Com execuções mas nenhum PR mergeado casado, ela diz isso em vez de mostrar números vazios. No `--json`, o campo `preflight` traz `runs`, `pullRequests`, `withPreflight` (por PR: `number`, `url`, `runAt`, `predicted`, `received`, `hits`), `predicted`, `hits`, `themes` (por tema: `theme`, `prefixes`, `withPreflight` e `baseline` com `prs` e `appeared`, e `enoughData`) e `minSample`.

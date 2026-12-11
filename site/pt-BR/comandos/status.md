# Fechamento de um PR: `apontiq status`

Mostra o que falta decidir num PR, em geral aberto: cada achado com o fechamento, o tema, a marca de grave, o link da thread e as duplicatas agrupadas. Pendentes vêm primeiro, com os graves no topo. A saída segue o [idioma](#idioma) da CLI.

```bash
apontiq status                        # PR aberto da branch atual
apontiq status 42 --repo dono/nome --model haiku
apontiq status 42 --json              # para scripts e agentes
```

```
# Achados do PR #1: Add invoice export

https://github.com/dono/nome/pull/1 · aberto · de ana

7 achados em 9 threads: 4 pendentes (2 graves) · 3 decididos (1 recusado, 1 resolvido sem registro, 1 alterado sem registro) · 2 grupos de duplicatas

Temas por claude-code:haiku.

## Pendentes (4)

- **GRAVE** · `autorizacao-tenant` · `app/graphql/mutations/export_invoices.rb:7` · bruno (colega) · [a-94181a2](https://github.com/dono/nome/pull/1#discussion_r1)
  `Company.find(company_id)` não verifica se o usuário atual pertence a essa empresa: qualquer usuário exporta faturas de…
- **GRAVE** · `quebra-de-contrato` · severidade alta (Major) · `app/graphql/mutations/export_invoices.rb:12` · coderabbitai (bot) · [a-b252de6](https://github.com/dono/nome/pull/1#discussion_r2)
  The export result cannot reach GraphQL clients.
- `sem-teto` · severidade alta (Major) · `app/graphql/mutations/export_invoices.rb:6` (desatualizada) · bruno (colega) · corrigido · [a-1f2dc84](https://github.com/dono/nome/pull/1#discussion_r3)
  `limit` é ignorado: a exportação não tem teto e pode carregar todas as faturas da empresa.
  - duplicata: `app/graphql/mutations/export_invoices.rb:8` · coderabbitai (bot) · pendente · [a-c0af099](https://github.com/dono/nome/pull/1#discussion_r4)
- `n-mais-1` · `app/graphql/mutations/export_invoices.rb:10` · bruno (colega) · [a-4bbae1d](https://github.com/dono/nome/pull/1#discussion_r5)
  `invoice.total` e `invoice.items.count` disparam uma query por fatura (N+1). Use `includes(:items)` ou agregue com `gro…
  - duplicata: `app/graphql/mutations/export_invoices.rb:9` · bruno (colega) · pendente · [a-9858060](https://github.com/dono/nome/pull/1#discussion_r6)

## Decididos (3)

- recusado · `nomeacao-estilo` · `app/graphql/mutations/export_invoices.rb:12` · bruno (colega) · [a-23615b6](https://github.com/dono/nome/pull/1#discussion_r7)
- resolvido sem registro · `migration-schema` · `db/migrate/20261207000000_add_status_to_invoices.rb:3` · bruno (colega) · [a-e395b30](https://github.com/dono/nome/pull/1#discussion_r8)
- alterado sem registro · `query-incorreta` · `app/graphql/mutations/export_invoices.rb:8` (desatualizada) · bruno (colega) · [a-4cd4cb4](https://github.com/dono/nome/pull/1#discussion_r9)
```

## Opções

| Opção | Padrão | O que faz |
|---|---|---|
| `[PR]` | PR aberto da branch atual | Número do PR, em qualquer estado |
| `--repo <dono/nome>` | remote `origin` | Repositório |
| `--classifier <nome>` | `claude` | `claude` ou `codex` |
| `--model <modelo>` | como no scan | Modelo do classificador |
| `--classifier-auth <modo>` | `subscription` | `subscription` ou `api-key`, como no [`scan`](/pt-BR/comandos/scan#opcoes) |
| `--no-classify` | — | Só o fechamento mecânico e o que já está no cache |
| `--json` | — | Saída em JSON, formato estável |
| `--post` | — | Publica o commit status `apontiq/fechamento` no head do PR (veja [Commit status](#post)) |
| `--dry-run` | — | Com `--post`, mostra o que seria publicado, sem publicar |

Se o `claude -p` ou o `codex exec` falha por autenticação (sem login, login não lido, sessão expirada, chave de API pedida), o `status` para no primeiro lote que falha assim, com a causa e o próximo passo. Ele sai com código 1 e não publica nenhum commit status, nem com `--post`:

```
$ apontiq status 42 --post
apontiq: O classificador não conseguiu entrar: claude -p sem login válido (Not logged in · Please run /login). Rode `claude` para entrar com a sua assinatura, ou use `--no-classify` para seguir só com o fechamento mecânico.
```

No Codex, o próximo passo é `codex login`. Com `--classifier-auth api-key`, a mensagem aponta a chave em vez do login, e sem credencial no ambiente o `status` para antes de ler o GitHub:

```
$ apontiq status 42 --classifier-auth api-key
apontiq: A classificação por chave de API não achou credencial no ambiente: defina a `ANTHROPIC_API_KEY` (ou `CLAUDE_CODE_USE_BEDROCK`, `CLAUDE_CODE_USE_VERTEX` ou `CLAUDE_CODE_USE_FOUNDRY` com as credenciais da nuvem), ou use `--classifier-auth subscription` para classificar pela assinatura.
```

Qualquer outro erro de lote segue como descrito em [Commit status](#post): a thread fica sem tema e o status falha fechado.

## Como o status decide

O fechamento segue as mesmas regras do scan ([ADR-0005](https://github.com/douglaskurotaki/apontiq/blob/main/docs/adr/0005-fechamento-mecanico-primeiro.md)), com uma diferença: num PR que ainda não foi mergeado, o achado sem decisão é **pendente**, não ignorado. Grave é um tema grave da taxonomia, um dos `graveThemes` do `.apontiq.json` ou a severidade mais alta que um bot escreveu no próprio comentário (veja [Severidade escrita pelo bot](#severidade-escrita-pelo-bot)). Tema e veredito usam o mesmo cache do scan, então só threads novas ou com respostas novas chamam o classificador: uma recusa registrada com `apontiq reply --refuse` numa thread já classificada aparece no `status` seguinte.

### Contagens

A unidade é o achado: um grupo de duplicatas é um achado só, no estado do grupo, e só a contagem de threads conta cada thread. **Decidido** é todo achado que já não pede decisão: corrigido, recusado, resolvido sem registro ou alterado sem registro. Pendentes mais decididos dão o total de achados. O cabeçalho, as seções (Pendentes e Decididos), o `summary` do `--json` e a descrição do `--post` saem da mesma conta, então os números batem entre si.

### Severidade escrita pelo bot

Os bots de review dizem a gravidade no próprio comentário, e o `status` e o `resolve` mostram esse valor ("severidade máxima (P0)", "severidade alta (Major)"). Formatos conhecidos: os selos P0 a P3 do Codex e as linhas Critical, Major, Minor e Trivial do CodeRabbit (formato novo e o antigo, `_⚠️ Potential issue_ | _🟠 Major_`). Vale só o comentário de abertura da thread, e só quando o autor é um bot: uma pessoa pode colar um selo. Só o nível mais alto (P0, Critical) torna o achado grave, mesmo num tema que não é grave; P1/Major e abaixo aparecem, mas não mudam o grave. Num grupo de duplicatas, vale a maior severidade entre as threads. A leitura não depende do classificador, então vale também com `--no-classify`. A decisão está no [ADR-0007](https://github.com/douglaskurotaki/apontiq/blob/main/docs/adr/0007-severidade-do-bot-como-sinal-de-grave.md).

### Duplicatas

**Duplicatas** são achados do mesmo PR com o mesmo tema, no mesmo arquivo, com linhas a até 10 de distância (em cadeia: 1–10 e 10–19 formam um grupo só). O mais antigo lidera o grupo. Achado sem tema nunca é duplicata. Thread desatualizada usa a linha em que foi aberta (`originalLine`). A linha do grupo mostra o estado do grupo: basta um membro sem decisão para o grupo ficar em Pendentes. O estado de cada membro fica na linha dele; o do líder aparece antes do link quando difere do estado do grupo (no exemplo, `a-1f2dc84` está corrigido, mas a duplicata `a-c0af099` mantém o grupo pendente).

### Saída `--json` {#json}

O `--json` devolve `schemaVersion: 2`, o `pullRequest` (número, título, url, estado, autor, `headSha` e `sameHeadPullRequests`, os números dos outros PRs abertos com o mesmo commit de cabeça), o `summary` e a lista `findings`, uma entrada por thread, na mesma ordem do markdown. O `summary` traz `threads`, `findings` (achados, com um grupo de duplicatas contado uma vez), `classified` (threads com tema), `byState` (achados por estado do grupo, nos seis estados, somando `findings`), `pending`, `decided`, `gravePending` (achados pendentes com thread grave) e `duplicateGroups`. Cada entrada traz `id` (`a-` mais 7 caracteres hex derivados do node id da thread, estável entre execuções), `threadId` (node id da thread no GitHub), `url`, `path`, `line`, `originalLine`, `reviewer`, `reviewerKind`, `state`, `theme`, `newLabel`, `verdict`, `grave`, `severity` (a severidade que o bot escreveu, `{ "level": "maxima" | "alta" | "media" | "baixa", "label": "máxima (P0)" }`, ou `null`), `summary`, `replies`, `createdAt`, `duplicateOf` (o `id` de quem lidera o grupo, ou `null`) e `groupState` (o estado do grupo de duplicatas a que o achado pertence, igual para o líder e as duplicatas, pela mesma regra do markdown e do `--post`: o primeiro estado na ordem dos seis, então um membro sem decisão mantém o grupo pendente; um achado sozinho tem o próprio estado). Campos novos podem aparecer; os existentes não mudam de nome nem somem dentro da mesma `schemaVersion`.

A `schemaVersion` passou de 1 para 2 em dois pontos: o `id` ganhou o prefixo `a-`, para não se confundir com um SHA de commit, e o `summary` passou a contar achados (na versão 1, `findings` e `byState` contavam threads; `threads`, `pending` e `decided` são novos).

## Idioma {#idioma}

O markdown, as linhas de progresso, os erros, a confirmação do `--post` e a descrição do commit status seguem o [idioma](/pt-BR/comandos/#idioma) da CLI: pt-BR com locale `pt*` ou `APONTIQ_LANG=pt-BR`, senão inglês. O que outras ferramentas leem não muda: o `--json` é idêntico, byte a byte, nos dois idiomas (chaves, estados como `pendente`, slugs de tema, `schemaVersion: 2`), e também o contexto do commit status, `apontiq/fechamento`, e o estado dele.

```
$ APONTIQ_LANG=en apontiq status 42 --post --dry-run
…
Status that would be published (--dry-run) on a1b2c3d: apontiq/fechamento · failure · 2 severe pending · 4 pending · 3 decided
```

A descrição no GitHub é a da última execução, então, num time em que cada pessoa usa um locale, ela muda de idioma conforme quem publicou por último. A [GitHub Action](/pt-BR/github-action#idioma) tem a própria entrada `language`, com inglês por padrão.

## Commit status: `--post` {#post}

Publica o fechamento do PR como um commit status, para o time ver (ou exigir) antes do merge. `apontiq status --post` publica, pela sua conta (o `gh` ou `GH_TOKEN`), um commit status com o contexto `apontiq/fechamento` no commit mais recente do PR.

```
$ apontiq status 42 --post
…
Status publicado em a1b2c3d: apontiq/fechamento · failure · 2 graves pendentes · 4 pendentes · 3 decididos

$ apontiq status 42 --post --dry-run
…
Status que seria publicado (--dry-run) em a1b2c3d: apontiq/fechamento · failure · 2 graves pendentes · 4 pendentes · 3 decididos
```

O estado é `failure` quando há ao menos um achado grave pendente e `success` caso contrário. Duplicatas contam uma vez. A descrição traz as contagens, no [idioma](#idioma) da CLI, e o link do status abre o PR. O contexto, `apontiq/fechamento`, é o mesmo em qualquer idioma.

Na dúvida, o status falha fechado. Se o classificador rodou e alguma thread ficou sem tema (um lote que falhou, um id que o modelo pulou), não dá para saber se ela é grave: o estado é `failure`, a descrição começa com quantas threads ficaram sem tema e o comando sai com código 1, também no `--dry-run`. Rode de novo: só as threads que faltam vão para o classificador.

```
Status publicado em a1b2c3d: apontiq/fechamento · failure · 1 thread sem tema · 4 pendentes · 3 decididos
1 thread ficou sem tema, então o status é failure: sem tema não se sabe se há grave. Rode de novo para classificar só o que faltou.
```

O status é do commit, não do PR. Quando outro PR aberto do repositório tem o mesmo commit de cabeça (dois PRs da mesma branch, por exemplo), os dois publicam no mesmo SHA e vale a última execução: um PR sem achados deixaria verde outro com um achado grave pendente. Por isso o estado é `failure`, a descrição começa pelo outro PR e o comando sai com código 1, também no `--dry-run`. Feche o outro PR ou faça este apontar para um commit de cabeça diferente, e rode de novo: só trocar de branch não basta quando a branch nova aponta para o mesmo commit, e um push numa branch que os dois PRs dividem muda a cabeça dos dois. Dois PRs legítimos da mesma branch (um backport para outra base, por exemplo) ficam os dois `failure` até um deles fechar. Um PR aberto que só contém o commit, com mais commits por cima (uma branch empilhada), não conta. Se não dá para ler os outros PRs logo antes de publicar, o status também sai `failure`, com essa causa primeiro ("não deu para conferir os outros PRs com este commit"), e o comando sai com código 1. Sem `--post`, o relatório diz o mesmo abaixo do link do PR. A decisão e o que ela deixa de fora estão no [ADR-0014](https://github.com/douglaskurotaki/apontiq/blob/main/docs/adr/0014-portao-falha-com-outro-pr-no-mesmo-commit.md).

```
$ apontiq status 42 --post
# Achados do PR #42: Add invoice export

https://github.com/acme/api/pull/42 · aberto · de ana

_Outro PR aberto, #57, tem este mesmo commit de cabeça: o `apontiq/fechamento` é do commit, não do PR, então o `--post` publica failure até o outro PR fechar ou este ter um commit de cabeça diferente._
…
Status publicado em a1b2c3d: apontiq/fechamento · failure · outro PR aberto tem este mesmo commit · PR #57 · 4 pendentes · 3 decididos
Outro PR aberto, #57, tem este mesmo commit de cabeça. O commit status é do commit, não do PR, e a execução de um PR sobrescreveria a do outro: o status é failure. Feche o outro PR ou faça este apontar para um commit de cabeça diferente, e rode de novo.
```

O GitHub aceita no máximo 140 caracteres na descrição. As causas de uma falha vêm primeiro, para um corte nunca as perder, e as quatro contagens cabem com folga nos dois idiomas. Os números dos outros PRs com o mesmo commit ficam entre as causas e as contagens, só os números inteiros que cabem, com `+N` para o resto (`PRs #100001, #100002, #100003, #100004 +16`).

- Só PR aberto: num PR mergeado ou fechado não há o que proteger, e o comando recusa com uma mensagem.
- `--dry-run` mostra o estado e a descrição sem chamar a API.
- Um novo push muda o head do PR, e o status anterior fica para trás. Rode o comando de novo depois de cada push ou de cada decisão.
- O PR é lido inteiro (todas as threads, todos os comentários de cada thread e todos os commits), então um "Corrigido em `<sha>`" ou "Fixed in `<sha>`" num comentário tardio ou o SHA de um commit antigo contam.
- Sem tema (`--no-classify` e cache vazio), o grave por tema não é detectado (o grave por severidade do bot continua valendo) e o status pode sair `success`. O comando avisa quando isso acontece.

### Aviso ou bloqueio

O comando publica os mesmos estados nos dois modos de `check.mode`. O que muda é o time marcar ou não o status como obrigatório. Para o **bloqueio**:

1. No repositório, abra **Settings → Branches** (ou **Rules → Rulesets**) e edite a regra da branch base, por exemplo `main`.
2. Marque **Require status checks to pass before merging**.
3. Em **Status checks that are required**, busque `apontiq/fechamento` e adicione. O nome só aparece na busca depois que algum PR do repositório já recebeu o status.
4. Salve. Um PR com `failure` passa a ficar com o merge bloqueado.

Para o **aviso**, deixe o status fora da lista de obrigatórios: ele aparece como falha nas checagens do PR, sem impedir o merge.

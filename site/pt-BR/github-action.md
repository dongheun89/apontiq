# GitHub Action: o fechamento em cada PR, sem instalar nada

Publica o `apontiq/fechamento` a cada revisão, comentário ou commit, sem rodar nada na máquina e sem servidor. A cada disparo ela instala o Apontiq pela fonte, restaura o cache de classificação, roda `apontiq status <PR> --post` e salva o cache. O status sai em nome do `github-actions[bot]`.

Crie `.github/workflows/apontiq.yml` no repositório do time:

```yaml
name: Apontiq

on:
  pull_request:
    types: [opened, synchronize, reopened]
  pull_request_review:
    types: [submitted, edited, dismissed]
  pull_request_review_comment:
    types: [created, edited, deleted]

permissions:
  statuses: write
  pull-requests: read
  contents: read

concurrency:
  group: apontiq-${{ github.event.pull_request.number }}
  cancel-in-progress: true

jobs:
  fechamento:
    runs-on: ubuntu-latest
    steps:
      - uses: douglaskurotaki/apontiq@v0.3.0
        with:
          anthropic-api-key: ${{ secrets.ANTHROPIC_API_KEY }}
```

A chave da Claude API é a escolha para repositório de time. Num repositório pessoal, o token da assinatura do Claude Code no `claude-code-oauth-token` também serve. Veja [Qual credencial usar](#qual-credencial-usar).

Este workflow é para repositório privado. Num público, use o workflow de [Repositório público](#repositorio-publico).

## Repositório público {#repositorio-publico}

Num repositório público, qualquer conta do GitHub comenta num PR. Quando a branch do PR está no próprio repositório, o evento roda com os secrets: com o workflow acima, cada comentário de fora roda uma classificação cobrada na chave do time (ou na assinatura). Além disso, com o `concurrency` no nível do workflow, esse evento cancela a execução em andamento. Num repositório privado, só quem tem acesso comenta, e o problema não existe.

Num repositório público, use este workflow:

```yaml
name: Apontiq

on:
  pull_request:
    types: [opened, synchronize, reopened]
  pull_request_review:
    types: [submitted, edited, dismissed]
  pull_request_review_comment:
    types: [created, edited, deleted]

permissions:
  statuses: write
  pull-requests: read
  contents: read

jobs:
  fechamento:
    if: >-
      github.event.pull_request.head.repo.full_name == github.repository && (
        github.event.action == 'synchronize' ||
        github.event.sender.type == 'Bot' ||
        github.event.sender.login == github.repository_owner ||
        contains(fromJSON('["OWNER", "MEMBER", "COLLABORATOR"]'),
          github.event.comment.author_association || github.event.review.author_association || github.event.pull_request.author_association)
      )
    concurrency:
      group: apontiq-${{ github.event.pull_request.number }}
      cancel-in-progress: true
    runs-on: ubuntu-latest
    steps:
      - uses: douglaskurotaki/apontiq@v0.3.0
        with:
          anthropic-api-key: ${{ secrets.ANTHROPIC_API_KEY }}
```

Em relação ao workflow do começo desta página:

- O `if` só roda o job em PR de uma branch do próprio repositório, e só num destes casos:
  - um push na branch do PR (`synchronize`), seja quem for que abriu o PR: para atualizar a branch de um PR deste repositório, pelo push ou pelo botão **Update branch**, é preciso permissão de escrita no repositório ([Update a pull request branch](https://docs.github.com/en/rest/pulls/pulls#update-a-pull-request-branch), [`synchronize` nos eventos de webhook](https://docs.github.com/en/webhooks/webhook-events-and-payloads#pull_request));
  - o autor do comentário, do review ou, no `opened` e no `reopened`, do PR é dono, membro ou colaborador (`author_association`);
  - o evento é do dono de um repositório pessoal ou de um app instalado no repositório (`sender.type == 'Bot'`, como um bot de review).

  Fora do `synchronize`, o evento não diz se quem o disparou tem acesso, então o `if` vai pelo autor: quando alguém com acesso edita, apaga ou descarta o comentário ou o review de uma conta de fora, o job também pula. E o `opened` e o `reopened` continuam indo pelo autor do PR, porque num repositório público quem só tem leitura abre um PR a partir de uma branch que já existe nele.
- O `concurrency` fica dentro do job: o evento que pula o job não entra no grupo, então não cancela a execução em andamento.

O que muda para o time: o comentário de uma conta de fora não roda o job, então o status fica como a última execução deixou. Se estava `success`, continua verde, e, se o status for obrigatório, o merge pode sair antes de esse comentário ser classificado. O próximo evento que passa pelo `if` classifica as threads que ficaram para trás. Isso inclui o comentário de fora, que chega ao classificador citado, como qualquer comentário ([O que vai para o modelo](/pt-BR/guia/privacidade#o-que-vai-para-o-modelo)). O classificador roda sem ferramentas, então um comentário não alcança a chave. O PR de fork pula o job (veja [Limitação: PR vindo de um fork](#limitacao-pr-vindo-de-um-fork)).

Uma conta de fora também abre um segundo PR a partir de uma branch que já existe no repositório. O review de um bot instalado, ou um push nessa branch, roda o job para esse PR também, e o status dele cai no mesmo commit do PR do time, porque o commit status é do commit. Por isso, enquanto outro PR aberto tem o mesmo commit de cabeça, o status é `failure` nos dois PRs, com o outro PR no começo da descrição, e o passo falha: a execução de um PR nunca deixa o outro verde. Fechar o PR a mais não roda o workflow: o próximo push, review ou comentário de revisão publica o fechamento de novo, ou refaça a última execução, como em [Resolver ou reabrir uma thread](#resolver-ou-reabrir-uma-thread). O lado do comando está em [Commit status](/pt-BR/comandos/status#post).

Um membro da organização com o vínculo privado pode chegar no `author_association` como uma conta de fora (`CONTRIBUTOR` ou `NONE`). Aí os comentários e os reviews dele não rodam o job, nem o `opened` e o `reopened` de um PR dele. Um push no PR dele roda o job do mesmo jeito. O GitHub não documenta esse comportamento, mas ele foi relatado em [apache/arrow#34381](https://github.com/apache/arrow/issues/34381). Para os eventos de um membro contarem, ele deixa o vínculo público: na página **People** da organização, escolhe **Public** na visibilidade ao lado do próprio nome ([Publicizing or hiding organization membership](https://docs.github.com/en/account-and-profile/how-tos/organization-membership/publicizing-or-hiding-organization-membership)).

## Fixar a versão

A Action não baixa o Apontiq do npm: ela roda a fonte do próprio ref. Com `@v0.3.0`, roda o código da 0.3.0, porque o workflow de release só publica uma tag igual à versão do `package.json`. As tags de versão (`vX.Y.Z`) começam na `v0.2.0` e não se movem: o repositório bloqueia apagar ou mover uma delas. O log começa com a versão que rodou, no [idioma](#idioma) do job (os exemplos de log desta página estão em pt-BR):

```text
Apontiq 0.3.0, rodando a fonte em /home/runner/work/_actions/douglaskurotaki/apontiq/v0.3.0.
```

Para fixar pelo commit, use o SHA completo no lugar da tag e deixe a versão num comentário:

```yaml
      - uses: douglaskurotaki/apontiq@dc9e43cadc6359b4b9c343ecca0187bbb28eb0b1 # v0.3.0
```

Para achar o SHA de outra versão:

```bash
git ls-remote https://github.com/douglaskurotaki/apontiq 'refs/tags/v0.2.0' 'refs/tags/v0.2.0^{}'
```

Uma tag anotada aparece em duas linhas, e o SHA do commit é o da linha terminada em `^{}`: a outra é o objeto da tag. Uma tag leve aparece numa linha só, que já é o commit.

Com o Dependabot para `github-actions` no repositório do time, as atualizações chegam como PR, e ele troca a tag ou o SHA junto com o comentário da versão:

```yaml
# .github/dependabot.yml
version: 2
updates:
  - package-ecosystem: github-actions
    directory: /
    schedule:
      interval: weekly
```

A partir da 1.0, a tag `v1` vai acompanhar a última versão 1.x.y: com `@v1`, o workflow recebe correções e recursos compatíveis sem trocar a referência. Na 0.x não há tag maior, porque uma versão minor ainda pode mudar o comportamento.

## Entradas

| Entrada | Padrão | O que faz |
|---|---|---|
| `anthropic-api-key` | — | Chave da Claude API, para repositório de time, a partir da 0.2.0. Com ela, as threads novas são classificadas pelo `claude -p` com `--classifier-auth api-key`, cobradas na conta da chave, a não ser que o ambiente do job ligue o `CLAUDE_CODE_USE_BEDROCK`, o `CLAUDE_CODE_USE_VERTEX`, o `CLAUDE_CODE_USE_FOUNDRY`, o `CLAUDE_CODE_USE_ANTHROPIC_AWS` ou o `CLAUDE_CODE_USE_ANTHROPIC_GOOGLE_CLOUD`, que o Claude Code põe na frente da chave (o log diz qual). Vence o `claude-code-oauth-token` |
| `claude-code-oauth-token` | — | Token da assinatura do Claude Code, para repositório pessoal. Com ele, as threads novas são classificadas pelo `claude -p` nessa assinatura. Sem ele nem a chave, a Action roda com `--no-classify` |
| `model` | `haiku` | Modelo usado na classificação |
| `language` | `en` | Idioma da descrição do commit status e do log do job: `en` ou `pt-BR`, a partir da 0.2.0 (veja [Idioma](#idioma)) |
| `github-token` | <code v-pre>${{ github.token }}</code> | Token que publica o status |
| `pull-request` | número do PR do evento | Só mude para chamar a Action fora dos eventos de PR |

## Idioma {#idioma}

A entrada `language` define o idioma da descrição do commit status e do log do job: `en` (o padrão) ou `pt-BR`. O padrão não segue o locale do runner, que não é o do time. A Action passa a entrada à CLI como `APONTIQ_LANG`, então o `status` imprime no mesmo [idioma](/pt-BR/comandos/#idioma).

```yaml
        with:
          anthropic-api-key: ${{ secrets.ANTHROPIC_API_KEY }}
          language: pt-BR
```

```text
apontiq/fechamento · failure · 1 severe pending · 3 pending · 2 decided      # language: en (padrão)
apontiq/fechamento · failure · 1 grave pendente · 3 pendentes · 2 decididos  # language: pt-BR
```

A Action escreve em inglês, a não ser com `language: pt-BR`. O idioma muda só a descrição: o contexto, `apontiq/fechamento`, e o estado (`success` ou `failure`) são os mesmos nos dois idiomas, então a regra de proteção de branch que exige o status continua valendo. Os exemplos de log desta página saem assim com `language: pt-BR`.

## Permissões

`statuses: write` publica o commit status; `pull-requests: read` lê as threads de review; `contents: read` é o mínimo para o workflow existir. Nada mais.

## Qual credencial usar {#qual-credencial-usar}

A Action classifica com o `claude -p` e aceita uma de duas credenciais. Como no próprio guia da Anthropic para o [Claude Code no GitHub Actions](https://code.claude.com/docs/en/github-actions), use:

| Repositório | Input | Secret | Quem paga |
|---|---|---|---|
| De um time ou de uma organização | `anthropic-api-key` | `ANTHROPIC_API_KEY`, uma chave do [Claude Console](https://platform.claude.com) | A conta da chave no Console, como uso de API |
| O seu, pessoal | `claude-code-oauth-token` | `CLAUDE_CODE_OAUTH_TOKEN`, do `claude setup-token` | O limite da sua assinatura |

O token da assinatura fica preso à assinatura de quem rodou o `claude setup-token`: num repositório de time, cada PR gasta o limite dessa pessoa, e a classificação para quando o token vence ou a pessoa sai. Com a chave, a Action roda `status --classifier-auth api-key` ([ADR-0010](https://github.com/douglaskurotaki/apontiq/blob/main/docs/adr/0010-chave-de-api-por-opcao.md)): só o `claude -p` do classificador recebe a chave. Com os dois inputs, vale a chave, como no próprio Claude Code, e o log avisa:

```text
Classificação pela chave de API (anthropic-api-key); o claude-code-oauth-token fica sem uso.
```

O modo vem dos inputs, não do `classifier.auth` do `.apontiq.json`: só o workflow sabe qual secret passou. Nos dois casos o `model` padrão é o `haiku`, o mais barato.

### Chave de API

1. No [Claude Console](https://platform.claude.com), crie uma chave para este repositório.
2. No repositório, abra **Settings → Secrets and variables → Actions → New repository secret**, com o nome `ANTHROPIC_API_KEY`, e cole a chave.
3. No workflow, passe o input `anthropic-api-key` com o secret `ANTHROPIC_API_KEY`, como no workflow do começo desta página.

Para vários repositórios, um secret da organização evita uma cópia por repositório.

### Token da assinatura

1. Na sua máquina, com o Claude Code instalado, rode `claude setup-token` e copie o token (`sk-ant-oat01-…`).
2. No repositório, abra **Settings → Secrets and variables → Actions → New repository secret**, com o nome `CLAUDE_CODE_OAUTH_TOKEN`, e cole o token.
3. No workflow do início desta página, troque a linha do `anthropic-api-key` por:

   ```yaml
             claude-code-oauth-token: ${{ secrets.CLAUDE_CODE_OAUTH_TOKEN }}
   ```

O token fica na sua conta: quem roda a classificação gasta o limite da sua assinatura.

### Codex e o login do ChatGPT

A Action só instala o Claude Code, então classifica sempre com o `claude`, diga o que disser o `classifier.provider`. Não leve o login do ChatGPT do Codex (`~/.codex/auth.json`) para o CI de um repositório público: a OpenAI reserva esse fluxo para automação privada de confiança e diz para não usá-lo em repositório público ou de código aberto ([autenticação em CI/CD](https://learn.chatgpt.com/docs/auth/ci-cd-auth)).

## Sem credencial

A Action funciona do mesmo jeito, com `--no-classify`: o status traz só as contagens do fechamento mecânico, e o log avisa que os graves não são detectados sem classificação (o status pode sair `success` mesmo com um grave pendente).

## Configuração do time

A Action roda sem checkout, então lê o `.apontiq.json` da branch base do PR pela API do GitHub (`GET /contents/.apontiq.json?ref=<SHA da base>`), nunca do código do PR: o autor do PR não consegue tirar temas graves nem quebrar o arquivo. O log diz de onde veio: `Configuração: .apontiq.json lido da branch base (abc1234) pela API do GitHub, não do código do PR.` Sem o arquivo na base, o log avisa e valem os padrões. Arquivo inválido na base (JSON quebrado, tema desconhecido) ou erro da API que não seja 404 falham o job com a causa no log, sem publicar o status. Mudar o `.apontiq.json` num PR só vale depois do merge. Por dentro, a Action grava o arquivo em `$RUNNER_TEMP/apontiq-config.json` e chama `apontiq status --config-file <caminho>`, uma flag interna que ignora o `.apontiq.json` local e não é para uso manual. Fora da Action, o comando continua lendo o arquivo da raiz do repositório.

## Versão do Claude Code

O passo de instalação fixa o pacote (`@anthropic-ai/claude-code@2.1.337` no `action.yml`), porque o Claude Code roda com a sua chave ou o token da sua assinatura no ambiente. Para atualizar, troque a versão nessa linha (`npm view @anthropic-ai/claude-code version` mostra a mais recente), leia o changelog e rode a Action num PR de teste antes de fixar uma tag.

## Cache

O cache de classificação fica no `actions/cache`, com uma chave rolante por repositório e PR (`apontiq-<dono>/<nome>-pr<N>-<execução>`): cada execução restaura a entrada mais recente e salva uma nova, mesmo quando o passo falha, e só threads novas ou com respostas novas chamam o `claude`. O Actions só deixa um PR restaurar o cache criado por ele mesmo ou pela branch padrão.

## Modo aviso

O status é um aviso: o merge só fica bloqueado se o time marcar `apontiq/fechamento` como obrigatório (veja [Aviso ou bloqueio](/pt-BR/comandos/status#aviso-ou-bloqueio)). Se um lote de classificação falhar, o status sai `failure` com quantas threads ficaram sem tema, e o passo falha; a próxima execução classifica só o que faltou. Se outro PR aberto tiver o mesmo commit de cabeça, o status também sai `failure`, com o número desse PR, e o passo falha (veja [Repositório público](#repositorio-publico)).

## Resolver ou reabrir uma thread {#resolver-ou-reabrir-uma-thread}

Resolver ou reabrir uma thread não roda o workflow: o GitHub não tem [gatilho de workflow](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows) para isso, e nem `pull_request`, nem `pull_request_review`, nem `pull_request_review_comment` disparam. O fechamento conta a thread resolvida ([ADR-0005](https://github.com/douglaskurotaki/apontiq/blob/main/docs/adr/0005-fechamento-mecanico-primeiro.md)), então até a próxima execução o `apontiq/fechamento` fica com o estado da última:

- uma thread grave resolvida continua com `failure` e segura o merge, se o status for obrigatório;
- uma thread grave reaberta sem comentário volta a ficar pendente, mas o status continua `success`.

O próximo push, review ou comentário de revisão (na linha do código) atualiza o status; um comentário geral no PR não atualiza, porque `issue_comment` não é gatilho. No workflow de [repositório público](#repositorio-publico), o review ou o comentário de revisão só vale quando vem de quem tem acesso. Para atualizá-lo na hora, refaça a última execução do PR: o `status` lê as threads de novo e publica o estado atual no commit de cabeça do PR, não no commit do evento original. Ele lê o `.apontiq.json` da branch base no commit do evento original, então uma configuração mudada depois não é aplicada: para aplicá-la, gere uma execução nova, com um push, um review ou um comentário de revisão.

```bash
gh run list --workflow apontiq.yml --branch <branch do PR> --limit 5 --json databaseId,event,conclusion,displayTitle
gh run rerun <id>
```

O `<id>` é o `databaseId` da execução escolhida, e o `--workflow` recebe o nome do arquivo do workflow. **Re-run all jobs**, na página da execução na aba **Actions**, faz o mesmo. Só quem tem escrita no repositório pode refazer uma execução, e o GitHub só permite até 30 dias depois dela ([Re-running workflows and jobs](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/re-run-workflows-and-jobs)). No workflow de [repositório público](#repositorio-publico), o re-run repete o `if` sobre o evento original, então escolha uma execução em que o job rodou: uma com `conclusion` `success`, não `skipped`.

## Limitação: PR vindo de um fork {#limitacao-pr-vindo-de-um-fork}

O GitHub não entrega secrets nem escrita ao `pull_request` de um fork. Nesse caso a Action roda com `--no-classify` e, como o token é somente leitura, não publica o status: o fechamento aparece só no log do job. No workflow de [repositório público](#repositorio-publico), o PR de fork pula o job. Não troque o gatilho por `pull_request_target` para contornar isso: ele roda com secrets e escrita sobre código que não é do time.

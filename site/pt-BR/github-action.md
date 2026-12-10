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
      - uses: douglaskurotaki/apontiq@v0.1.2
        with:
          claude-code-oauth-token: ${{ secrets.CLAUDE_CODE_OAUTH_TOKEN }}
```

Num repositório de time, a chave da Claude API no `anthropic-api-key` é a melhor escolha, a partir da primeira versão depois da 0.1.2: a `@v0.1.2` ainda não conhece esse input e, só com a chave, roda com `--no-classify`. Veja [Qual credencial usar](#qual-credencial-usar).

## Fixar a versão

A Action não baixa o Apontiq do npm: ela roda a fonte do próprio ref. Com `@v0.1.2`, roda o código da 0.1.2, porque o workflow de release só publica uma tag igual à versão do `package.json`. As tags de versão (`vX.Y.Z`) não se movem: o repositório bloqueia apagar ou mover uma delas. A partir da 0.1.2, o log começa com a versão que rodou (os exemplos de log desta página estão em pt-BR; veja [Idioma](#idioma)):

```text
Apontiq 0.1.2, rodando a fonte em /home/runner/work/_actions/douglaskurotaki/apontiq/v0.1.2.
```

Para fixar pelo commit, use o SHA completo no lugar da tag e deixe a versão num comentário:

```yaml
      - uses: douglaskurotaki/apontiq@d8ab5fd280f785d284a1ee51085e0ccba53e3380 # v0.1.2
```

Para achar o SHA de outra versão:

```bash
git ls-remote https://github.com/douglaskurotaki/apontiq 'refs/tags/v0.1.1' 'refs/tags/v0.1.1^{}'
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
| `anthropic-api-key` | — | Chave da Claude API, para repositório de time, a partir da primeira versão depois da 0.1.2. Com ela, as threads novas são classificadas pelo `claude -p` com `--classifier-auth api-key`, cobradas na conta da chave, a não ser que o ambiente do job ligue o `CLAUDE_CODE_USE_BEDROCK`, o `CLAUDE_CODE_USE_VERTEX` ou o `CLAUDE_CODE_USE_FOUNDRY`, que o Claude Code põe na frente da chave (o log diz qual). Vence o `claude-code-oauth-token` |
| `claude-code-oauth-token` | — | Token da assinatura do Claude Code, para repositório pessoal. Com ele, as threads novas são classificadas pelo `claude -p` nessa assinatura. Sem ele nem a chave, a Action roda com `--no-classify` |
| `model` | `haiku` | Modelo usado na classificação |
| `language` | `en` | Idioma da descrição do commit status e do log do job: `en` ou `pt-BR`, a partir da primeira versão depois da 0.1.2 (veja [Idioma](#idioma)) |
| `github-token` | <code v-pre>${{ github.token }}</code> | Token que publica o status |
| `pull-request` | número do PR do evento | Só mude para chamar a Action fora dos eventos de PR |

## Idioma {#idioma}

A entrada `language` define o idioma da descrição do commit status e do log do job: `en` (o padrão) ou `pt-BR`. O padrão não segue o locale do runner, que não é o do time. A Action passa a entrada à CLI como `APONTIQ_LANG`, então o `status` imprime no mesmo [idioma](/pt-BR/comandos/#idioma).

```yaml
        with:
          claude-code-oauth-token: ${{ secrets.CLAUDE_CODE_OAUTH_TOKEN }}
          language: pt-BR
```

```text
apontiq/fechamento · failure · 1 severe pending · 3 pending · 2 decided      # language: en (padrão)
apontiq/fechamento · failure · 1 grave pendente · 3 pendentes · 2 decididos  # language: pt-BR
```

Até a 0.1.2, a Action escrevia sempre em pt-BR. A partir da primeira versão depois da 0.1.2, ela escreve em inglês, a não ser com `language: pt-BR`, então atualizar muda a descrição que o time vê em cada PR. Só a descrição muda: o contexto, `apontiq/fechamento`, e o estado (`success` ou `failure`) são os mesmos nos dois idiomas, então a regra de proteção de branch que exige o status continua valendo. Os exemplos de log desta página saem assim com `language: pt-BR`.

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
3. No workflow, troque a linha do `claude-code-oauth-token` pelo input `anthropic-api-key`, com o secret `ANTHROPIC_API_KEY`. O input chega na primeira versão depois da 0.1.2: fixe a Action nessa versão.

Para vários repositórios, um secret da organização evita uma cópia por repositório.

### Token da assinatura

1. Na sua máquina, com o Claude Code instalado, rode `claude setup-token` e copie o token (`sk-ant-oat01-…`).
2. No repositório, abra **Settings → Secrets and variables → Actions → New repository secret**, com o nome `CLAUDE_CODE_OAUTH_TOKEN`, e cole o token.
3. Passe o token à Action com `claude-code-oauth-token`, como no workflow do início desta página.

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

O status é um aviso: o merge só fica bloqueado se o time marcar `apontiq/fechamento` como obrigatório (veja [Aviso ou bloqueio](/pt-BR/comandos/status#aviso-ou-bloqueio)). Se um lote de classificação falhar, o status sai `failure` com quantas threads ficaram sem tema, e o passo falha; a próxima execução classifica só o que faltou.

## Limitação: PR vindo de um fork

O GitHub não entrega secrets nem escrita ao `pull_request` de um fork. Nesse caso a Action roda com `--no-classify` e, como o token é somente leitura, não publica o status: o fechamento aparece só no log do job. Não troque o gatilho por `pull_request_target` para contornar isso: ele roda com secrets e escrita sobre código que não é do time.

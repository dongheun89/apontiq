# GitHub Action: o fechamento em cada PR, sem instalar nada

Publica o `apontiq/fechamento` a cada revisão, comentário ou commit, sem rodar nada na máquina, sem servidor e sem crédito de API. A cada disparo ela instala o Apontiq pela fonte, restaura o cache de classificação, roda `apontiq status <PR> --post` e salva o cache. O status sai em nome do `github-actions[bot]`.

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
      - uses: douglaskurotaki/apontiq@v0.1.1
        with:
          claude-code-oauth-token: ${{ secrets.CLAUDE_CODE_OAUTH_TOKEN }}
```

## Fixar a versão

A Action não baixa o Apontiq do npm: ela roda a fonte do próprio ref. Com `@v0.1.1`, roda o código da 0.1.1, porque o workflow de release só publica uma tag igual à versão do `package.json`. As tags de versão (`vX.Y.Z`) não se movem: o repositório bloqueia apagar ou mover uma delas. Nas versões depois da 0.1.1, o log começa com a versão que rodou:

```text
Apontiq 0.2.0, rodando a fonte em /home/runner/work/_actions/douglaskurotaki/apontiq/v0.2.0.
```

Para fixar pelo commit, use o SHA completo no lugar da tag e deixe a versão num comentário:

```yaml
      - uses: douglaskurotaki/apontiq@1c9bce14697bbf75b89ac1a1bc2bf6734cd36dd2 # v0.1.1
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
| `claude-code-oauth-token` | — | Token da assinatura do Claude Code. Com ele, as threads novas são classificadas pelo `claude -p`. Sem ele, a Action roda com `--no-classify` |
| `model` | `haiku` | Modelo usado na classificação |
| `github-token` | <code v-pre>${{ github.token }}</code> | Token que publica o status |
| `pull-request` | número do PR do evento | Só mude para chamar a Action fora dos eventos de PR |

## Permissões

`statuses: write` publica o commit status; `pull-requests: read` lê as threads de review; `contents: read` é o mínimo para o workflow existir. Nada mais.

## Token da assinatura

A classificação usa a sua assinatura do Claude Code, não uma chave de API ([ADR-0002](https://github.com/douglaskurotaki/apontiq/blob/main/docs/adr/0002-classificacao-pela-assinatura-do-claude-code.md)); a Action nunca lê `ANTHROPIC_API_KEY`. Quem é dono do repositório gera o token uma vez:

1. Na sua máquina, com o Claude Code instalado, rode `claude setup-token` e copie o token (`sk-ant-oat01-…`).
2. No repositório, abra **Settings → Secrets and variables → Actions → New repository secret**, com o nome `CLAUDE_CODE_OAUTH_TOKEN`, e cole o token.

O token fica na sua conta: quem roda a classificação gasta o limite da sua assinatura. Por isso o `model` padrão é o `haiku`.

## Sem o secret

A Action funciona do mesmo jeito, com `--no-classify`: o status traz só as contagens do fechamento mecânico, e o log avisa que os graves não são detectados sem classificação (o status pode sair `success` mesmo com um grave pendente).

## Configuração do time

A Action roda sem checkout, então lê o `.apontiq.json` da branch base do PR pela API do GitHub (`GET /contents/.apontiq.json?ref=<SHA da base>`), nunca do código do PR: o autor do PR não consegue tirar temas graves nem quebrar o arquivo. O log diz de onde veio: `Configuração: .apontiq.json lido da branch base (abc1234) pela API do GitHub, não do código do PR.` Sem o arquivo na base, o log avisa e valem os padrões. Arquivo inválido na base (JSON quebrado, tema desconhecido) ou erro da API que não seja 404 falham o job com a causa no log, sem publicar o status. Mudar o `.apontiq.json` num PR só vale depois do merge. Por dentro, a Action grava o arquivo em `$RUNNER_TEMP/apontiq-config.json` e chama `apontiq status --config-file <caminho>`, uma flag interna que ignora o `.apontiq.json` local e não é para uso manual. Fora da Action, o comando continua lendo o arquivo da raiz do repositório.

## Versão do Claude Code

O passo de instalação fixa o pacote (`@anthropic-ai/claude-code@2.1.337` no `action.yml`), porque o job roda com o token da sua assinatura no ambiente. Para atualizar, troque a versão nessa linha (`npm view @anthropic-ai/claude-code version` mostra a mais recente), leia o changelog e rode a Action num PR de teste antes de fixar uma tag.

## Cache

O cache de classificação fica no `actions/cache`, com uma chave rolante por repositório e PR (`apontiq-<dono>/<nome>-pr<N>-<execução>`): cada execução restaura a entrada mais recente e salva uma nova, mesmo quando o passo falha, e só threads novas ou com respostas novas chamam o `claude`. O Actions só deixa um PR restaurar o cache criado por ele mesmo ou pela branch padrão.

## Modo aviso

O status é um aviso: o merge só fica bloqueado se o time marcar `apontiq/fechamento` como obrigatório (veja [Aviso ou bloqueio](/pt-BR/comandos/status#aviso-ou-bloqueio)). Se um lote de classificação falhar, o status sai `failure` com quantas threads ficaram sem tema, e o passo falha; a próxima execução classifica só o que faltou.

## Limitação: PR vindo de um fork

O GitHub não entrega secrets nem escrita ao `pull_request` de um fork. Nesse caso a Action roda com `--no-classify` e, como o token é somente leitura, não publica o status: o fechamento aparece só no log do job. Não troque o gatilho por `pull_request_target` para contornar isso: ele roda com secrets e escrita sobre código que não é do time.

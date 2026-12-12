# Dados e privacidade

O que um time precisa saber antes de rodar o Apontiq num repositório da empresa. Não há servidor do Apontiq: tudo roda na máquina de quem usa (ou no runner da [GitHub Action](/pt-BR/github-action)), com as contas e assinaturas dessa pessoa ([ADR-0009](https://github.com/douglaskurotaki/apontiq/blob/main/docs/adr/0009-sem-servidor-por-enquanto.md)).

## O que vai para o modelo

A classificação roda no Claude Code do dev (`claude -p`), ou no Codex (`codex exec`) com `--classifier codex`. O texto sai para a Anthropic ou para a OpenAI, como em qualquer uso dessas ferramentas. **Para repositórios da empresa, confirme antes se isso é permitido.**

| Comando | O que o modelo recebe |
|---|---|
| `scan`, `status`, `resolve` | Por thread: o caminho do arquivo, o papel de quem comentou (autor do PR, colega ou bot, sem o login), o comentário de abertura (até 1.500 caracteres), as 3 respostas mais recentes e, se nenhuma for de pessoa, a resposta de pessoa mais recente (até 500 cada), já com a [limpeza do texto](/pt-BR/guia/como-funciona#texto-dos-comentarios) |
| `scan` dentro de um clone | Também as Regras do time: o texto de cada regra (até 600 caracteres) e o arquivo de origem |
| `--no-classify` | Nada para classificar. Com `--run`, o brief ainda vai para o agente ([`--run`](/pt-BR/comandos/run)) |
| `preflight`, `reply`, `init` | Nada: não chamam modelo |
| `preflight --run`, `resolve --run` | O brief vai para o agente do dev, que roda no repositório e lê os arquivos para editar ([`--run`](/pt-BR/comandos/run)) |

O classificador não recebe os arquivos do repositório nem o diff. Um trecho de código escrito no próprio comentário, como um bloco `suggestion` fora de `<details>`, vai junto com o texto. Rodar de novo só manda ao classificador o que ainda não está no cache: threads novas, threads que ganharam ou perderam respostas, e Regras do time novas. A thread com resposta de bot e de pessoa, classificada antes do veredito só sobre as respostas de pessoas existir, vai mais uma vez no próximo `scan`. A thread em que uma pessoa respondeu, mas as 3 respostas mais recentes são todas de bots, classificada antes de a resposta da pessoa ir junto, vai mais uma vez no próximo `scan` ou `status`. O `--reclassify` do `scan` e uma mudança de versão da taxonomia mandam de novo o que já tinha sido classificado.

**Por padrão, a conta usada é a assinatura.** O Apontiq tira do ambiente de cada chamada as variáveis que fazem uma das CLIs cobrar numa conta de API ou de nuvem, para que nada seja cobrado como uso de API ou de nuvem: no Claude, `ANTHROPIC_API_KEY`, `ANTHROPIC_AUTH_TOKEN`, as variáveis do Bedrock, do Vertex e do Foundry (`CLAUDE_CODE_USE_BEDROCK`, `CLAUDE_CODE_USE_VERTEX`, `CLAUDE_CODE_USE_FOUNDRY` e as credenciais, a região e o projeto que elas usam), as do Claude Platform on AWS e do Claude Models on Google Cloud (Anthropic managed) (`CLAUDE_CODE_USE_ANTHROPIC_AWS`, `CLAUDE_CODE_USE_ANTHROPIC_GOOGLE_CLOUD` e a chave de API, o workspace, o projeto e a localização que elas usam: `ANTHROPIC_AWS_API_KEY`, `ANTHROPIC_AWS_WORKSPACE_ID`, `ANTHROPIC_GOOGLE_CLOUD_PROJECT`, `GOOGLE_CLOUD_PROJECT`, `ANTHROPIC_GOOGLE_CLOUD_WORKSPACE_ID` e `ANTHROPIC_GOOGLE_CLOUD_LOCATION`, além das credenciais da AWS e do Google, as mesmas do Bedrock e do Vertex) e as do perfil e da federação da Anthropic (`ANTHROPIC_PROFILE`, `ANTHROPIC_FEDERATION_RULE_ID`, `ANTHROPIC_ORGANIZATION_ID` e a pasta de perfis, o token de identidade, a conta de serviço e o workspace que elas usam: `ANTHROPIC_CONFIG_DIR`, `ANTHROPIC_IDENTITY_TOKEN_FILE`, `ANTHROPIC_IDENTITY_TOKEN`, `ANTHROPIC_SERVICE_ACCOUNT_ID` e `ANTHROPIC_WORKSPACE_ID`); no Codex, `OPENAI_API_KEY`, `CODEX_API_KEY` e as da identidade de workload (`OPENAI_FEDERATION_RULE_ID` e `OPENAI_IDENTITY_TOKEN_FILE`). O login da assinatura (inclusive o `CLAUDE_CODE_OAUTH_TOKEN`) fica. O Claude Code recebe também o `ANTHROPIC_CONFIG_DIR` apontando para uma pasta vazia criada para a execução na pasta temporária do sistema, com nome aleatório e acessível só pelo seu usuário, e apagada quando a chamada termina. Assim, um perfil de federação ativo salvo em `~/.config/anthropic` também não vem antes da assinatura. Para cobrar numa chave de API, veja [Classificar com chave de API](#modo-api-key).

**Nenhum modelo ou agente recebe o token do GitHub.** `GH_TOKEN`, `GITHUB_TOKEN`, `GH_ENTERPRISE_TOKEN` e `GITHUB_ENTERPRISE_TOKEN` saem do ambiente dos classificadores e do agente do `--run`: o texto dos comentários chega ao modelo e não pode usá-lo para alcançar o GitHub.

**O agente do `--run` recebe só uma lista do que passa do seu ambiente** ([ADR-0013](https://github.com/douglaskurotaki/apontiq/blob/main/docs/adr/0013-agente-do-run-so-com-lista-do-que-passa.md)), e não uma cópia do ambiente do seu shell. O que está fora da lista, como `NPM_TOKEN`, `DATABASE_URL` ou as credenciais de um provedor de nuvem, fica fora. Os nomes valem em qualquer caixa, então `https_proxy` e o `Path` do Windows também passam. Os tokens do GitHub e as credenciais de API de cima nunca passam, mesmo que alguém os ponha na lista.

| Agente | O que passa |
|---|---|
| Os dois | `PATH`, `HOME`, `USER`, `LOGNAME`, `SHELL`, `TMPDIR`, `TMP`, `TEMP`, `TERM`, `COLORTERM`, `NO_COLOR`, `FORCE_COLOR`, `TZ`, `LANG` e todo `LC_*`; `XDG_CONFIG_HOME`, `XDG_DATA_HOME`, `XDG_CACHE_HOME`, `XDG_STATE_HOME` e `XDG_RUNTIME_DIR`; `HTTP_PROXY`, `HTTPS_PROXY`, `NO_PROXY`, `NODE_EXTRA_CA_CERTS`, `SSL_CERT_FILE` e `SSL_CERT_DIR`; `DO_NOT_TRACK`; no Windows, `SYSTEMROOT`, `APPDATA`, `LOCALAPPDATA`, `USERPROFILE`, `COMSPEC` e `PATHEXT`, mais o `NoDefaultCurrentDirectoryInExePath`, que o Apontiq define, com o `PATH` reduzido às entradas absolutas ([`--run`](/pt-BR/comandos/run)) |
| Claude Code | `CLAUDE_CONFIG_DIR` e `CLAUDE_CODE_OAUTH_TOKEN`; `ANTHROPIC_CONFIG_DIR`, que o Apontiq aponta para uma pasta vazia criada para a execução, como acima; as da [rede corporativa](https://code.claude.com/docs/en/network-config), `CLAUDE_CODE_CERT_STORE`, `CLAUDE_CODE_CLIENT_CERT`, `CLAUDE_CODE_CLIENT_KEY` e `CLAUDE_CODE_CLIENT_KEY_PASSPHRASE`; `DISABLE_TELEMETRY`, `DISABLE_ERROR_REPORTING` e `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC` |
| Codex | `CODEX_HOME`, `CODEX_CA_CERTIFICATE` e `ALL_PROXY` |

O Codex roda comandos que podem ler o ambiente dele, então não recebe token de login: usa o login salvo em `CODEX_HOME`. Se você autentica o Codex pelo `CODEX_ACCESS_TOKEN`, grave-o antes, passando o token pelo stdin: `printf '%s' "$CODEX_ACCESS_TOKEN" | codex login --with-access-token`. A lista cobre o ambiente. Nos arquivos, os comandos do Codex leem só o repositório e o mínimo do sistema, nunca a sua home (`~/.npmrc`, `~/.aws`, `~/.ssh`) nem as pastas temporárias do sistema (`/tmp`, `/var/tmp`, `$TMPDIR`) fora do repositório, com o Codex 0.156.0 ou mais novo: veja o [`--run`](/pt-BR/comandos/run).

**As chamadas rodam isoladas.**

- `claude -p` usa `--safe-mode` (sem CLAUDE.md, skills, hooks ou MCP) e `--tools ""`, a partir de um diretório temporário.
- `codex exec` usa `--sandbox read-only`, `-c 'approval_policy="never"'`, `--ephemeral`, `--ignore-user-config` e `--ignore-rules`, a partir de um diretório temporário. Com o `never`, o Codex não pede aprovação e recusa qualquer pedido de sair do sandbox.
- O `--run` é a única chamada que roda no repositório, e por isso só edita arquivos: nada de commit, push ou acesso ao GitHub ([ADR-0006](https://github.com/douglaskurotaki/apontiq/blob/main/docs/adr/0006-run-so-edita.md)).

## Classificar com chave de API {#modo-api-key}

Quando a assinatura não serve (um time que paga pelo Claude Console, pelo Amazon Bedrock, pelo Claude Platform on AWS, pelo Google Vertex AI, pelo Claude Models on Google Cloud ou pelo Microsoft Foundry, ou um segredo de CI compartilhado), peça explicitamente com `"classifier": { "auth": "api-key" }` no `.apontiq.json` ou `--classifier-auth api-key` no `scan`, no `status` e no `resolve`. A flag vence o arquivo nos dois sentidos, e `--classifier-auth subscription` volta para a assinatura ([ADR-0010](https://github.com/douglaskurotaki/apontiq/blob/main/docs/adr/0010-chave-de-api-por-opcao.md)).

```bash
export ANTHROPIC_API_KEY=...          # ou CLAUDE_CODE_USE_BEDROCK=1 com as suas credenciais da AWS
apontiq scan --classifier-auth api-key
```

- Só o classificador mantém uma credencial, e só a do próprio provedor: `ANTHROPIC_API_KEY`, `ANTHROPIC_AUTH_TOKEN`, as variáveis do Bedrock, do Vertex, do Foundry, do Claude Platform on AWS e do Claude Models on Google Cloud e as do perfil e da federação da Anthropic no Claude; `CODEX_API_KEY`, `OPENAI_API_KEY` e as da identidade de workload no Codex. A chamada é cobrada nessa chave ou conta. O `codex exec` só lê a `CODEX_API_KEY`, então, só com a `OPENAI_API_KEY`, o Apontiq a entrega com esse nome.
- Um perfil nomeado em `ANTHROPIC_PROFILE`, ou a `ANTHROPIC_FEDERATION_RULE_ID` junto com a `ANTHROPIC_ORGANIZATION_ID`, conta como credencial do Claude; no Codex, a `OPENAI_FEDERATION_RULE_ID` junto com a `OPENAI_IDENTITY_TOKEN_FILE`.
- O classificador perde o token da assinatura do próprio provedor (`CLAUDE_CODE_OAUTH_TOKEN` no Claude, `CODEX_ACCESS_TOKEN` no Codex), para a chamada nunca ser cobrada na assinatura. O Claude Code escolheria esse token antes de um perfil ou de uma federação.
- O agente do `--run` nunca recebe chave, em nenhum modo: ele roda pelo login da assinatura.
- Os tokens do GitHub continuam fora, e a chamada mantém as mesmas flags e o mesmo isolamento de cima. O `--bare` nunca entra.
- Sem nenhum jeito de autenticar no ambiente (chave, perfil, federação ou chave de provedor de nuvem ligada), o comando para antes de ler o GitHub ou de chamar o modelo. A checagem só vê que há um caminho configurado: se a credencial dele funciona, o Claude Code ou o Codex descobre no primeiro lote. Sem nenhum caminho, a mensagem é:

```text
apontiq: A classificação por chave de API não achou credencial no ambiente: defina a `ANTHROPIC_API_KEY` (ou `CLAUDE_CODE_USE_BEDROCK`, `CLAUDE_CODE_USE_VERTEX` ou `CLAUDE_CODE_USE_FOUNDRY` com as credenciais da nuvem), ou use `--classifier-auth subscription` para classificar pela assinatura.
```

## O que fica em cache local

O cache fica fora do repositório analisado, por repositório:

| Variável | Caminho |
|---|---|
| padrão | `~/.cache/apontiq/<dono>/<nome>` |
| `XDG_CACHE_HOME` definido | `$XDG_CACHE_HOME/apontiq/<dono>/<nome>` |
| `APONTIQ_CACHE_DIR` definido | `$APONTIQ_CACHE_DIR/<dono>/<nome>` |

| Arquivo | Conteúdo |
|---|---|
| `pull-requests/` | PRs mergeados lidos pelo `scan`, um arquivo por PR (`<número>.json`) com as threads e o texto dos comentários, e o `progress.json`, de onde o próximo `scan` continua. Substitui o `pull-requests.json` único das versões anteriores |
| `classifications.json` | Tema e vereditos de cada thread (sobre todas as respostas e só sobre as de pessoas), com o classificador, a versão da taxonomia, a impressão das respostas e a versão da regra que escolhe as respostas enviadas |
| `rule-classifications.json` | Tema de cada Regra do time, pelo hash do texto |
| `preflight-runs.json` | Cada execução do `preflight`: branch, head SHA, base, temas previstos e horário |

Apagar a pasta do repositório no cache apaga tudo o que o Apontiq guardou sobre ele; a próxima execução busca e classifica de novo. Na [GitHub Action](/pt-BR/github-action), o cache fica no `actions/cache` do próprio repositório.

Nada é gravado no repositório analisado, a não ser pelo [`init`](/pt-BR/comandos/init), que grava `.apontiq.json`, `.claude/skills/apontiq/SKILL.md` e o bloco do `AGENTS.md`, e pelo agente de um `--run`, que edita a árvore de trabalho sem commitar. O `--out` do [`scan`](/pt-BR/comandos/scan) grava o relatório no caminho que você passar, e o relatório traz caminhos, links de PRs e Regras do time: se o caminho ficar dentro do clone, deixe o arquivo fora do commit.

## Em nome de quem a CLI publica no GitHub

Só dois comandos escrevem no GitHub, e os dois pela conta do token em uso: `GH_TOKEN`, `GITHUB_TOKEN` ou, sem eles, o login do `gh`.

| Comando | O que publica | Conta |
|---|---|---|
| [`status --post`](/pt-BR/comandos/status#post) | Commit status `apontiq/fechamento` no head do PR | A sua, pelo token |
| [`reply`](/pt-BR/comandos/reply) | Uma resposta na thread do achado (nunca resolve a thread) | A sua, pelo token |
| [GitHub Action](/pt-BR/github-action) | O mesmo commit status, a cada evento do PR | `github-actions[bot]`, pelo `github-token` do workflow |

O `scan`, o `status` sem `--post` e o `resolve` só leem do GitHub; o `preflight` e o `init` não falam com o GitHub. O `--dry-run` do `status --post` e do `reply` mostra o que seria publicado, sem publicar.

O `reply` pela sua conta só fecha o achado por SHA quando você é o autor do PR ou do commit citado ([ADR-0008](https://github.com/douglaskurotaki/apontiq/blob/main/docs/adr/0008-sha-so-fecha-pelo-autor.md)); o comando avisa antes quando não é o caso.

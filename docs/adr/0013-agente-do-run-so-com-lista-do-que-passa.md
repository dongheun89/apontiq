# O agente do `--run` recebe só uma lista do que passa

Atualiza o [ADR-0006](0006-run-so-edita.md). Até aqui, o agente do `--run` recebia o ambiente do `childEnv`: uma cópia do ambiente do processo sem os tokens do GitHub e sem as credenciais de API e de nuvem dos dois provedores ([ADR-0002](0002-classificacao-pela-assinatura-do-claude-code.md), [ADR-0010](0010-chave-de-api-por-opcao.md)). O resto passava. Num CI ou num shell comum, isso inclui `AWS_CONTAINER_AUTHORIZATION_TOKEN`, `AWS_WEB_IDENTITY_TOKEN_FILE`, as credenciais do Azure, `NPM_TOKEN`, `DATABASE_URL` e o que mais estiver exportado (#172).

O dono decidiu em 2026-12-11.

Por quê:
- **Codex:** o agente roda comandos no sandbox `workspace-write`, e esses comandos herdam o ambiente dele: o `shell_environment_policy` padrão mantém até os nomes com `KEY`, `SECRET` e `TOKEN`. Um comentário injetado pode pedir o `NPM_TOKEN` num arquivo da árvore de trabalho. A rede desligada não impede isso: o token sai com o commit e o push do dev, se o diff passar sem leitura.
- **Claude Code:** sem terminal e com as ferramentas de arquivo presas à árvore de trabalho, o modelo não lê o ambiente. Aqui a lista é defesa em profundidade.
- **Uma lista de remoção nunca fecha:** cada provedor de nuvem, banco e registry inventa a própria variável.

Por isso o agente do `--run` passa a receber só o que está em `RUN_AGENT_ENV` (`src/child-env.ts`), montado por `agentEnv`:

- **Sistema e terminal, nos dois agentes:** `PATH`, `HOME`, `USER`, `LOGNAME`, `SHELL`, `TMPDIR`, `TMP`, `TEMP`, `TERM`, `COLORTERM`, `NO_COLOR`, `FORCE_COLOR`, `TZ`, `LANG` e todo `LC_*`.
- **Pastas de configuração, nos dois:** `XDG_CONFIG_HOME`, `XDG_DATA_HOME`, `XDG_CACHE_HOME`, `XDG_STATE_HOME` e `XDG_RUNTIME_DIR`.
- **Rede corporativa, nos dois:** `HTTP_PROXY`, `HTTPS_PROXY`, `NO_PROXY`, `NODE_EXTRA_CA_CERTS`, `SSL_CERT_FILE` e `SSL_CERT_DIR`.
- **Recusa de telemetria, nos dois:** `DO_NOT_TRACK`. Sem ela, o agente passaria a mandar a telemetria que o dev desligou no shell.
- **Windows, nos dois:** `SYSTEMROOT`, `APPDATA`, `LOCALAPPDATA`, `USERPROFILE`, `COMSPEC` e `PATHEXT`.
- **Só no Claude Code:** `CLAUDE_CONFIG_DIR` e `CLAUDE_CODE_OAUTH_TOKEN`, o login da assinatura no CI; `CLAUDE_CODE_CERT_STORE`, `CLAUDE_CODE_CLIENT_CERT`, `CLAUDE_CODE_CLIENT_KEY` e `CLAUDE_CODE_CLIENT_KEY_PASSPHRASE`, da [rede corporativa](https://code.claude.com/docs/en/network-config); `DISABLE_TELEMETRY`, `DISABLE_ERROR_REPORTING` e `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC`. Com `--restricted`, o Claude Code ignora o bloco `env` do `~/.claude/settings.json`, então o ambiente do processo é o único caminho para o proxy e os certificados.
- **Só no Codex:** `CODEX_HOME`, onde fica o login salvo; `CODEX_CA_CERTIFICATE`, que vem antes do `SSL_CERT_FILE` ([variáveis do Codex](https://developers.openai.com/codex/environment-variables)); e `ALL_PROXY`, que o cliente HTTP do Codex lê ao lado do `HTTP_PROXY` e do `HTTPS_PROXY`.

Detalhes:
- **Os nomes valem em qualquer caixa.** No Windows, o ambiente traz `Path`, `SystemRoot` e `ComSpec`, e os proxies também vêm em minúsculas (`https_proxy`).
- **Os tokens do GitHub e as credenciais de `API_CREDENTIALS` nunca passam**, mesmo que alguém os ponha na lista por engano: `agentEnv` os tira depois da lista, em qualquer caixa, e um teste garante isso.
- **Cada agente recebe só o que a própria CLI usa.** O `CLAUDE_CODE_OAUTH_TOKEN` não vai para o Codex, que leria o token pelo terminal.
- **O `CODEX_ACCESS_TOKEN` fica fora.** Ele é o login da assinatura do Codex em automação, mas os comandos do Codex leem o ambiente. Quem autentica o Codex por ele grava o login em `CODEX_HOME` antes do `--run`, passando o token pelo stdin: `printf '%s' "$CODEX_ACCESS_TOKEN" | codex login --with-access-token`.
- **As variáveis do perfil e da federação da Anthropic** (`ANTHROPIC_PROFILE`, `ANTHROPIC_FEDERATION_RULE_ID`, `ANTHROPIC_ORGANIZATION_ID`) e as da identidade de workload da OpenAI ficam fora: elas vêm antes do login da assinatura e cobrariam outra conta. Pelo mesmo motivo, o agente claude recebe o `ANTHROPIC_CONFIG_DIR` apontando para uma pasta vazia criada para a execução e apagada no fim, e não a do shell (#207).
- **Os classificadores não mudam:** continuam com o `childEnv`. O do Claude roda com `--tools ""`, o do Codex com `--sandbox read-only`, e só a decisão em enum volta ao Apontiq.

O que a lista não fecha: o sandbox `workspace-write` do Codex lê o disco inteiro. Um comando do agente ainda alcança `~/.npmrc`, `~/.aws/credentials` e o próprio `$CODEX_HOME/auth.json`. A lista tira as credenciais do ambiente, não dos arquivos. O [ADR-0015](0015-codex-do-run-so-le-a-arvore-de-trabalho.md) fecha isso: o Codex do `--run` passa a rodar num perfil de permissão que não lê a home.

## Considered Options

- **Manter o `childEnv`, só com o critério de cobrança e de GitHub, e dizer isso na página de privacidade:** não fecha nunca. Cada variável nova de nuvem ou de registry seria um caso a descobrir depois.
- **Uma variável ou chave no `.apontiq.json` para o usuário acrescentar nomes à lista:** fica para quando alguém pedir. Uma chave no `.apontiq.json` viria do código do PR, e o PR é justamente quem não pode alargar o ambiente do agente.
- **A mesma lista para os dois agentes:** mais simples, mas entregaria ao Codex, que tem terminal, o token da assinatura do Claude Code.

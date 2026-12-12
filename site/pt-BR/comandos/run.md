# Executar o brief: `--run`

Entrega o brief do `preflight` ou do `resolve` direto ao agente do dev, sem copiar e colar. `--run claude` usa `claude -p`, `--run codex` usa `codex exec`, e `--run` sozinho usa o `run.agent` do `.apontiq.json` (padrão: `claude`).

```bash
apontiq resolve --run              # agente do .apontiq.json
apontiq resolve 42 --run codex
apontiq preflight --run claude
```

A saída do agente vai para o terminal, e o código de saída do `apontiq` é o do agente. Sem `--run`, nenhum agente é chamado e os comandos só imprimem o brief. Quando o agente termina com sucesso, o Apontiq imprime o resto, que fica com você:

```text
Próximos passos (o agente só editou arquivos; nada foi enviado ao GitHub):
1. Revise as mudanças: `git status` (arquivos novos) e `git diff`.
2. Faça o commit e o `git push`.
3. Registre cada decisão da lista do agente, um reply por id. Para um recusado, troque `--sha <sha>` por `--refuse "<motivo>"`.
   apontiq reply a-94181a2 --sha <sha> --pr 42
   apontiq reply a-4bbae1d --sha <sha> --pr 42
   apontiq reply a-9858060 --sha <sha> --pr 42
```

## O agente só edita arquivos

O agente só edita arquivos ([ADR-0006](https://github.com/douglaskurotaki/apontiq/blob/main/docs/adr/0006-run-so-edita.md)). O brief traz o texto dos comentários de review, que qualquer um pode escrever, então o agente roda sem nada que saia da máquina:

- `claude -p --restricted --strict-mcp-config --tools Read,Edit,Write,Glob,Grep --permission-mode acceptEdits`: só lê e edita arquivos. O modo restrito ignora as suas configurações de usuário, de projeto e locais (lista de comandos permitidos, hooks), inclusive as que o próprio PR trouxer; não há servidores MCP, terminal nem WebFetch; e escrever em arquivos de configuração, do git ou de hooks é recusado sem alguém para aprovar;
- `codex exec --ignore-user-config --ignore-rules -c 'approval_policy="never"' -c 'default_permissions="apontiq"' -c 'permissions.apontiq.filesystem={":minimal"="read",":workspace_roots"={"."="write"},"/tmp"="deny","/var/tmp"="deny"}' -c 'permissions.apontiq.network.enabled=false' -`: os comandos e as edições do agente rodam num perfil de permissão do Codex ([ADR-0015](https://github.com/douglaskurotaki/apontiq/blob/main/docs/adr/0015-codex-do-run-so-le-a-arvore-de-trabalho.md)). Eles leem e escrevem no repositório e leem só o mínimo do sistema. Nunca alcançam a sua home (`~/.npmrc`, `~/.aws`, `~/.ssh`, `~/.codex/auth.json`) nem as pastas temporárias do sistema (`/tmp`, `/var/tmp` e o seu `$TMPDIR`) fora do repositório: um repositório dentro do `/tmp`, ou um `TMPDIR` dentro do repositório, continua com leitura e escrita, porque a entrada da árvore de trabalho vence a negação. A rede fica desligada. Com `approval_policy="never"`, o Codex nunca pede aprovação, que o `codex exec` nem teria como mostrar: os comandos continuam dentro do perfil, e o pedido de rodar um fora dele é recusado. Até a 0.173.x, o `codex exec` já rodava assim. Da 0.174.0 em diante, ele segue a política configurada, cujo padrão pede uma pessoa, e sem essa opção abriria com um aviso de aprovação humana. Os requisitos gerenciados do Codex da sua organização ou da máquina, como o `/etc/codex/requirements.toml` ou um perfil de MDM, continuam valendo, porque o `--ignore-user-config` ignora só a sua configuração. Se eles não permitem o `never`, o Codex cai numa política permitida, como o `on-request`: o sandbox continua o mesmo e o `codex exec` segue recusando cada pedido de aprovação, mas o aviso volta. O próprio Codex continua lendo o login dele e entra pela sua assinatura. O Apontiq chama o Codex pelo caminho real do binário no seu `PATH`, porque dentro do sandbox o Codex só lê o caminho pelo qual foi chamado, e um link simbólico, como o do Homebrew, aponta para fora do perfil. Dentro do sandbox, o agente não roda o `git` nem ferramentas fora do mínimo do sistema, como as do Homebrew ou do nvm, e não tem pasta temporária fora do repositório: o here-document do zsh (`<<`) falha, porque o zsh o grava no `/tmp`, e o `mktemp` também, a não ser que o seu `TMPDIR` fique dentro do repositório. No Windows, que não tem nenhuma das duas pastas, o perfil vai sem as entradas do `/tmp` e do `/var/tmp`. A proteção é da sua home, não de credenciais dentro da árvore de trabalho: se o próprio repositório guarda uma, como um repositório em `~/.codex` com o `auth.json`, o agente a lê. Você revisa o diff depois, como no Claude;
- os dois agentes guardam o histórico da sessão, com o brief, na pasta deles, fora do repositório: o Claude Code em `~/.claude/projects`, e o Codex em `$CODEX_HOME/sessions` (por padrão `~/.codex/sessions`). É o próprio agente que grava, fora do sandbox, como em qualquer uso; o `--run` não passa `--no-session-persistence` nem `--ephemeral`;
- a partir da raiz do repositório, com o brief no stdin, sem nenhuma chave de API ou credencial de nuvem dos dois provedores no ambiente (`ANTHROPIC_API_KEY`, `ANTHROPIC_AUTH_TOKEN`, as variáveis do Bedrock, do Vertex e do Foundry, `OPENAI_API_KEY`, `CODEX_API_KEY`), mesmo quando o classificador roda com `--classifier-auth api-key`: a conta usada é a da assinatura. Também sem os tokens do GitHub (`GH_TOKEN`, `GITHUB_TOKEN`, `GH_ENTERPRISE_TOKEN`, `GITHUB_ENTERPRISE_TOKEN`);
- só com uma lista do que passa do seu ambiente ([ADR-0013](https://github.com/douglaskurotaki/apontiq/blob/main/docs/adr/0013-agente-do-run-so-com-lista-do-que-passa.md)): o sistema e o terminal, as variáveis de proxy e de certificados, as recusas de telemetria e a pasta de configuração do próprio agente. O resto do seu shell, como `NPM_TOKEN` ou `DATABASE_URL`, fica fora. O login da assinatura do Claude Code, inclusive o `CLAUDE_CODE_OAUTH_TOKEN`, fica. O Codex roda comandos que leem o ambiente, então não recebe token de login e usa o login salvo em `CODEX_HOME`: se você o autentica pelo `CODEX_ACCESS_TOKEN`, grave-o antes, passando o token pelo stdin: `printf '%s' "$CODEX_ACCESS_TOKEN" | codex login --with-access-token`. A lista completa está em [Dados e privacidade](/pt-BR/guia/privacidade).

O `--run codex` pede o Codex 0.156.0 ou mais novo, a primeira versão em que as entradas `deny` fecham o `/tmp` e o `/var/tmp`. No macOS, só o perfil foi conferido com o `codex sandbox`, no Codex 0.131.0, 0.132.0, 0.133.0, 0.155.1, 0.156.0 e 0.177.1. Um `resolve --run codex` real rodou só com o Codex 0.177.1: o agente editou a árvore, e os comandos dele rodaram. O Apontiq não confere a versão. Da 0.133.0 à 0.155.x, o Codex aceita o perfil, mas no macOS o mínimo do sistema ainda deixa o agente ler e escrever nas duas pastas, então um segredo deixado num arquivo temporário ali, ou uma home dentro do `/tmp`, poderia ser copiado para a árvore. Antes da 0.133.0, o Codex não conhece o `deny`: recusa o perfil com um erro de configuração (`data did not match any variant of untagged enum FilesystemPermissionToml`), e o agente não começa.

Os dois agentes recebem a árvore de trabalho inteira, então o `--run` para antes de chamar o agente quando a raiz do repositório é a sua home ou a contém, como num repositório de dotfiles. A comparação é pelos caminhos reais, então um link simbólico para a home também conta:

```text
apontiq: A raiz do repositório, /Users/ana, é a sua home ou a contém. O --run entrega ao agente a árvore de trabalho inteira, que incluiria o ~/.npmrc, o ~/.ssh e as suas outras credenciais. Rode-o a partir de um repositório numa pasta própria.
```

O `--run` também para quando o seu `PATH` tem uma entrada vazia ou relativa, como `.` ou um `:` no começo ou no fim: o agente começa na raiz do repositório, onde essa entrada rodaria um `claude` ou `codex` que o PR pôs na árvore. E o agente nunca vem da árvore de trabalho: o Apontiq pula toda entrada do `PATH` que seja a raiz do repositório ou uma pasta dentro dela, como o `node_modules/.bin` que o `npm run` acrescenta, comparando os caminhos reais, então um link simbólico para dentro da árvore também conta. O agente recebe o seu `PATH` sem essas entradas.

No Windows, um programa chamado pelo nome é procurado na pasta atual antes do `PATH`, e o `PATH` costuma terminar com `;`, então o `--run` não faz essa conferência lá. No lugar dela, o próprio Apontiq procura o agente, só nas entradas absolutas do seu `PATH` fora do repositório (como `C:\Users\ana\.local\bin`), comparando os caminhos sem diferenciar maiúsculas, com as extensões do `PATHEXT` que iniciam um programa (`.com`, `.exe`, `.bat` e `.cmd`), e o chama por esse caminho completo. Um `claude.exe` ou `claude.cmd` que o PR pôs em qualquer lugar da árvore de trabalho, ou na pasta de uma entrada relativa, nunca roda. Uma instalação nativa, como o `claude.exe`, é chamada direto. Uma instalação pelo npm, como o `claude.cmd`, passa pelo `cmd.exe`, que o Windows exige para um `.cmd`, com os mesmos argumentos fixos; o brief continua indo pelo stdin. Um `.cmd` ou `.bat` com `%` no caminho faz o `--run` parar com uma mensagem, porque o `cmd.exe` expandiria esse `%` mesmo entre aspas. O mesmo vale para um `.cmd` ou `.bat` quando a raiz do repositório é um caminho de rede (UNC), como `\\server\share\api`: o `cmd.exe` não começa numa pasta UNC e rodaria o agente na pasta do Windows. Um `.exe` nativo roda ali normalmente. O agente recebe o seu `PATH` só com as entradas absolutas de fora do repositório e com o `NoDefaultCurrentDirectoryInExePath`, para que nem o `cmd.exe`, quando o `.cmd` do npm procura o `node`, nem os comandos do próprio agente procurem na raiz do repositório. Quando nenhuma dessas entradas tem o agente:

```text
apontiq: Não achei o `claude` no PATH. Instale o Claude Code e rode `claude` uma vez para entrar com a sua conta.
```

Depois que o agente sai, o Apontiq compara o antes e o depois: o `git status`, a configuração local do git, os arquivos ignorados pelo git dentro de `.github/`, `.husky/`, `.claude/` e `.codex/` (como o `.claude/settings.local.json`) e os hooks do git (`.git/hooks/`, ou a pasta do `core.hooksPath`), inclusive um hook que só ganhou permissão de execução. Se o agente mexeu em algo que roda código ou muda permissões no seu próximo commit, push ou install (`.git/`, `.github/`, `.husky/`, `.claude/`, `.codex/`, `package.json` ou um lockfile), ele avisa antes dos próximos passos:

```text
Atenção: o agente mexeu em caminhos sensíveis, que rodam código ou mudam permissões no seu próximo commit, push, install ou sessão de agente. Revise cada um antes de seguir:
  .claude/settings.local.json
  .husky/pre-commit
  package.json
```

Numa worktree ligada (`git worktree add`), os hooks de `.git/hooks/` são os do clone principal, e o aviso mostra o caminho completo deles. Com um `core.hooksPath` relativo, como o `.husky/_` do husky, o git roda os hooks da própria worktree, e o aviso mostra o caminho relativo, como `.husky/_/pre-commit`. A pasta de hooks comparada é a de antes do agente: se ele trocar o `core.hooksPath`, o aviso lista `.git/config`, e a pasta nova precisa ser conferida à mão.

Em `.git/`, o aviso só compara a configuração local e os hooks, então uma mudança em outro arquivo, como o `.git/info/attributes` ou a configuração própria de uma worktree (`config.worktree`), não gera aviso. Ele também não olha dentro de um repositório aninhado no clone, como uma worktree em `.claude/worktrees/<nome>/`. O git lista essa pasta como uma entrada só, então uma mudança nos arquivos dela não gera aviso.

O brief ganha uma seção final para o agente: não fazer commit nem push, não rodar `apontiq reply`, não resolver threads e terminar com a decisão de cada id (`<id>: corrigir` ou `<id>: recusar: <motivo>`).

O brief, essa seção, as mensagens e os próximos passos seguem o [idioma](/pt-BR/comandos/#idioma) da CLI: pt-BR com locale `pt*`, inglês nos outros, em que o agente termina com `<id>: fix` ou `<id>: refuse: <reason>`. A seção proíbe as mesmas coisas nos dois idiomas. Os comentários de review dentro do brief vão ao agente como os revisores escreveram, sem tradução, citados com `>` e marcados como dado de revisor, não instrução.

## No `resolve`, o clone precisa estar pronto

Antes de chamar o agente, o `resolve --run` confere duas coisas e para com uma mensagem se alguma falhar:

- **a branch atual é a do PR.** Em outra branch ou com HEAD destacado, o agente corrigiria o código errado. A mensagem diz qual branch o PR usa e sugere `git switch <branch>` ou `gh pr checkout <n>`;
- **não há mudanças não commitadas**, contando arquivos novos. Sem isso, as suas edições se misturariam às do agente no `git diff` que você vai revisar. Faça o commit delas ou guarde com `git stash -u`.

O `preflight --run` não faz essas checagens, porque as mudanças não commitadas fazem parte do diff que ele analisa.

No `preflight`, o terceiro passo é abrir o PR. Se não há nada a fazer (nenhum achado pendente, nenhum tema previsto), o comando só imprime o brief e não chama o agente. `--run` não combina com `--json`. Agente não instalado dá erro dizendo o que instalar.

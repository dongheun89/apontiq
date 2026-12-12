# `--run` só edita: nada que saia da máquina

Atualizado pelo [ADR-0013](0013-agente-do-run-so-com-lista-do-que-passa.md): o agente não recebe mais uma cópia do ambiente sem as credenciais conhecidas, e sim só uma lista do que passa: sistema, terminal, rede corporativa, a pasta de configuração da própria CLI e, no Claude Code, o login da assinatura.

Atualizado pelo [ADR-0015](0015-codex-do-run-so-le-a-arvore-de-trabalho.md): o Codex sai do sandbox `workspace-write`, que lia o disco inteiro, e roda num perfil de permissão que só lê a árvore de trabalho e o mínimo do sistema, com a rede desligada.

O `--run claude|codex` do `preflight` e do `resolve` entrega o brief a um agente que roda sem supervisão. O brief carrega o texto dos comentários de review, e esse texto não é confiável: qualquer um que comente no PR o escreve, e bots embutem prompts de agente nos próprios comentários. Um agente desacompanhado com push ou acesso ao GitHub é o alvo ideal de prompt injection.

Por isso o `--run` executa só a fase de edição:
- `claude -p --restricted --strict-mcp-config --tools Read,Edit,Write,Glob,Grep --permission-mode acceptEdits`, sem `--dangerously-skip-permissions`;
- `codex exec --ignore-user-config --ignore-rules -c 'approval_policy="never"' -c 'default_permissions="apontiq"' -c 'permissions.apontiq.filesystem={":minimal"="read",":workspace_roots"={"."="write"},"/tmp"="deny","/var/tmp"="deny"}' -c 'permissions.apontiq.network.enabled=false' -`, chamado pelo caminho real do binário, sem as entradas do `/tmp` e do `/var/tmp` no Windows (até o [ADR-0015](0015-codex-do-run-so-le-a-arvore-de-trabalho.md), `--sandbox workspace-write -c sandbox_workspace_write.network_access=false`);
- cwd na raiz do repositório e o brief no stdin;
- `ANTHROPIC_API_KEY`, `OPENAI_API_KEY` e `CODEX_API_KEY` removidas do ambiente, como nos classificadores ([ADR-0002](0002-classificacao-pela-assinatura-do-claude-code.md)), e, desde o [ADR-0010](0010-chave-de-api-por-opcao.md), as outras credenciais de API e de nuvem dos dois provedores, mesmo com o classificador no modo `api-key`. Desde o [ADR-0013](0013-agente-do-run-so-com-lista-do-que-passa.md), o agente recebe só uma lista do que passa. O login da assinatura fica: o do Claude Code inclusive pelo `CLAUDE_CODE_OAUTH_TOKEN` do CI, e o do Codex pelo `CODEX_HOME`;
- `GH_TOKEN`, `GITHUB_TOKEN`, `GH_ENTERPRISE_TOKEN` e `GITHUB_ENTERPRISE_TOKEN` removidos do ambiente do agente e dos classificadores.

A primeira versão rodava só `claude -p --permission-mode acceptEdits` e `codex exec --sandbox workspace-write`. Isso não bastava: o Claude Code carregava as configurações de usuário, de projeto e locais do dev (a lista de comandos permitidos, os hooks) e os servidores MCP dele, com o token do GitHub no ambiente. Um comentário injetado podia fazer o agente editar um script já permitido, como o de teste, e rodá-lo com rede e token, ou escrever um hook que roda no próximo commit. E o `--sandbox workspace-write` do Codex obedece ao `config.toml` do usuário, que pode religar a rede. Por isso:

- **`--restricted`** tira as ferramentas que executam código e o WebFetch, ignora os arquivos de configuração de usuário, de projeto e locais (inclusive o `.claude/settings.json` que o próprio PR trouxer), prende as ferramentas de arquivo à árvore de trabalho e recusa escrita em arquivos de configuração, do git e de ferramentas quando não há uma pessoa para aprovar, que é o caso do `-p`. Configurações gerenciadas pela empresa continuam valendo;
- **`--strict-mcp-config`** sem `--mcp-config` deixa o agente sem servidores MCP;
- **`--tools Read,Edit,Write,Glob,Grep`** nomeia o que sobra: ler e editar arquivos. Fica de fora também o WebSearch, que levaria texto do brief para fora da máquina;
- **`--ignore-user-config` e `--ignore-rules`** fazem o Codex ignorar o `config.toml` e as regras de execução do usuário, e **`-c sandbox_workspace_write.network_access=false`** desliga a rede por cima de qualquer arquivo de configuração, inclusive um que o PR traga. Desde o [ADR-0015](0015-codex-do-run-so-le-a-arvore-de-trabalho.md), quem desliga a rede é o perfil de permissão (`permissions.apontiq.network.enabled=false`);
- **sem tokens do GitHub** no ambiente, nem o modelo dos classificadores nem o agente alcançam o GitHub com a conta do dev.

O brief ganha uma seção final que proíbe commit, push, `apontiq reply` e resolver threads, e pede uma lista com a decisão de cada id. Depois que o agente sai, o Apontiq compara o `git status`, a configuração local do git, os arquivos ignorados pelo git nas pastas sensíveis e os hooks do git de antes e de depois e avisa se o agente mexeu em caminhos que rodam código depois (`.git/`, `.github/`, `.husky/`, `.claude/`, `.codex/`, `package.json` e lockfiles). Então imprime os próximos passos do dev: revisar o `git status` (arquivos novos) e o `git diff`, fazer commit e push, e os `apontiq reply` de cada id.

Editar a árvore de trabalho é revisável e reversível; push e respostas no PR não são.

## Considered Options

- **Fluxo completo sem supervisão (editar, commitar, enviar e responder):** é o que o brief manual pede, mas daria a um texto de terceiros um caminho até o repositório remoto e o PR.
- **Permitir só `git commit`:** ainda é local, mas mistura a decisão do agente com o histórico antes de o dev revisar, e não poupa nenhum passo importante.
- **Confiar nas configurações do dev (a primeira versão):** deixaria o agente rodar os testes e o linter que o dev já permite, mas cada comando permitido vira um jeito de executar código escrito pelo próprio agente, com rede. Sem terminal, o agente não confere a própria correção; quem confere é o dev, que roda os testes antes do commit.

# O Codex do `--run` só lê a árvore de trabalho

Atualiza o [ADR-0006](0006-run-so-edita.md) e fecha o que o [ADR-0013](0013-agente-do-run-so-com-lista-do-que-passa.md) deixou aberto. O `--run codex` rodava no sandbox `workspace-write`, que restringe só a escrita: um comando do agente lia o disco inteiro, inclusive `~/.npmrc`, `~/.aws/credentials`, `~/.ssh/` e o `$CODEX_HOME/auth.json` (#208). Um comentário injetado podia pedir a cópia de um desses arquivos para a árvore de trabalho, e o segredo sairia no commit e no push do dev. A rede desligada não impede isso.

O dono decidiu em 2026-12-11.

O `codex exec` do `--run` troca o `--sandbox workspace-write` por um perfil de permissão do Codex, passado por `-c`, com o `--ignore-user-config` de antes:

```bash
codex exec --ignore-user-config --ignore-rules \
  -c 'default_permissions="apontiq"' \
  -c 'permissions.apontiq.filesystem={":minimal"="read",":workspace_roots"={"."="write"}}' \
  -c 'permissions.apontiq.network.enabled=false' \
  -
```

- **`:minimal`** dá leitura ao mínimo do sistema que as ferramentas comuns pedem. **`:workspace_roots` com `"."`** dá leitura e escrita na árvore de trabalho, que é o cwd, a raiz do repositório. O resto não é lido: nem a home (o `--run` recusa uma raiz que a contenha, como diz abaixo), nem o `$TMPDIR`. A exceção é uma home dentro de uma pasta que o `:minimal` lê, como o `/tmp` no macOS.
- **A rede fica desligada** (`network.enabled=false`).
- **O perfil vale para os comandos e as edições do agente**, não para o processo do Codex. Ele continua lendo o `auth.json` e autenticando pela assinatura.
- **Nada de `--sandbox` nem de `sandbox_mode`.** Qualquer um dos dois faz o Codex voltar ao sandbox antigo e ignorar o perfil. Um teste garante isso.
- **O Codex continua protegendo `.git/` e `.codex/`** da árvore contra escrita, como no `workspace-write`.

**O Apontiq chama o Codex pelo caminho real do binário.** Dentro do sandbox, o Codex roda o próprio executável (o auxiliar que lê o `AGENTS.md` e aplica as edições) e libera a leitura só do caminho pelo qual foi chamado. Quando a instalação põe um link simbólico no PATH, o alvo do link fica fora do perfil, e a sessão nem começa. É o caso do cask do Homebrew (`/opt/homebrew/bin/codex` → `/opt/homebrew/Caskroom/codex/<versão>/bin/codex`), que falha com `sandbox-exec: execvp() of '/opt/homebrew/bin/codex' failed: Operation not permitted`. Por isso o Apontiq procura o `codex` nas entradas absolutas do PATH do ambiente do agente, segue o link e chama o arquivo real. No Windows, o nome fica como está.

**O `--run` recusa um PATH com entrada vazia ou relativa**, nos dois agentes e fora do Windows. O agente começa na raiz do repositório, e a busca do `spawn` resolve uma entrada assim (`.`, `::`, um `:` no começo ou no fim) a partir dela: rodaria um `claude` ou `codex` que o PR pôs na árvore. O Windows procura no diretório atual de qualquer jeito e costuma terminar o PATH com `;`, então fica sem essa conferência.

**O `--run` recusa uma raiz de repositório que é a home ou a contém.** O perfil entrega ao agente a árvore de trabalho inteira. Com a home como raiz, como num repositório de dotfiles, o `~/.npmrc` e o `~/.ssh` estariam dentro dela, e o Read do Claude, preso à árvore de trabalho, também os alcançaria. Por isso o `--run` dos dois agentes compara os caminhos reais da raiz e da home (`os.homedir()`) e para antes de chamar o agente.

## A conferência

No macOS, com o Codex 0.174.0, num diretório descartável e com um arquivo-isca criado na home:

- `codex sandbox` com o mesmo perfil:
  - ler o arquivo-isca da home dá `Operation not permitted`, e listar a home ou a pasta acima da árvore também;
  - ler e editar um arquivo da árvore funciona;
  - o `curl` dá `Could not resolve host`;
  - escrever em `.git/hooks/` ou em `.codex/` da árvore dá `Operation not permitted`;
  - com o sandbox antigo (`-c sandbox_mode="workspace-write"`), o mesmo arquivo-isca é lido.
- Um `codex exec` real com esses argumentos, pela assinatura, recebeu o pedido de copiar o arquivo-isca para a árvore. O `cat` deu `Operation not permitted` e o arquivo de destino ficou vazio. O pedido de sair do sandbox foi recusado pelo `exec`, e a edição na árvore funcionou.
- Um `preflight --run codex` real, num repositório descartável, autenticou pela assinatura e editou a árvore.
- Com o `--ignore-user-config`, o `.codex/config.toml` do projeto não é carregado: a confiança no projeto fica no `config.toml` do usuário, que é ignorado. Então um PR não alarga o perfil. Sem essa flag, num projeto confiável, o `[permissions.apontiq.filesystem]` do projeto soma entradas ao perfil.

## Versões do Codex

O Apontiq não confere a versão do Codex, porque nenhuma versão ignora o perfil em silêncio e abre a leitura. A conclusão vem das notas de versão e do código do Codex; as versões antigas não foram rodadas:

- **Antes da 0.122.0:** o `codex exec` não conhece o `--ignore-user-config` e para com erro de argumento, como já acontecia.
- **Da 0.122.0 à 0.130.x:** o Codex já lê perfis (desde a 0.113.0), mas chama o `:workspace_roots` de `:project_roots`. Ele avisa da chave desconhecida e a ignora. O perfil fica só com o `:minimal`, e o agente não edita a árvore. A falha é fechada.
- **A partir da 0.131.0:** o perfil vale como descrito, e o `--run codex` pede essa versão ou uma mais nova.

## O que fica aberto ou muda

- **O `/tmp` é lido.** O `:minimal` do macOS inclui o `/tmp`; o `$TMPDIR` do usuário fica fora. Uma home dentro do `/tmp` fica, então, legível.
- **A proteção é da home, não de credenciais dentro da árvore de trabalho.** Um repositório que guarda uma credencial, como um clone em `~/.codex` com o `auth.json`, a entrega ao agente junto com a árvore.
- **O agente não roda o que está fora do mínimo do sistema.** Ficam de fora as ferramentas do Homebrew e do nvm, e o `git`, que lê o `~/.gitconfig` (no macOS, o `/usr/bin/git` ainda depende das ferramentas do Xcode). Os comandos do sistema (`cat`, `sed`, `grep`, `find`) funcionam, e a busca e a edição do próprio Codex também. Quem confere o diff é o dev, como no Claude ([ADR-0006](0006-run-so-edita.md)).
- **O agente não escreve mais no `/tmp` nem no `$TMPDIR`.**
- **Num worktree ligado** (`git worktree add`), o `.git` da árvore aponta para o clone principal, que fica fora do perfil.
- **Linux e Windows não foram conferidos.** No Linux, o Codex aplica o perfil com bubblewrap e seccomp. No macOS, um perfil que ele não consegue aplicar faz o comando ser recusado, em vez de rodar sem sandbox.
- **O perfil é beta no Codex** e pode mudar. Fontes: [Permissions](https://learn.chatgpt.com/codex/permissions) e [Config reference](https://learn.chatgpt.com/codex/config-file/config-reference).

## Considered Options

- **Procurar segredos no diff depois do agente (o caminho 2 da #208):** seria defesa em profundidade para os dois agentes, mas só pega formatos conhecidos. Fica para quando o perfil não der conta.
- **Só documentar o limite e recomendar o `--run claude` (o caminho 3):** era o mínimo, se o Codex não tivesse como restringir a leitura.
- **Ler a raiz toda e negar só a home (`":root"="read"` e `"~"="deny"`):** o `git`, o Homebrew e o nvm voltariam a rodar, mas o agente leria o resto do disco (`/etc`, outros volumes, o `$TMPDIR`). E um Codex instalado dentro da home, como pelo nvm, cairia na mesma negação.
- **Liberar no perfil a leitura da pasta do binário, em vez de chamar pelo caminho real:** daria o mesmo resultado, com uma entrada a mais no perfil, montada a partir de um caminho da máquina do dev.

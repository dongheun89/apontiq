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

**O Apontiq chama o Codex pelo caminho real do binário.** Dentro do sandbox, o Codex roda o próprio executável (o auxiliar que lê o `AGENTS.md` e aplica as edições) e libera a leitura só do caminho pelo qual foi chamado. Quando a instalação põe um link simbólico no PATH, o alvo do link fica fora do perfil, e a sessão nem começa. É o caso do cask do Homebrew (`/opt/homebrew/bin/codex` → `/opt/homebrew/Caskroom/codex/<versão>/bin/codex`), que falha com `sandbox-exec: execvp() of '/opt/homebrew/bin/codex' failed: Operation not permitted`. Por isso o Apontiq procura o `codex` nas entradas absolutas do PATH do ambiente do agente, segue o link e chama o arquivo real. No Windows, os dois agentes são chamados pelo caminho completo, sem seguir link, como diz abaixo.

**O `--run` recusa um PATH com entrada vazia ou relativa**, nos dois agentes e fora do Windows. O agente começa na raiz do repositório, e a busca do `spawn` resolve uma entrada assim (`.`, `::`, um `:` no começo ou no fim) a partir dela: rodaria um `claude` ou `codex` que o PR pôs na árvore. O Windows costuma terminar o PATH com `;` e fica sem essa conferência: lá, essas entradas não chegam ao agente.

**O agente nunca vem da árvore de trabalho, nos dois sistemas.** Uma entrada absoluta do PATH pode apontar para dentro dela, como o `node_modules/.bin` que o `npm run` acrescenta ou a própria raiz, e o PR decide o que há ali. Antes de procurar o agente, o Apontiq tira do PATH toda entrada que seja a raiz do repositório ou fique dentro dela, comparando o caminho como está e o caminho real (então um link simbólico para dentro da árvore também sai), sem diferenciar maiúsculas no Windows. O agente recebe o PATH sem essas entradas. Se não sobra nenhuma fora do Windows, o `--run` dá o erro de agente ausente, porque um PATH vazio faria o `spawn` procurar na pasta atual.

**No Windows, o próprio Apontiq acha o agente e o chama pelo caminho completo** (#213). Lá, o `spawn` (libuv) procura um nome sem caminho na pasta atual antes do PATH, e o `cmd.exe` também, com as extensões do `PATHEXT`: um `claude.exe` ou `claude.cmd` que o PR pusesse na raiz rodaria no lugar do agente. O Apontiq procura o `claude` e o `codex` só nas entradas totalmente qualificadas do PATH (com drive e raiz, como `C:\…`, ou UNC) que ficam fora da árvore, sem a pasta atual, com as extensões do `PATHEXT` que iniciam um programa (`.com`, `.exe`, `.bat` e `.cmd`), na ordem do PATH e depois na do `PATHEXT`. Sem achar, dá o erro de agente ausente.

- **Um `.exe` ou `.com`**, como a instalação nativa do Claude Code, é chamado direto, sem shell, e o `spawn` cita os argumentos.
- **Um `.cmd` ou `.bat`**, que é o que o npm instala, passa pelo `cmd.exe`. Desde o CVE-2024-27980, o Node recusa com `EINVAL` um `.bat` ou `.cmd` chamado sem shell, e a documentação do `child_process` manda chamá-lo pelo `cmd.exe`. O Apontiq não usa o `shell: true`, que junta os argumentos com espaço, sem citá-los, e que com uma lista de argumentos dá aviso de depreciação no Node 24 (DEP0190). Ele chama o `cmd.exe` pelo caminho completo (o `ComSpec`, ou o `System32\cmd.exe` do `SystemRoot`), porque pelo nome o `spawn` também o procuraria na raiz. Passa `/d /s /c` e uma linha que ele mesmo monta: o caminho e cada argumento entre aspas, com as aspas internas escapadas para o parser de argumentos do Windows (`\"`).
- **Nada de texto não confiável chega a essa linha.** O `cmd.exe` expande `%` mesmo entre aspas e, depois de um `\"`, lê `^ & | < > ( )` como dele. Os argumentos são constantes do código, sem esses caracteres, e um teste confere a linha dos dois agentes. O brief vai pelo stdin. Um `.cmd` ou `.bat` com `%` no caminho é recusado com uma mensagem, antes do brief, porque o `cmd.exe` expandiria esse `%` e iniciaria outro arquivo.
- **Raiz UNC com agente `.cmd` ou `.bat` é recusada**, antes do brief. O `cmd.exe` não começa numa pasta UNC (`\\server\share\…`) e cairia na pasta do Windows, então o agente rodaria fora da árvore. Um `.exe` começa na pasta UNC e segue normal. A mensagem sugere mapear o compartilhamento numa letra de drive ou instalar o agente nativo.
- **O agente recebe o PATH só com as entradas totalmente qualificadas de fora da árvore e o `NoDefaultCurrentDirectoryInExePath`.** O `.cmd` do npm chama o `node` pelo nome, e o `cmd.exe` o procuraria na raiz do repositório e nas entradas relativas. Com essa variável definida, o `cmd.exe`, o `CreateProcess` e o libuv (desde a 1.48) deixam a pasta atual fora da busca, também nos comandos do próprio agente.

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
- **A busca no Windows não rodou num Windows real.** Os testes usam uma plataforma falsa, e o comportamento do `spawn`, do `cmd.exe` e do `NoDefaultCurrentDirectoryInExePath` vem da documentação do Node e da Microsoft e do código do libuv.
- **Linux e Windows não foram conferidos.** No Linux, o Codex aplica o perfil com bubblewrap e seccomp. No macOS, um perfil que ele não consegue aplicar faz o comando ser recusado, em vez de rodar sem sandbox.
- **O perfil é beta no Codex** e pode mudar. Fontes: [Permissions](https://learn.chatgpt.com/codex/permissions) e [Config reference](https://learn.chatgpt.com/codex/config-file/config-reference).

## Considered Options

- **Procurar segredos no diff depois do agente (o caminho 2 da #208):** seria defesa em profundidade para os dois agentes, mas só pega formatos conhecidos. Fica para quando o perfil não der conta.
- **Só documentar o limite e recomendar o `--run claude` (o caminho 3):** era o mínimo, se o Codex não tivesse como restringir a leitura.
- **Ler a raiz toda e negar só a home (`":root"="read"` e `"~"="deny"`):** o `git`, o Homebrew e o nvm voltariam a rodar, mas o agente leria o resto do disco (`/etc`, outros volumes, o `$TMPDIR`). E um Codex instalado dentro da home, como pelo nvm, cairia na mesma negação.
- **Liberar no perfil a leitura da pasta do binário, em vez de chamar pelo caminho real:** daria o mesmo resultado, com uma entrada a mais no perfil, montada a partir de um caminho da máquina do dev.
- **No Windows, `shell: true` para o `.cmd`:** o Node junta os argumentos sem citá-los, o que quebraria as aspas do perfil do Codex, e avisa da depreciação (DEP0190). E, sem `ComSpec` no ambiente, o Node chamaria o `cmd.exe` pelo nome, que também é procurado na raiz.
- **No Windows, aceitar só `.exe`:** evitaria o `cmd.exe`, mas o `--run` deixaria de achar o Claude Code e o Codex instalados pelo npm, que só põem um `.cmd` no PATH.
- **No Windows, ler o `.cmd` do npm e chamar o `node` com o script direto:** evitaria o `cmd.exe`, mas dependeria do formato do arquivo gerado pelo npm e exigiria achar o `node` do mesmo jeito.

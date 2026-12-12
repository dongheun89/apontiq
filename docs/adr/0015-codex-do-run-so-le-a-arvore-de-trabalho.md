# O Codex do `--run` só lê a árvore de trabalho

Atualiza o [ADR-0006](0006-run-so-edita.md) e fecha o que o [ADR-0013](0013-agente-do-run-so-com-lista-do-que-passa.md) deixou aberto. O `--run codex` rodava no sandbox `workspace-write`, que restringe só a escrita: um comando do agente lia o disco inteiro, inclusive `~/.npmrc`, `~/.aws/credentials`, `~/.ssh/` e o `$CODEX_HOME/auth.json` (#208). Um comentário injetado podia pedir a cópia de um desses arquivos para a árvore de trabalho, e o segredo sairia no commit e no push do dev. A rede desligada não impede isso.

O dono decidiu em 2026-12-11. No mesmo dia, o #219 fechou também o `/tmp` e o `/var/tmp`, que o `:minimal` do macOS abria, e subiu o Codex pedido para a 0.156.0. O #220 passou a política de aprovação explícita, para calar um aviso do `codex exec`.

O `codex exec` do `--run` troca o `--sandbox workspace-write` por um perfil de permissão do Codex, passado por `-c`, com o `--ignore-user-config` de antes:

```bash
codex exec --ignore-user-config --ignore-rules \
  -c 'approval_policy="never"' \
  -c 'default_permissions="apontiq"' \
  -c 'permissions.apontiq.filesystem={":minimal"="read",":workspace_roots"={"."="write"},"/tmp"="deny","/var/tmp"="deny"}' \
  -c 'permissions.apontiq.network.enabled=false' \
  -
```

- **`:minimal`** dá leitura ao mínimo do sistema que as ferramentas comuns pedem. **`:workspace_roots` com `"."`** dá leitura e escrita na árvore de trabalho, que é o cwd, a raiz do repositório. O resto não é lido: nem a home (o `--run` recusa uma raiz que a contenha, como diz abaixo), nem o `$TMPDIR` de fora da árvore. Um `TMPDIR` dentro da árvore é lido e gravado como o resto dela.
- **`"/tmp"="deny"` e `"/var/tmp"="deny"`** fecham as duas pastas temporárias do sistema, para leitura e escrita (#219). No macOS, o `:minimal` as abre para leitura e escrita, como espaço de rascunho das ferramentas, e um segredo deixado num arquivo temporário ali, ou uma home dentro do `/tmp`, iria para a árvore. O `deny` é o valor que a documentação do Codex dá para "sem acesso", e uma entrada mais específica vence uma mais ampla: a árvore de trabalho dentro do `/tmp` continua com leitura e escrita. O Codex resolve o `/tmp` para o `/private/tmp` (e o `/var/tmp` para o `/private/var/tmp`), então não é preciso nomear os dois. No Windows, que não tem essas pastas, o perfil vai sem as duas entradas: lá o Codex recusa um caminho sem letra de drive (``filesystem path `/tmp` must be absolute``) e não rodaria.
- **A rede fica desligada** (`network.enabled=false`).
- **O perfil vale para os comandos e as edições do agente**, não para o processo do Codex. Ele continua lendo o `auth.json` e autenticando pela assinatura.
- **`approval_policy="never"`** faz o Codex nunca pedir aprovação (#220). O `exec` não tem quem aprove e recusa todo pedido na hora. Até a 0.173.x, ele já rodava com `never`; da 0.174.0 em diante ([commit 6b77637](https://github.com/openai/codex/commit/6b776372fde0f7d7af5a2dfa0d475c28e999113f) do Codex), segue a política configurada, e o padrão, com o `--ignore-user-config`, é `on-request`, com uma pessoa para aprovar. Por isso o `exec` abria com um aviso de aprovação humana que sugeria comandos que o Apontiq não usa. O `never` não mexe no perfil: o Codex resolve o perfil antes da política, sem lê-la, e os comandos rodam no mesmo sandbox. O que muda é que ele nunca pergunta. Um comando que pede para sair do perfil é recusado antes de rodar, um comando perigoso é proibido, uma falha do sandbox volta ao modelo sem nova tentativa fora dele, e uma chamada MCP que pediria aprovação é negada. A documentação do Codex indica o `never` para execuções sem interação.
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

As entradas do `/tmp` e do `/var/tmp` (#219) foram conferidas no macOS com `codex sandbox`, que aplica só o perfil, a partir de um repositório numa pasta de `mktemp -d`, com um `CODEX_HOME` vazio e um arquivo-isca na home, criado e apagado no teste. As versões antigas vieram dos binários publicados em openai/codex, conferidos pelo digest da release e pela assinatura:

| Codex | lê ou escreve `/tmp` e `/private/tmp` | lê ou escreve `/var/tmp` | lê o `$TMPDIR` | lê e escreve a árvore | lê a isca da home | lê `/etc/hosts` |
| --- | --- | --- | --- | --- | --- | --- |
| 0.133.0, 0.155.1 | sim | sim | não | sim | não | sim |
| 0.156.0, 0.177.1 | não | não | não | sim | não | sim |

Com a 0.131.0 e a 0.132.0, o Codex recusa o perfil e não roda o comando. Com a 0.156.0 e a 0.177.1, um repositório dentro do `/tmp` continua com leitura e escrita na árvore, e o resto do `/tmp` fica fechado. Na 0.131.0 e na 0.132.0, a grafia antiga (`"/tmp"="none"`) é aceita, mas não fecha nada, nem nomeando também o `/private/tmp`.

A política de aprovação (#220) foi conferida no código do Codex 0.156.0 e 0.177.1 (os arquivos abaixo não mudam na 0.177.3), e com `codex sandbox` na 0.156.0 e na 0.177.1. Com e sem `-c 'approval_policy="never"'`, o mesmo perfil deu o mesmo resultado: a leitura de um arquivo da home e a listagem da home recusadas, o `/tmp` e o `/var/tmp` recusados, o `.git/hooks/` recusado, a árvore com leitura e escrita, o `/etc/hosts` lido e a rede desligada. Um valor inválido (`approval_policy="bogus"`) dá erro de configuração nas duas versões, com `never` entre os valores aceitos, então a chave é lida com esse nome. O `codex sandbox` aplica só o perfil e não usa a política: a conferência mostra que o perfil não muda, e o código mostra o que o `never` faz no `exec`:

- `render_decision_for_unmatched_command` (`codex-rs/core/src/exec_policy.rs`): com `never`, o comando sem regra roda, "relying on the sandbox for protection", e o comando perigoso é proibido;
- `prompt_is_rejected_by_policy` e a preparação do `exec_command` (`codex-rs/core/src/tools/handlers/unified_exec/`): com `never`, o pedido de permissão escalonada é recusado ("you cannot ask for escalated permissions");
- o orquestrador (`codex-rs/core/src/tools/orchestrator.rs`): com `never`, como com `on-request`, a negação do sandbox volta ao modelo, sem nova tentativa fora dele;
- `mcp_permission_prompt_is_auto_approved` (`codex-rs/codex-mcp/src/mcp/mod.rs`): o `never` só aprova sozinho um pedido de MCP quando o perfil está desligado ou escreve no disco inteiro, o que o deste ADR não faz;
- o `exec` (`codex-rs/exec/src/lib.rs`): até a 0.173.0, ele passava `never` por conta própria; na 0.174.0, isso dá lugar ao aviso (`codex-rs/exec/src/approval_warning.rs`), que não aparece com `never`.

O `--run codex` de verdade rodou só com o Codex 0.177.1: um `resolve --no-classify --run codex` com o código do #219, pela assinatura, num clone descartável de um repositório de teste numa pasta de `mktemp -d`. O agente editou a árvore e decidiu todos os achados do brief, os comandos dele rodaram pelo `/bin/zsh -lc`, e o Apontiq saiu com 0. Só falharam o `git`, que pede as ferramentas do Xcode (como diz abaixo), e um `rg` numa pasta que não existe. As outras versões rodaram só no `codex sandbox`.

## Versões do Codex

O `--run codex` pede o Codex 0.156.0 ou mais novo. O Apontiq documenta esse mínimo, mas não confere a versão. A faixa que ignora parte do perfil em silêncio, da 0.133.0 à 0.155.x, deixa aberto o que já estava aberto antes do #219: as pastas temporárias e, no macOS, uma home dentro delas. Onde não diz que rodou, a conclusão vem das notas de versão e do código do Codex:

- **Antes da 0.122.0:** o `codex exec` não conhece o `--ignore-user-config` e para com erro de argumento, como já acontecia.
- **Da 0.122.0 à 0.132.x:** o Codex já lê perfis (desde a 0.113.0), mas só conhece `read`, `write` e `none` (o `deny` chegou na 0.133.0, no [commit 3c76081](https://github.com/openai/codex/commit/3c760818767ed2e2271673e2ff7771039e873fe7) do Codex). Ele recusa o perfil inteiro com um erro de configuração (`data did not match any variant of untagged enum FilesystemPermissionToml`), e o agente não começa. A falha é fechada. Rodado no `codex sandbox` com a 0.131.0 e a 0.132.0.
- **Da 0.133.0 à 0.155.x:** o perfil vale, menos as duas entradas `deny`. O `:minimal` do macOS libera leitura e escrita no `/tmp`, no `/var/tmp` e nos `/private/` deles depois das regras do perfil, e as duas pastas ficam abertas, como antes do #219. A home continua fechada, menos uma home dentro do `/tmp` ou do `/var/tmp`: o agente a lê e pode copiá-la para a árvore. O agente edita a árvore. Rodado no `codex sandbox` com a 0.133.0 e a 0.155.1.
- **A partir da 0.156.0:** o espaço de rascunho do macOS passa pelas exclusões do perfil ([commit d84ebff](https://github.com/openai/codex/commit/d84ebff59295a5fc897bd7b703ade933c5312198) do Codex), e o `deny` fecha as duas pastas. Rodado no `codex sandbox` com a 0.156.0 e a 0.177.1, e num `--run codex` real com a 0.177.1.

## O que fica aberto ou muda

- **Requisitos gerenciados do Codex podem recusar o `never`.** O `--ignore-user-config` ignora só o `config.toml` do usuário. Os requisitos da organização ou da máquina continuam valendo: o `/etc/codex/requirements.toml` (no Windows, o do `%ProgramData%\OpenAI\Codex`), o antigo `/etc/codex/managed_config.toml`, as preferências gerenciadas por MDM no macOS e o pacote de configuração da nuvem da empresa. O `exec` não liga o `ignore_managed_requirements` (`codex-rs/config/src/loader/mod.rs` e `codex-rs/exec/src/lib.rs` da 0.177.1). Se o `allowed_approval_policies` desses requisitos não inclui o `never`, o Codex troca o `never` pelo primeiro valor permitido, como o `on-request`, com um aviso de configuração (`apply_requirement_constrained_value`, em `codex-rs/core/src/config/mod.rs`). O perfil continua o mesmo, o `exec` recusa cada pedido de aprovação, e só o aviso de aprovação humana volta. Se os requisitos também mandam os pedidos ao revisor automático (`allowed_approvals_reviewers`), o aviso não aparece, e é esse revisor que decide os pedidos de sair do sandbox, como já acontecia sem o `never`: a política da organização vale por cima da do Apontiq.
- **A proteção é da home, não de credenciais dentro da árvore de trabalho.** Um repositório que guarda uma credencial, como um clone em `~/.codex` com o `auth.json`, a entrega ao agente junto com a árvore.
- **O agente não roda o que está fora do mínimo do sistema.** Ficam de fora as ferramentas do Homebrew e do nvm, e o `git`, que lê o `~/.gitconfig` (no macOS, o `/usr/bin/git` ainda depende das ferramentas do Xcode). Os comandos do sistema (`cat`, `sed`, `grep`, `find`) funcionam, e a busca e a edição do próprio Codex também. Quem confere o diff é o dev, como no Claude ([ADR-0006](0006-run-so-edita.md)).
- **O agente não tem pasta temporária fora da árvore.** O `/tmp`, o `/var/tmp` e o `$TMPDIR` ficam fechados, então o `mktemp` falha, e o here-document do zsh (`<<`) também, porque o zsh o grava no `/tmp`. O do `/bin/bash` e o do `/bin/sh` do macOS continuam funcionando. As edições do Codex não dependem disso. A exceção é a própria árvore, cuja entrada vence a negação: um repositório dentro do `/tmp` continua com leitura e escrita, e um `TMPDIR` que aponte para dentro da árvore também, e aí o `mktemp` funciona.
- **No Linux, as entradas do `/tmp` e do `/var/tmp` só negam**, pelo código do Codex 0.177.1, sem rodar. Lá, o `:minimal` já não monta o `/tmp` da máquina: o bubblewrap começa de uma raiz vazia e só de leitura e monta só `/bin`, `/sbin`, `/usr`, `/etc`, `/lib`, `/lib64` e os do Nix. Uma pasta negada vira um tmpfs vazio, só de leitura, com permissão `000` (ou `111`, quando a árvore de trabalho fica dentro dela e é montada de novo por cima), e uma pasta que não existe é pulada.
- **Num worktree ligado** (`git worktree add`), o `.git` da árvore aponta para o clone principal, que fica fora do perfil.
- **A busca no Windows não rodou num Windows real.** Os testes usam uma plataforma falsa, e o comportamento do `spawn`, do `cmd.exe` e do `NoDefaultCurrentDirectoryInExePath` vem da documentação do Node e da Microsoft e do código do libuv.
- **Linux e Windows não foram conferidos.** No Linux, o Codex aplica o perfil com bubblewrap e seccomp. No macOS, um perfil que ele não consegue aplicar faz o comando ser recusado, em vez de rodar sem sandbox. A recusa do `/tmp` sem drive no Windows vem do código do Codex 0.177.1.
- **O perfil é beta no Codex** e pode mudar. Fontes: [Permissions](https://learn.chatgpt.com/codex/permissions) e [Config reference](https://learn.chatgpt.com/codex/config-file/config-reference).

## Considered Options

- **Procurar segredos no diff depois do agente (o caminho 2 da #208):** seria defesa em profundidade para os dois agentes, mas só pega formatos conhecidos. Fica para quando o perfil não der conta.
- **Só documentar o limite e recomendar o `--run claude` (o caminho 3):** era o mínimo, se o Codex não tivesse como restringir a leitura.
- **`approvals_reviewer="auto_review"` para calar o aviso (#220):** o aviso some também com ele, mas um modelo revisor passaria a aprovar sozinho os pedidos de rodar fora do sandbox. Com o `never`, esses pedidos nem chegam a um revisor.
- **Deixar a política padrão e o aviso (#220):** o efeito era o mesmo, porque o `exec` recusa todo pedido, mas o aviso manda passar opções ao `codex exec resume` e faz parecer que algo está mal configurado.
- **`"none"` no lugar de `"deny"`:** o Codex 0.131.0 e o 0.132.0 aceitariam o perfil, mas sem fechar o `/tmp` (rodado), então o mínimo seria o mesmo. Desde a 0.133.0, o `none` é um apelido do `deny` que o Codex diz manter só por um tempo; quando ele sair, o `--run codex` pararia em toda versão nova.
- **`":slash_tmp"="deny"`, o nome do Codex para o `/tmp`:** dispensaria a exceção do Windows para o `/tmp`, mas o Codex só o reconhece desde a 0.137.0 (antes, avisa do nome desconhecido e o ignora), e não há nome para o `/var/tmp`.
- **Conferir a versão do Codex antes do brief:** fecharia a faixa da 0.133.0 à 0.155.x, mas pediria uma segunda chamada ao `codex`, pela mesma busca do binário (caminho real, `cmd.exe` no Windows), com a saída capturada, que hoje vai direto ao terminal. Nessa faixa, ficam abertas as pastas temporárias e, no macOS, uma home dentro delas, como antes do #219.
- **Negar só o `/tmp`, como pedia o #219:** o `/var/tmp` ficaria com leitura e escrita no macOS, pelo mesmo `:minimal`, e o mesmo segredo poderia estar lá.
- **Ler a raiz toda e negar só a home (`":root"="read"` e `"~"="deny"`):** o `git`, o Homebrew e o nvm voltariam a rodar, mas o agente leria o resto do disco (`/etc`, outros volumes, o `$TMPDIR`). E um Codex instalado dentro da home, como pelo nvm, cairia na mesma negação.
- **Liberar no perfil a leitura da pasta do binário, em vez de chamar pelo caminho real:** daria o mesmo resultado, com uma entrada a mais no perfil, montada a partir de um caminho da máquina do dev.
- **No Windows, `shell: true` para o `.cmd`:** o Node junta os argumentos sem citá-los, o que quebraria as aspas do perfil do Codex, e avisa da depreciação (DEP0190). E, sem `ComSpec` no ambiente, o Node chamaria o `cmd.exe` pelo nome, que também é procurado na raiz.
- **No Windows, aceitar só `.exe`:** evitaria o `cmd.exe`, mas o `--run` deixaria de achar o Claude Code e o Codex instalados pelo npm, que só põem um `.cmd` no PATH.
- **No Windows, ler o `.cmd` do npm e chamar o `node` com o script direto:** evitaria o `cmd.exe`, mas dependeria do formato do arquivo gerado pelo npm e exigiria achar o `node` do mesmo jeito.

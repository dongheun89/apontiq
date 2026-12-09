# Segurança

## Como reportar

**Não abra issue pública para vulnerabilidade.** Use o relato privado do GitHub: [Security → Report a vulnerability](https://github.com/douglaskurotaki/apontiq/security/advisories/new). Só quem mantém o projeto vê o relato.

Inclua a versão (`apontiq --version`), o comando ou o workflow, o que acontece e como reproduzir. Não cole tokens reais: se um token apareceu num log ou num relato, revogue e gere outro antes de qualquer coisa.

A resposta inicial sai em até 7 dias. A correção vai para a versão mais recente publicada no npm, com o crédito a quem reportou, se quiser.

## Versões cobertas

Só a versão mais recente no npm recebe correções. Atualize com `npm install -g apontiq@latest`.

## Os tokens que o Apontiq usa

| Token | Para quê | Onde nunca deve chegar |
|---|---|---|
| Token do GitHub: `GH_TOKEN`, `GITHUB_TOKEN` ou o login do `gh` | Ler PRs e threads; publicar o commit status (`status --post`) e responder threads (`reply`) | Ao classificador (`claude -p`, `codex exec`), ao agente do `--run`, ao cache e aos logs |
| Login da assinatura do Claude Code ou do Codex; na Action, o secret `CLAUDE_CODE_OAUTH_TOKEN` | Classificar threads e rodar o agente do `--run` pela assinatura | Ao repositório, ao cache e aos logs |
| `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `CODEX_API_KEY` | Nada: o Apontiq não usa chave de API | São tiradas do ambiente dos processos de modelo e de agente, para nada ser cobrado como API |

O texto dos comentários de review é escrito por qualquer pessoa que comenta no PR e chega ao modelo e ao agente. Por isso a CLI:

- tira os tokens do GitHub (`GH_TOKEN`, `GITHUB_TOKEN`, `GH_ENTERPRISE_TOKEN`, `GITHUB_ENTERPRISE_TOKEN`) do ambiente de todo processo de modelo ou agente;
- roda o classificador isolado (`claude -p --safe-mode --tools ""`, `codex exec --sandbox read-only`), a partir de um diretório temporário;
- roda o agente do `--run` sem rede e sem token do GitHub, então ele não faz push nem fala com o GitHub ([ADR-0006](docs/adr/0006-run-so-edita.md)). O Claude Code só lê e edita arquivos, sem terminal; já o Codex roda no sandbox `workspace-write`, que executa comandos locais e escreve no repositório e nos diretórios temporários (`/tmp` e `$TMPDIR`). O brief proíbe commit e push, e a CLI avisa quando o agente mexe em caminhos que rodam código (`.git/`, `.github/`, `.husky/`, `.claude/`, `.codex/`, `package.json`, lockfiles). O aviso compara, de antes e de depois, o `git status`, os arquivos ignorados pelo git nessas pastas (como o `.claude/settings.local.json`), a configuração local do git, com os arquivos que ela inclui (`include.path`), e os hooks (`.git/hooks/` ou a pasta do `core.hooksPath` de antes da execução; se o agente trocar essa configuração, o aviso lista `.git/config`, e a pasta nova precisa ser conferida à mão). Ele não vê mudança no resto de `.git/`, como `.git/info/` e a configuração própria de uma worktree (`config.worktree`), num arquivo ignorado fora de `.github/`, `.husky/`, `.claude/` e `.codex/` (um `package.json` ignorado, por exemplo), nem dentro de um repositório aninhado no clone, como uma worktree em `.claude/worktrees/`;
- na GitHub Action, lê o `.apontiq.json` da branch base, nunca do código do PR, e não roda em `pull_request_target`.

## O que conta como vulnerabilidade

- Um token do GitHub ou da assinatura que chega ao modelo, ao agente, ao cache em `~/.cache/apontiq` ou a um log.
- Um comentário de review que faz o classificador executar comando ou escrever arquivo, ou que tira o agente do `--run` do isolamento descrito acima: o Claude Code rodando comando, ou qualquer dos dois acessando a rede ou o GitHub, fazendo push, ou escrevendo fora do repositório (e, no Codex, dos diretórios temporários).
- Um PR (inclusive de fork) que faz a Action publicar com o token do workflow, ler o secret da assinatura ou trocar a configuração do time.
- Dados de review gravados dentro do repositório analisado sem o `init` ou o `--run`.

Um tema errado da classificação ou um achado fechado no estado errado é bug, não vulnerabilidade: abra uma [issue](https://github.com/douglaskurotaki/apontiq/issues/new/choose).

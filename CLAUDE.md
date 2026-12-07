# CLAUDE.md

Guia para o Claude Code (e outros agentes) trabalhando neste repositório. As convenções de contribuição estão em `AGENTS.md`; este arquivo cobre arquitetura e armadilhas.

O Apontiq é uma CLI em **Node 24 + TypeScript**, sem dependências de runtime. A língua do produto é **pt-BR**: mensagens, relatório, help e docs. Identificadores no código ficam em inglês, exceto os valores de domínio que aparecem no relatório (`corrigido`, `ignorado`, slugs de tema).

## Comandos

- `npm test`: `node --test "test/**/*.test.ts"`. O Node 24 roda `.ts` direto (type stripping), sem build.
- Um arquivo só: `node --disable-warning=ExperimentalWarning --test test/closure.test.ts`.
- `npm run typecheck`: `tsc --noEmit`, cobre `src/` e `test/`.
- `npm run build`: `tsc` para `dist/`. Só é necessário para publicar ou para o `npm link`.
- `npm run dev -- scan --repo dono/nome`: roda a CLI a partir de `src/`.

Neste Mac, `node` e `npm` sem caminho falham no shell automatizado (o stub do nvm está quebrado). Use `/opt/homebrew/bin/node` e `/opt/homebrew/bin/npm`, ou exporte `PATH=/opt/homebrew/bin:$PATH`.

## Restrições do TypeScript

O código precisa rodar com type stripping, então só vale sintaxe apagável: nada de `enum`, `namespace` ou parameter properties. O `erasableSyntaxOnly` do tsconfig acusa isso.

- Imports relativos usam a extensão `.ts`. O `rewriteRelativeImportExtensions` reescreve para `.js` no build.
- Imports só de tipo usam `import type` (por causa do `verbatimModuleSyntax`).
- `import.meta.main` não existe no Node 24.1. Por isso `src/cli.ts` só chama `main()`, e os testes importam de `src/main.ts`.

## Arquitetura

`cli.ts` → `main.ts` despacha para o registro `COMMANDS`; o help geral sai dele. Cada comando é um módulo de `commands/` que exporta um `Command` (`commands/command.ts`, com os helpers `resolveRepo`, `resolveConfig`, `resolvePullRequestNumber`, `resolveClassifier`) e expõe a lógica testável em `run<Algo>(options, deps)`.

| Comando | Núcleo |
| --- | --- |
| `scan` | `github/pull-requests.ts` → `classify/cached.ts` → `report/aggregate.ts` → `report/markdown.ts`; anexa as Regras do time (`report/team-rules.ts`) e a medição do preflight (`domain/preflight-measure.ts`) |
| `preflight` | `domain/preflight.ts` (prior por tema e regras por caminho) → `report/brief.ts`; `--run` via `agent/run.ts` |
| `status` | `report/status.ts` (contagem em `domain/finding.ts`, ids `a-`, severidade de bot em `domain/bot-severity.ts`); `--post` publica `apontiq/fechamento` via `github/rest.ts` + `report/commit-status.ts` |
| `resolve` | reaproveita `loadStatus` → `report/resolve.ts`; `--run` via `agent/run.ts` ([ADR-0006](docs/adr/0006-run-so-edita.md)) |
| `reply` | `domain/reply.ts` (trava de estado) → `github/reply.ts` |
| `init` | `init/templates.ts` + `domain/agents-block.ts` (bloco marcado, idempotente) |

Peças compartilhadas:

- **Classificadores:** a interface `Classifier` (`classify/classifier.ts`) é o ponto de troca de provedor; `classify/factory.ts` escolhe entre `claude-code.ts` e `codex.ts`. Ids que o modelo pulou ficam fora do mapa e a próxima execução tenta de novo. O prompt usa ids curtos (`t1`, `t2`…) e o `parseItems` descarta o que sai do schema.
- **Cache:** `store/cache.ts`, em `~/.cache/apontiq`. `classify/cached.ts` e `classify/rules-cached.ts` só classificam o que falta.
- **Fechamento mecânico primeiro** (`domain/closure.ts`, [ADR-0005](docs/adr/0005-fechamento-mecanico-primeiro.md)): SHA de commit do PR numa resposta do autor do PR ou do autor do commit vence tudo ([ADR-0008](docs/adr/0008-sha-so-fecha-pelo-autor.md); bots nunca); o veredito do classificador decide as demais respostas; depois `isResolved` e `isOutdated`, nessa ordem.
- **Taxonomia** (`domain/taxonomy.ts`): se mudar o sentido de um slug ou descrição, incremente `TAXONOMY_VERSION` (o cache descarta o que veio de outra versão). Enum do schema e system prompt saem da mesma lista.
- **Regras do time:** `rules/load-team-rules.ts` lê o histórico git dos arquivos de regras (`domain/team-rules.ts`), `classify/rules.ts` as classifica por tema e `domain/rule-paths.ts` as casa com caminhos.
- **Limpeza de texto** (`domain/comment-text.ts`): único caminho do texto de comentário até o modelo ou o agente.
- **GitHub Action:** `action.yml` + `src/action/` (roda `status --post`). **Release:** `.github/workflows/release.yml`, `scripts/release-notes.ts`, `scripts/changelog-section.ts`; `scripts/smoke.sh` testa o tarball instalado.
- **Efeitos de processo** (cwd, env, relógio, stdout, log, git, GraphQL, REST) chegam pelo `CommandContext`; `context.graphql()` é preguiçoso (comando que não fala com o GitHub nunca procura token).

## Armadilhas

- **Texto de comentário é dado não confiável** (qualquer pessoa escreve). Onde chegar a um modelo ou agente, passe por `cleanCommentText`/`indentCommentText` e mantenha delimitado/citado, nunca como instrução (ver `classify/prompt.ts`, `classify/rules.ts`, `report/resolve.ts`).
- **Teste:** `fakeContext(overrides)` de `test/fixtures.ts` é a única forma de montar um `CommandContext`; campo novo no contexto ganha default só lá.
- **`--run` só edita** ([ADR-0006](docs/adr/0006-run-so-edita.md)): nunca dê ao agente push, resposta no GitHub, bypass de permissão nem chave de API no ambiente. O `AGENTS.md` lista as proteções.
- **Saídas `--json` carregam `schemaVersion`** (`report/status.ts`, `report/resolve.ts`): só adicione campos; renomear ou remover exige subir a versão.
- **Severidade de bot** só vale no comentário de abertura de um bot ([ADR-0007](docs/adr/0007-severidade-do-bot-como-sinal-de-grave.md)); leia o texto bruto, antes da limpeza.

## Armadilhas do `claude -p`

- **`--bare` não serve aqui:** ele só aceita `ANTHROPIC_API_KEY` e ignora o login da assinatura. O isolamento vem de `--safe-mode`, `--tools ""` e do cwd em `os.tmpdir()`.
- **A chave de API tem precedência sobre o login.** Com `ANTHROPIC_API_KEY` no ambiente, o Claude Code cobra como API. O adaptador remove a variável do ambiente do processo filho, e isso tem teste.
- **A resposta estruturada vem em `structured_output`** no JSON de `--output-format json`. Quando `is_error` é true, a mensagem está em `result`.

## Privacidade

Dados de repositórios analisados (PRs, comentários, relatórios) **nunca** entram neste repositório, que é público. O cache fica em `~/.cache/apontiq`. Fixtures de teste usam dados inventados (`acme/api`).

## Docs

Toda mudança de comportamento atualiza o `README.md`. A direção de produto fica em `docs/product/`. Decisões técnicas difíceis de reverter viram ADR em `docs/adr/NNNN-slug.md`, com numeração sequencial. O vocabulário do domínio está em `GLOSSARY.md`: use esses termos em código, issues e PRs.

## Agent skills

### Issue tracker

As issues ficam no GitHub Issues de douglaskurotaki/apontiq, via `gh`. Os specs usam o rótulo `spec`, e os tickets são sub-issues deles. Ver `docs/agents/issue-tracker.md`.

### Triage labels

Usamos os cinco rótulos canônicos com o mesmo nome (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`). Ver `docs/agents/triage-labels.md`.

### Domain docs

Contexto único: `GLOSSARY.md` na raiz e `docs/adr/`. Ver `docs/agents/domain.md`.

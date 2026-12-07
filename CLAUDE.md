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

```
cli.ts → main.ts            despacha para o COMMANDS (registro); help geral sai do registro
       → commands/command.ts  Command { name, summary, help, run(args, context) } + helpers
                              (resolveRepo, resolveConfig, resolvePullRequestNumber, positiveInt)
       → commands/scan.ts     scanCommand (flags) → runScan(options, deps)
           github/pull-requests.ts   PRs mergeados, um PR por número, PR aberto de uma branch
           classify/cached.ts        classifyWithCache: só classifica o que falta no cache
           classify/run-batches.ts   1º lote sozinho (falha rápido), depois em paralelo
           classify/claude-code.ts   spawn `claude -p` com JSON schema
           report/aggregate.ts       toRows → buildReport (fechamento, temas, priors)
           report/markdown.ts        renderização pt-BR
       config.ts  .apontiq.json (classifier.model, graveThemes, check.mode) com padrões
       git.ts     Git injetável: branch atual, raiz do repo
```

- **Comando novo:** é um módulo em `commands/` que exporta um `Command`, mais uma linha no `COMMANDS` de `main.ts`.
- **Efeitos de processo** (cwd, env, relógio, stdout, log, git, GraphQL) chegam pelo `CommandContext`. Os testes passam fakes. O `context.graphql()` é preguiçoso: comando que não fala com o GitHub nunca procura token. A lógica testável fica em funções `run<Algo>(options, deps)`, como o `runScan`.
- **A interface `Classifier`** (`classify/classifier.ts`) é o ponto de troca de provedor. Um adaptador novo (Codex, Claude API) implementa `classify(batch) → Map<threadId, Classification>`. Ids que o modelo pulou ficam de fora do mapa, e a próxima execução tenta de novo.
- **O estado de fechamento é mecânico primeiro** (`domain/closure.ts`). Uma resposta que cita SHA de commit do PR vence tudo. O veredito do classificador só decide respostas sem SHA. Depois vêm as flags `isResolved` e `isOutdated`, nessa ordem.
- **A taxonomia** fica em `domain/taxonomy.ts`. Se mudar o sentido de um slug ou de uma descrição, incremente o `TAXONOMY_VERSION`: o cache considera obsoleto o que foi classificado com outra versão. O enum do JSON schema e o system prompt saem da mesma lista.
- **O prompt usa ids curtos** (`t1`, `t2`…), mapeados de volta para o node id do GitHub. O `parseItems` descarta tudo o que estiver fora do schema.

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

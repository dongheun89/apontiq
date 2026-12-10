# Commands

```bash
apontiq <comando> [opções]
apontiq <comando> --help   # help for one command
apontiq --version
```

::: info
The CLI speaks Brazilian Portuguese for now: messages, help, reports and briefs are in Portuguese. The output samples in these docs are shown exactly as printed. The [glossary below](#output-glossary) maps the terms you will see.
:::

| Command | When to use | What it does | Talks to |
|---|---|---|---|
| [`scan`](/commands/scan) | Once, then from time to time | Review diagnosis from merged PRs: closure, reviewer scorecard, themes, predicted review by path, team rules and preflight measurement | GitHub (read) and the classifier |
| [`init`](/commands/init) | Once per repository | Creates `.apontiq.json`, the Claude Code skill and a block in AGENTS.md | Local files only |
| [`preflight`](/commands/preflight) | Before you open the PR | Predicted review for the local diff, with the historical probability and examples | Local git and the cache only |
| [`status`](/commands/status) | While the PR is open | The PR's findings and closure; `--post` publishes the `apontiq/fechamento` (closure) commit status | GitHub and the classifier |
| [`resolve`](/commands/resolve) | After the review | A brief with every pending finding, for your agent | GitHub and the classifier |
| [`reply`](/commands/reply) | After each fix or refusal | Records the decision (`--sha` or `--refuse`) in the finding's thread | GitHub (write) |

`preflight` and `resolve` accept [`--run [claude|codex]`](/commands/run), which hands the brief to your agent instead of printing it. The agent only edits files.

## Common options

| Option | Commands | What it does |
|---|---|---|
| `--repo <dono/nome>` | all but `init` | Repository; defaults to the `origin` remote of the current directory |
| `--classifier <nome>` | `scan`, `status`, `resolve` | `claude` (`claude -p`) or `codex` (`codex exec`) |
| `--model <modelo>` | `scan`, `status`, `resolve` | Classifier model (`haiku`, `sonnet`, `opus`… for Claude) |
| `--no-classify` | `scan`, `status`, `resolve` | Does not call the classifier; uses only the mechanical closure and the cache |
| `--json` | `scan`, `preflight`, `status`, `resolve` | JSON output. The `status` and `resolve` outputs have `schemaVersion` |
| `--dry-run` | `init`, `status --post`, `reply` | Shows what it would do, without writing or publishing |

The CLI reaches GitHub with `GH_TOKEN`, `GITHUB_TOKEN` or your `gh` login. Optional configuration lives in [`.apontiq.json`](/guide/configuration).

## Output glossary {#output-glossary}

The terms below appear in the CLI output in Portuguese. JSON keys are in English, but state values stay in Portuguese (`corrigido`, `resolvido_sem_registro`).

| Output | In English | Where |
|---|---|---|
| `pendente`, `Pendentes` | pending: no decision yet, on a PR that is not merged | `status`, `resolve`, commit status |
| `corrigido`, `Corrigido` | fixed | `scan`, `status` |
| `recusado`, `Recusado` | refused: a reply refuses or postpones, with a reason | `scan`, `status` |
| `resolvido sem registro` | resolved without a record: the thread was resolved, but no reply records a decision | `scan`, `status` |
| `alterado sem registro` | changed without a record: the code on the line changed (outdated thread), but no reply records a decision | `scan`, `status` |
| `ignorado`, `Ignoradas` | ignored: no decision at merge | `scan`, `status` of a merged PR |
| `decidido`, `Decididos` | decided: fixed, refused, resolved without a record or changed without a record | `status`, commit status |
| `grave`, `graves`, `GRAVE` | severe | `scan`, `status`, `resolve`, commit status |
| `achado`, `achados` | finding, findings | `status`, `resolve` |
| `sem tema`, `thread sem tema` | without a theme, thread without a theme | `status`, commit status |
| `duplicata`, `duplicata de`, `grupo de duplicatas` | duplicate, duplicate of, duplicate group | `status`, `resolve` |
| `(desatualizada)` | outdated: the commented line changed after the thread was opened | `status`, `resolve` |
| `bot`, `colega`, `autor do PR` (`Autor do PR (self-review)` in `scan`) | bot, peer, PR author: the kind of reviewer | `scan`, `status`, `resolve` |
| `severidade máxima`, `alta`, `média`, `baixa` | highest, high, medium, low severity, as a bot wrote it | `status`, `resolve` |
| `aberto`, `mergeado`, `fechado sem merge` | open, merged, closed without merge: the PR state | `status` |
| `apontiq/fechamento` | the closure commit status | `status --post`, GitHub Action |
| `aviso`, `bloqueio` | warning, blocking: the values of `check.mode` | `.apontiq.json` |
| `outro`, `nenhum` | other (outside the taxonomy, with a suggested new label), none (a rule with no theme) | `scan` |
| `Diagnóstico de review` | review diagnosis: the title of the `scan` report | `scan` |
| `Fechamento`, `Revisor`, `Classificadas` | closure, reviewer, classified | `scan` |
| `Achados graves ignorados` | ignored severe findings | `scan` |
| `Placar dos revisores`, `Achados`, `Colegas` | reviewer scorecard, findings, peers | `scan` |
| `Resolvido, linha alterada`, `Resolvido, sem mudança`, `Mudou o código` | resolved with the line changed (a likely fix), resolved with the line unchanged (a likely dismissal), changed the code (fixed, resolved with the line changed, and changed without a record) | `scan` (reviewer scorecard) |
| `Tema grave`, `Graves ignorados` | severe theme, ignored severe findings: shares per reviewer | `scan` (reviewer scorecard) |
| `Temas`, `Tema`, `Rótulos novos sugeridos` | themes, theme, suggested new labels | `scan` |
| `Review previsto por caminho`, `Caminho`, `% no caminho` | predicted review by path, path, % on the path | `scan` |
| `Regras do time` | team rules | `scan`, `preflight` |
| `Previstos que caíram`, `Com preflight`, `Sem preflight (linha de base)`, `poucos dados` | predicted themes that came up anyway, with preflight, without preflight (baseline), not enough data | `scan` (preflight measurement) |
| `Achados do PR` | findings of the PR | `status` |
| `Review previsto`, `Histórico usado`, `Probabilidade histórica`, `O que verificar`, `Arquivos do diff`, `Comentários passados nesse caminho` | predicted review, history used, historical probability, what to check, files in the diff, past comments on this path | `preflight` |
| `Regras do time que citam este diff` | team rules that cite this diff | `preflight` |
| `Resolver o PR`, `Id`, `Ids` | resolve the PR, id, ids | `resolve` |
| `Próximos passos`, `caminhos sensíveis` | next steps, sensitive paths | `--run` |
| `corrigir`, `recusar` | fix, refuse: the agent's decision for each id | `--run` |
| `criado`, `atualizado`, `sem mudança`, `pulado` | created, updated, unchanged, skipped | `init` |
| `Corrigido em <sha>.`, `Não vou aplicar: <motivo>` | Fixed in `<sha>`., I won't apply this: `<reason>` | `reply` |
| `<comando>`, `[opções]`, `<dono/nome>`, `<nome>`, `<modelo>`, `<janela>`, `<arquivo>`, `<motivo>`, `AAAA-MM-DD` | command, options, owner/name, name, model, window, file, reason, YYYY-MM-DD | `--help` and the options tables |

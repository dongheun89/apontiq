# Review diagnosis: `apontiq scan`

Measures a repository's review from its merged PRs: how much of it gets closed, what it is about and where each theme shows up.

```bash
cd ~/codigo/meu-repo
apontiq scan                          # last 6 months of the origin remote
apontiq scan --since 90d --out diagnostico.md
apontiq scan --repo dono/nome --max-prs 100 --model haiku
apontiq scan --classifier codex       # classifies with Codex instead of Claude
apontiq scan --no-classify            # closure only, without calling the classifier
```

```
# Diagnóstico de review: dono/nome

PRs mergeados criados de 07/06/2026 a 07/12/2026.

| | |
|---|---|
| PRs | 80 (61 com threads de review) |
| Threads | 289 |
| Classificadas | 289, com claude-code:haiku |

## Fechamento

Estado de cada achado no merge. **Ignorado**: nenhuma resposta com decisão, thread não resolvida e código intocado.

| Revisor | Threads | Corrigido | Recusado | Resolvido sem registro | Alterado sem registro | Ignorado |
|---|---|---|---|---|---|---|
| Bot | 170 | 12% | 4,1% | 31% | 22% | 31% |
…
```

After the closure come the ignored severe findings, the themes, the predicted review by path, the team rules and the preflight measurement (see [What the report shows](#what-the-report-shows)). The report is in Portuguese; the [output glossary](/commands/#output-glossary) translates its section names and states.

## Options

| Option | Default | What it does |
|---|---|---|
| `--repo <dono/nome>` | `origin` remote | Repository to analyze |
| `--since <janela>` | `6m` | `90d`, `6w`, `6m`, `1y` or `AAAA-MM-DD` |
| `--max-prs <n>` | all | Limits the PRs read, from newest to oldest |
| `--classifier <nome>` | `claude` | `claude` (`claude -p`) or `codex` (`codex exec`) |
| `--model <modelo>` | `sonnet` with claude; Codex's own default with codex | Classifier model (`haiku`, `sonnet`, `opus`… for Claude) |
| `--batch-size <n>` | `30` | Threads per classifier call |
| `--concurrency <n>` | `2` | Calls in parallel |
| `--reclassify` | — | Classifies again what is already in the cache |
| `--no-classify` | — | Does not call the classifier; shows only the closure |
| `--json` | — | Report in JSON |
| `--out <arquivo>` | stdout | Writes the report to a file |

For a sense of timing: 80 PRs from a large public repository gave 289 threads, classified in about 1 minute. Inside a clone, the first run also links the team rules to themes (see [Team rules](#team-rules)), and that part is the slowest: a few hundred rules take a few minutes, with progress in the log (`Regras: 40/180`). The result stays in the cache, so later runs skip this step.

### When the classifier is not logged in {#classifier-login}

If `claude -p` or `codex exec` fails because of authentication (not logged in, login not read, session expired, API key requested), the scan stops at the first batch that fails that way, with the cause and the next step, instead of trying every batch to fail the same way:

```
$ apontiq scan
Classificando 289 threads em 10 lote(s) com claude-code:sonnet…
apontiq: O classificador não conseguiu entrar: claude -p sem login válido (Not logged in · Please run /login). Rode `claude` para entrar com a sua assinatura, ou use `--no-classify` para seguir só com o fechamento mecânico.
```

With Codex the next step is `codex login`. The command exits with code 1. What earlier batches already classified stays in the cache. Any other batch error keeps the usual behavior: a later batch that fails is skipped, the log says which one, and the next run tries it again.

## What the report shows

### Closure

This is the state of each finding (review thread) at merge, by kind of reviewer: bot, peer or the PR author (self-review).

| State | How it is detected |
|---|---|
| `corrigido` (fixed) | The PR author or the commit author replies citing a commit from the PR (SHA or link), or the classifier reads in a reply that the fix was made |
| `recusado` (refused) | The reply refuses or postpones, with a reason |
| `resolvido sem registro` (resolved without a record) | Thread resolved with no reply that records a decision |
| `alterado sem registro` (changed without a record) | The code on the line changed (outdated thread) with no reply that records a decision |
| `ignorado` (ignored) | None of the above: no decision, not resolved and the code untouched |

A SHA closes the finding only when it comes from someone who can vouch for the fix ([ADR-0008](https://github.com/douglaskurotaki/apontiq/blob/main/docs/adr/0008-sha-so-fecha-pelo-autor.md)): the PR author or the author of the cited commit (the GitHub account linked to the commit's email). A reviewer writing "still breaks in abc1234", a bot (even a bot that authored the PR, such as Dependabot) or anyone else citing a commit closes nothing: the reply counts as a reply without a SHA, and the classifier decides. When the commit's email is not linked to any GitHub account, only the PR author closes the finding with that SHA. The same goes for PRs read from a cache written before this rule.

### Ignored severe findings

These are the themes of authorization/tenant, secrets or sensitive data, broken contract, race/lock, transaction/side effect, nil/edge case and input validation. The report links each PR where one of them was ignored.

### Themes

Each finding's theme comes from a taxonomy of 26 themes (`src/domain/taxonomy.ts`). Anything that does not fit becomes a suggested new label.

### Large PRs

From each PR, `scan` reads the first 100 threads, the first 20 comments of each thread and the last 100 commits. When a PR has more than that, the report says so right below the summary: "N PRs tinham mais threads, comentários ou commits do que o scan lê" (N PRs had more threads, comments or commits than the scan reads). In those PRs, a "Corrigido em `<sha>`" (fixed in) reply past the cut is not seen. `status`, `resolve` and `reply` read the whole PR.

### Predicted review by path

Lists the themes that appear at least 2× more in a directory than in the whole repository, for example "in `db/migrate`, 64% of threads are about migrations". The path needs at least 10 threads, and the theme at least 3. This is the basis of `apontiq preflight`.

## Team rules

This section shows the rules the team wrote for its agents and how often their theme came up in review afterward. It comes after the predicted review, and it is complete only when the scan runs inside a local clone of the analyzed repository (the `origin` remote must match `--repo`). Outside the clone, the section says it needs one, and the rest of the report comes out the same.

The same rule written in two files (AGENTS.md and CLAUDE.md) counts as two rules, each with its own added and removed dates: deleting it from one file does not remove it from the other. The history is read with fixed `a/` and `b/` prefixes, so a `diff.noprefix` in your git config does not get in the way.

```
## Regras do time

Regras adicionadas ao CLAUDE.md, ao AGENTS.md e às skills, lidas do histórico git: 48 regras (6 removidas depois), 31 ligadas a um tema.

- AGENTS.md removido em 30/09/2026: 5 regras

- A regra "Comentário não afirma fato de outro arquivo sem spec." entrou em 21/08/2026 (CLAUDE.md, 3f2a9c1); o tema comentario-afirma-sem-trava passou de 1% (3 de 290 threads) para 3,4% (10 de 294), em 60 dias antes e depois.
```

- **Where the rules come from.** From the git history of `CLAUDE.md`, `AGENTS.md` (at the root or in subfolders) and the skills in `.claude/skills/**/SKILL.md`. Each bullet, numbered item or paragraph that a commit adds or edits becomes a rule, with the commit's date and short SHA. Headings, code blocks, tables, bare links, front matter keys and short lines are left out, and so is anything that is not a rule: an intro that ends in a colon ("In the billing service folder:"), a path on its own (`src/billing/invoice.ts`) and a command on its own (`npm test`, or a line that starts with `npm`, `npx`, `pnpm`, `yarn`, `just`, `make`, `cargo`, `go`, `bundle`, `rails`, `python`, `pip`, `uv` or `git`). "Run `npm test` before opening a PR" is still a rule. An edited rule counts as a new rule on the date of the edit, and the previous version is marked as removed.
- **Rule theme.** A structured call to the same classifier as the scan (`claude -p` or `codex exec`, with the same model), separate from the thread classification and in batches of 40 rules (with one progress line per batch, as with threads), links each rule to a taxonomy theme, to a new label (`outro`, other) or to none (`nenhum`, none, for command descriptions and context). The result is cached by the hash of the rule text and the taxonomy version: the second run does not reclassify identical rules. Only the rules that were in force at some point in the scan window (added before its end and not removed before its start) go to the classifier: in a long history, rules removed months ago cost no call and stay out of the effect calculation. With `--no-classify`, only what was already in the cache shows up.
- **Effect.** For each rule with a theme, compares the theme's share of the classified threads in the 60 days before and the 60 days after the rule's date. The two windows shrink together to fit the scan period, so they always have the same length. Only rules with **at least 20 classified threads in each window** make it into the markdown; the others stay in the `--json`. The difference does not prove that the rule caused the change.

When no rule has enough threads, the section says so: "_Nenhuma regra com dados suficientes: cada janela precisa de pelo menos 20 threads classificadas._" (no rule has enough data: each window needs at least 20 classified threads). When a commit deletes an entire rules file (detected in the history, not by a heuristic), its removals are grouped into one line, "AGENTS.md removido em 30/09/2026: 5 regras" (AGENTS.md removed on 30/09/2026: 5 rules), instead of just inflating the count of removed rules. In the `--json`, the `teamRules` field carries `deletedFiles` (`file`, `removedAt`, `rules`), `unclassifiedInWindow` and every rule, with `file`, `sha`, `addedAt`, `removedAt`, `fileDeleted`, `theme`, `newLabel` and `effect` (`windowDays`, and `before` and `after` with `threads`, `themeThreads` and `share`).

## Preflight measurement {#preflight-measurement}

The last section measures `apontiq preflight`: do the predicted themes still come up in review?

```
## Preflight

7 de 120 PRs mergeados passaram por preflight: [#812](https://github.com/dono/nome/pull/812), [#809](https://github.com/dono/nome/pull/809), …

**Previstos que caíram:** 3 de 11 temas previstos (27%) apareceram no review mesmo assim.

| Tema | Caminhos | Com preflight | Sem preflight (linha de base) | |
|---|---|---|---|---|
| migration-schema | `db/migrate` | 1 de 5 PRs (20%) | 14 de 22 PRs (64%) | |
| autorizacao-tenant | `app/graphql/mutations` | 2 de 4 PRs (50%) | 9 de 17 PRs (53%) | poucos dados |
```

The scan reads the runs recorded in `preflight-runs.json` in the cache and links each merged PR in the window to the latest run before the merge, by the PR's source branch or by a head SHA that is one of the PR's commits (the branch name survives a rebase; the SHA survives a renamed branch). For those PRs, it compares the predicted themes with the themes of the classified threads the PR received.

- **Predicted themes that came up (`Previstos que caíram`).** How many of the predicted themes appeared in review anyway, across the PRs with preflight.
- **Per predicted theme.** In how many PRs with preflight the theme still appeared in a thread on the predicted paths, against the baseline: the PRs without preflight that received classified threads on those same paths, and in how many of them the theme appeared. Every percentage comes with the count next to it. Because the scan does not read the PRs' files, the baseline only sees PRs that received some thread on the path.
- **Not enough data.** With fewer than 5 PRs on either side, the row is marked `poucos dados` (not enough data); with fewer than 5 PRs with preflight in total, the section warns that no conclusion is possible yet.

With no recorded run, the section is a single line telling you to run `apontiq preflight` before opening PRs. With runs but no matched merged PR, it says so instead of showing empty numbers. In the `--json`, the `preflight` field carries `runs`, `pullRequests`, `withPreflight` (per PR: `number`, `url`, `runAt`, `predicted`, `received`, `hits`), `predicted`, `hits`, `themes` (per theme: `theme`, `prefixes`, `withPreflight`, and `baseline` with `prs` and `appeared`, and `enoughData`) and `minSample`.

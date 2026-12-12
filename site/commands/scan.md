# Review diagnosis: `apontiq scan`

Measures a repository's review from its merged PRs: how much of it gets closed, what it is about and where each theme shows up.

```bash
cd ~/code/my-repo
apontiq scan                          # last 6 months of the origin remote
apontiq scan --since 90d --out diagnosis.md
apontiq scan --repo owner/name --max-prs 100 --model haiku
apontiq scan --classifier codex       # classifies with Codex instead of Claude
apontiq scan --classifier-auth api-key   # bills the API key in the environment, not the subscription
apontiq scan --no-classify            # closure only, without calling the classifier
apontiq scan --refresh                # ignores the cached PRs and reads the window again
```

```
# Review diagnosis: owner/name

Merged PRs created from Jun 7, 2026 to Dec 7, 2026.

| | |
|---|---|
| PRs | 80 (61 with review threads) |
| Threads | 289 |
| Classified | 289, with claude-code:haiku |

## Closure

State of each finding at merge. **Ignored**: no reply with a decision, thread not resolved and code untouched.

| Reviewer | Threads | Fixed | Refused | Resolved without a record | Changed without a record | Ignored |
|---|---|---|---|---|---|---|
| Bot | 170 | 12% | 4.1% | 31% | 22% | 31% |
…
```

After the closure come the ignored severe findings, the reviewer scorecard, the themes, the predicted review by path, the team rules and the preflight measurement (see [What the report shows](#what-the-report-shows)). The report and the progress lines follow the CLI [language](/commands/#language): English, or Brazilian Portuguese with a `pt*` locale. The `--json` is the same in both languages.

## Options

| Option | Default | What it does |
|---|---|---|
| `--repo <owner/name>` | `origin` remote | Repository to analyze |
| `--since <window>` | `6m` | `90d`, `6w`, `6m`, `1y` or `YYYY-MM-DD` |
| `--max-prs <n>` | all | Uses only the n newest PRs of the window |
| `--refresh` | — | Ignores the cached PRs and reads the window again from GitHub (see [Cache and resuming](#cache-and-resuming)) |
| `--classifier <name>` | `claude` | `claude` (`claude -p`) or `codex` (`codex exec`) |
| `--model <model>` | `sonnet` with claude; Codex's own default with codex | Classifier model (`haiku`, `sonnet`, `opus`… for Claude) |
| `--classifier-auth <mode>` | `subscription` | `subscription` or `api-key`: with `api-key`, the classifier uses the API key or cloud account in the environment (see [Classifying with an API key](/guide/privacy#api-key-mode)) |
| `--batch-size <n>` | `30` | Threads per classifier call |
| `--concurrency <n>` | `2` | Calls in parallel |
| `--reclassify` | — | Classifies again what is already in the cache |
| `--no-classify` | — | Does not call the classifier; uses only the themes already in the cache |
| `--json` | — | Report in JSON |
| `--out <file>` | stdout | Writes the report to a file |

The progress line `N PRs read (oldest: <date>)` gives the date of the oldest PR read **inside the window**: the page that reaches the window start also brings older PRs, and their dates are left out. In `apontiq scan --json`, every count the report shows as a percentage comes with that percentage, rounded as in the markdown: `closurePercentages`, `closureByKindPercentages`, and a `percent` or `percentages` field next to the counts of the scorecard, the themes, the paths, the team rules and the preflight measurement. 10 of 16 is `63` in the JSON and `63%` in the markdown; an empty sample is `null`. The two columns the markdown splits Ignored into when some thread has no verdict are always in the JSON, as `noReply` and `repliedWithoutVerdict`, next to `ignorado`. The counts and the exact `share` values stay as they were.

```json
"closure": { "total": 16, "corrigido": 6, "recusado": 0, "resolvido_sem_registro": 0, "alterado_sem_registro": 0, "ignorado": 10, "repliedWithoutVerdict": 0 },
"closurePercentages": { "corrigido": 38, "recusado": 0, "resolvido_sem_registro": 0, "alterado_sem_registro": 0, "ignorado": 63, "noReply": 63, "repliedWithoutVerdict": 0 }
```

For a sense of timing: 80 PRs from a large public repository gave 289 threads, classified in about 1 minute. Inside a clone, the first run also links the team rules to themes (see [Team rules](#team-rules)), and that part is the slowest: a few hundred rules take a few minutes, with progress in the log (`Rules: 40/180`). The result stays in the cache, so later runs skip this step.

### When the classifier is not logged in {#classifier-login}

If `claude -p` or `codex exec` fails because of authentication (not logged in, login not read, session expired, API key requested), the scan stops at the first batch that fails that way, with the cause and the next step, instead of trying every batch to fail the same way:

```
$ apontiq scan
Classifying 289 threads in 10 batches with claude-code:sonnet…
apontiq: The classifier could not sign in: claude -p has no valid login (Not logged in · Please run /login). Run `claude` to sign in with your subscription, or use `--no-classify` to continue with the mechanical closure only.
```

With Codex the next step is `codex login`. With `--classifier-auth api-key`, the message says the CLI rejected the credential in the environment and points at the key (`ANTHROPIC_API_KEY`, or `CODEX_API_KEY`/`OPENAI_API_KEY`) instead of the login; with no credential at all, the scan stops before reading GitHub (see [Classifying with an API key](/guide/privacy#api-key-mode)). The command exits with code 1. What earlier batches already classified stays in the cache. Any other batch error keeps the usual behavior: a later batch that fails is skipped, the log says which one, and the next run tries it again.

## Cache and resuming {#cache-and-resuming}

`scan` saves the merged PRs it reads to the [local cache](/guide/privacy#what-stays-in-the-local-cache) after each page of 20, so it never loses what it already read.

- **Next runs.** A new `scan` starts from the cache and asks GitHub only for what is missing: the PRs merged or updated since the previous scan, by update date, so a PR opened before the last scan and merged after it shows up too; and, when the window goes further back than the cache, the older PRs.
- **API rate limit.** When GitHub refuses a request for the rate limit, `scan` stops with exit code 1, says how many PRs are already in the cache and when the limit resets (local time), and running the same command again picks up where it stopped. It does not wait for the limit by itself.
- **What the cache does not see.** Each PR stays as it was read. A late reply or a thread resolved after the merge only comes in if GitHub moved the PR's update date. `--refresh` ignores the cached PRs and reads the whole window again; the classifications stay in the cache.

```bash
apontiq scan --repo owner/name --since 60d --no-classify
```

Here the rate limit stops the scan after 340 PRs:

```
Fetching merged PRs of owner/name created since 2026-10-11…
  20 PRs read (oldest: 2026-12-04)
  …
  340 PRs read (oldest: 2026-11-02)
apontiq: GitHub refused the request for the API rate limit. 340 PRs of owner/name are already in the cache. The limit resets at 03:42 PM. After that, run the same command again: the scan continues where it stopped.
```

The same command, after 03:42 PM:

```
Fetching merged PRs of owner/name created since 2026-10-11…
  340 PRs of the window are already in the cache; the scan only fetches what changed or is missing.
  3 PRs read (merged or updated since the last scan)
  23 PRs read (oldest: 2026-10-30)
  …
```

If a `scan --refresh` stops at the rate limit, the message says how to resume. Once it has saved a page of the new reading, run it again without `--refresh`: with the flag, it would start over from the newest PR. If it stopped before saving any page, run it again with `--refresh`: without the flag, the scan would resume from the old cache and skip the re-read.

## What the report shows

### Closure

This is the state of each finding (review thread) at merge, by kind of reviewer: bot, peer or the PR author (self-review).

| State | How it is detected |
|---|---|
| Fixed (`corrigido`) | The PR author or the commit author replies citing a commit from the PR (SHA or link), or the classifier reads in a reply that the fix was made |
| Refused (`recusado`) | The reply refuses or postpones, with a reason |
| Resolved without a record (`resolvido_sem_registro`) | Thread resolved with no reply that records a decision |
| Changed without a record (`alterado_sem_registro`) | The code on the line changed (outdated thread) with no reply that records a decision |
| Ignored (`ignorado`) | None of the above: no decision, not resolved and the code untouched |

A SHA closes the finding only when it comes from someone who can vouch for the fix ([ADR-0008](https://github.com/douglaskurotaki/apontiq/blob/main/docs/adr/0008-sha-so-fecha-pelo-autor.md)): the PR author or the author of the cited commit (the GitHub account linked to the commit's email). A reviewer writing "still breaks in abc1234", a bot (even a bot that authored the PR, such as Dependabot) or anyone else citing a commit closes nothing: the reply counts as a reply without a SHA, and the classifier decides. When the commit's email is not linked to any GitHub account, or is linked to an account GitHub can no longer return (suspended or deleted), only the PR author closes the finding with that SHA. The same goes for PRs read from a cache written before this rule.

#### Without a classifier {#without-a-classifier}

With no verdict from the classifier, no reply becomes `Refused`, and `Fixed` counts only the SHA the author cites. `--no-classify` makes no new call but reuses the cache: a thread classified earlier, with the same replies, keeps its verdict. A thread has no verdict when it was never classified (with `--no-classify`, or because its batch failed) or when it got a new reply after the cached classification and the scan did not classify it again: the cached theme still holds, but the old verdict does not. So the report does not lump everything into `Ignored`:

- A line at the top, right under the summary, warns that `Fixed` counts only a cited SHA. When only some threads have no verdict, the line says how many.
- The `Ignored` column splits in two. **No reply** is a thread where no person replied with a decision. **Replied, no verdict** is a thread where a person replied without citing a SHA, without resolving the thread and without changing the line: it may have been a fix or a refusal, and only the classifier would tell which.
- Only a person's reply counts. A reply from a bot, the reviewer itself saying "Addressed in …" or another bot, leaves the thread in `No reply`.
- The reviewer scorecard splits the same way. It also splits when only the verdict over people's replies is missing, in a cache entry from before that verdict, and its legend explains the two columns.

```bash
apontiq scan --repo owner/name --no-classify
```

```
# Review diagnosis: owner/name

Merged PRs created from Jun 7, 2026 to Dec 7, 2026.

| | |
|---|---|
| PRs | 80 (61 with review threads) |
| Threads | 289 |
| Classified | 0 |

**Without a classifier:** Fixed counts only a reply in which the author of the PR or of a commit cites the SHA of a PR commit. The other replies have no verdict: without the classifier, the report cannot tell a fix from a refusal.

## Closure

State of each finding at merge. **No reply**: no reply from a person with a decision, thread not resolved and code untouched. **Replied, no verdict**: a person replied without citing a SHA, the thread was not resolved and the code was left untouched, but there is no classifier verdict to tell a fix from a refusal. The two columns add up to the `ignorado` state.

| Reviewer | Threads | Fixed | Refused | Resolved without a record | Changed without a record | No reply | Replied, no verdict |
|---|---|---|---|---|---|---|---|
| Bot | 170 | 2.9% | 0% | 31% | 22% | 28% | 16% |
…
```

The state in the `--json` does not change: both columns are still `ignorado`. Each closure count (`closure`, `closureByKind` and the `closure` of each `reviewerScorecard` row) gains `repliedWithoutVerdict`, how many of the ignored threads had a person's reply without a verdict, and the report gains `withoutVerdict`, how many threads have no verdict. When every thread has both verdicts, the one over every reply and the one over people's replies, both numbers are 0 and the report stays as before. A cache entry from before the people-only verdict has only the first, so `withoutVerdict` is 0 but the scorecard can still split. The `status` closure and the gate do not change: there, a reply without a verdict is still pending.

### Ignored severe findings

These are the themes of authorization/tenant, secrets or sensitive data, broken contract, race/lock, transaction/side effect, nil/edge case and input validation. The report links each PR where one of them was ignored.

### Reviewer scorecard

How much each reviewer is listened to, in your team's own history. Each bot gets a row, by login. People are grouped into two rows, `Peers` and `PR author (self-review)`, and never named: the scorecard compares reviewers, it does not rate people. Rows are sorted by number of findings.

```
## Reviewer scorecard

How much each reviewer is listened to. Each bot gets a row, by login; people are grouped into two rows, peers and the PR author, without names. Replies from bots, the reviewer itself or another one, count as nobody's answer, so a bot's shares can differ from the Bot row of the Closure table.

**Resolved, line changed**: thread resolved with the line already changed, a likely fix. **Resolved, unchanged**: resolved with the line intact, a likely dismissal. **Changed the code** adds up fixed, resolved with the line changed and changed without a record: it is a signal, not proof, because the line may have changed for another reason. **Severe theme**: share of the classified findings that fell in a severe theme. **Severe ignored**: share of the severe ones that reached the merge without a decision. **Repeats**: share of the classified findings that repeat one another reviewer opened earlier in the same PR (same theme, same file, lines at most 10 apart). **Unique**: share that no other reviewer pointed out in the PR. A bot pointing twice at the same spot repeats no one; among people, each person is a reviewer, so a peer repeating another peer counts.

| Reviewer | Findings | PRs | Fixed | Refused | Resolved, line changed | Resolved, unchanged | Changed without a record | Ignored | Changed the code | Severe theme | Severe ignored | Repeats | Unique |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `coderabbitai[bot]` | 120 | 48 | 10% | 5% | 18% | 15% | 25% | 27% | 53% | 22% | 35% | 3.3% | 81% |
| Peers | 96 | 40 | 43% | 11% | 9.4% | 5.2% | 18% | 14% | 70% | 16% | 13% | 9.4% | 72% |
| `copilot-pull-request-reviewer[bot]` | 50 | 31 | 4% | 0% | 6% | 28% | 18% | 44% | 28% | 14% | 71% | 38% | 44% |
| PR author (self-review) | 23 | 15 | 26% | 4.3% | 8.7% | 4.3% | 39% | 17% | 74% | 13% | 33% | 4.3% | 87% |
```

- **Findings and PRs.** `Findings` counts the threads the reviewer opened, and `PRs` the merged PRs where they opened at least one.
- **Closure shares.** They add up to 100% per row: `Fixed`, `Refused`, the two halves of resolved without a record, `Changed without a record` and `Ignored`. Without a classifier, `Ignored` becomes `No reply` and `Replied, no verdict` (see [Without a classifier](#without-a-classifier)). `Changed the code` adds up fixed, resolved with the line changed and changed without a record. It is a signal, not proof: the line may have changed for another reason.
- **Resolved, split in two.** `Resolved, line changed` is a resolved thread that is also outdated: a likely fix. `Resolved, unchanged` is a resolved thread whose line was left as it was: a likely dismissal. It is the strongest mechanical sign of a noisy bot. When a person replied, a cited commit and then the classifier's verdict decide first, so a verdict of `aceite` (accepted) or `recusa` (refused) moves the thread to `Fixed` or `Refused`.
- **Bot replies do not count.** A reply written by a bot, the reviewer itself or another one, is nobody's answer: a thread that only bots replied to is decided by the resolved and outdated flags. The verdict the scorecard reads also leaves bots out: the classifier gives a second verdict, over people's replies alone, so a person's "I'll check" followed by a bot's "Fixed." is not a fix. That is why a bot's shares can differ from the `Bot` row of the closure table, which still reads bot replies through the verdict over every reply. A thread that both bots and people replied to, classified before this second verdict existed, is classified again once on the next run; with `--no-classify`, the flags decide it.
- **With the classifier.** `Severe theme` is the share of the reviewer's classified findings that fall in a severe theme, and `Severe ignored` is the share of those that reached the merge with no decision. `--no-classify` does not call the classifier but still reads the themes an earlier run left in the cache, so these columns, and the two repetition ones, show up whenever some finding has a theme. With no finding classified, they are left out, and a line under the table says they depend on the classifier.
- **Repetition between reviewers.** `Repeats` is the share of the reviewer's classified findings that repeat a finding another reviewer opened earlier in the same PR. `Unique` is the share that no other reviewer pointed out in the PR. Two findings point at the same thing by the [duplicate rule](/commands/status#duplicates) of `status`: same theme, same file and lines at most 10 apart, chained (a near b and b near c put all three together); an outdated thread counts by the line it was opened on. Who came first is decided by the time of the opening comment, so in a PR where CodeRabbit points at line 10 and Copilot, later, at line 12 with the same theme, the Copilot finding repeats and the CodeRabbit one does not. Neither is unique. Two duplicates from different reviewers opened at the same instant are a tie: neither came first, so neither counts in `Repeats` or in `Unique`. That is why the two columns do not add up to 100%: the rest is the findings the reviewer opened first and another one repeated later, and the ties.
- **Who counts as another reviewer.** Each bot, by login, and each person, by login, even though people show up only in the `Peers` and `PR author` groups. A bot pointing twice at the same spot does not repeat anyone. A peer repeating another peer does count in the `Peers` row: two people saying the same thing is the repetition the column measures, and the row still names no one.

In the `--json`, the `reviewerScorecard` field has one entry per row, with counts instead of shares: `reviewer` (the bot's login, or `null` for the people groups), `kind` (`bot`, `peer` or `self`), `findings`, `prs`, `closure` (the count per state, without bot replies, `total` and `repliedWithoutVerdict`), `resolvedChangedLine`, `resolvedUnchanged`, `changedCode`, `classified`, `grave`, `graveIgnored`, `repeats` and `unique`. The last two count classified findings, so, like `grave`, they are 0 only when no finding is classified, not even in the cache: with `--no-classify`, the themes an earlier run left in the cache count.

### Themes

Each finding's theme comes from a taxonomy of 26 themes (`src/domain/taxonomy.ts`). Anything that does not fit becomes a suggested new label.

### Large PRs

From each PR, `scan` reads the first 100 threads, the first 20 comments of each thread and the last 100 commits. When a PR has more than that, the report says so right below the summary: "N PRs had more threads, comments or commits than the scan reads". In those PRs, a "Fixed in `<sha>`" or "Corrigido em `<sha>`" reply past the cut is not seen. `status`, `resolve` and `reply` read the whole PR.

### Predicted review by path

Lists the themes that appear at least 2× more in a directory than in the whole repository, for example "in `db/migrate`, 64% of threads are about migrations". The path needs at least 10 threads, and the theme at least 3. This is the basis of `apontiq preflight`.

## Team rules

This section shows the rules the team wrote for its agents and how often their theme came up in review afterward. It comes after the predicted review, and it is complete only when the scan runs inside a local clone of the analyzed repository (the `origin` remote must match `--repo`). Outside the clone, the section says it needs one, and the rest of the report comes out the same. In the `--json`, `teamRules` is then `{ "available": false, "reason": "no-local-clone", "repo": "owner/name" }`; when git cannot read the history, `reason` is `git-history-unreadable`, with `root` and `error`.

The same rule written in two files (AGENTS.md and CLAUDE.md) counts as two rules, each with its own added and removed dates: deleting it from one file does not remove it from the other. The history is read with fixed `a/` and `b/` prefixes, so a `diff.noprefix` in your git config does not get in the way.

```
## Team rules

Rules added to CLAUDE.md, AGENTS.md, the skills and `.claude/rules/`, read from the git history: 48 rules (6 removed later), 31 tied to a theme.

- AGENTS.md removed on Sep 30, 2026: 5 rules

- The rule "A comment does not state a fact about another file without a spec." came in on Aug 21, 2026 (CLAUDE.md, 3f2a9c1); the theme comentario-afirma-sem-trava went from 1% (3 of 290 threads) to 3.4% (10 of 294), over 60 days before and after.
```

- **Where the rules come from.** From the git history of `CLAUDE.md`, `AGENTS.md` (at the root or in subfolders), the skills in `.claude/skills/**/SKILL.md` and the rules by area in `.claude/rules/**/*.md`. The front matter of a file (the block that opens with `---` on the first line and closes at the next `---`, where `.claude/rules/` keeps its `paths`) is not read as a rule. Claude Code uses `paths` to decide when to load the file; Apontiq does not read it, so [`preflight`](/commands/preflight) still matches a rule to a diff by the paths its text cites. Each bullet, numbered item or paragraph that a commit adds or edits becomes a rule, with the commit's date and short SHA. Headings, code blocks, tables, bare links, front matter keys and short lines are left out, and so is anything that is not a rule: an intro that ends in a colon ("In the billing service folder:"), a path on its own (`src/billing/invoice.ts`) and a command on its own (`npm test`, or a line that starts with `npm`, `npx`, `pnpm`, `yarn`, `just`, `make`, `cargo`, `go`, `bundle`, `rails`, `python`, `pip`, `uv` or `git`). "Run `npm test` before opening a PR" is still a rule. An edited rule counts as a new rule on the date of the edit, and the previous version is marked as removed.
- **Rule theme.** A structured call to the same classifier as the scan (`claude -p` or `codex exec`, with the same model), separate from the thread classification and in batches of 40 rules (with one progress line per batch, as with threads), links each rule to a taxonomy theme, to a new label (`outro`, other) or to none (`nenhum`, none, for command descriptions and context). The result is cached by the hash of the rule text and the taxonomy version: the second run does not reclassify identical rules. Only the rules that were in force at some point in the scan window (added before its end and not removed before its start) go to the classifier: in a long history, rules removed months ago cost no call and stay out of the effect calculation. With `--no-classify`, only what was already in the cache shows up.
- **Effect.** For each rule with a theme, compares the theme's share of the classified threads in the 60 days before and the 60 days after the rule's date. The two windows shrink together to fit the scan period, so they always have the same length. Only rules with **at least 20 classified threads in each window** make it into the markdown; the others stay in the `--json`. The difference does not prove that the rule caused the change.

When no rule has enough threads, the section says so: "_No rule has enough data: each window needs at least 20 classified threads._". When a commit deletes an entire rules file (detected in the history, not by a heuristic), its removals are grouped into one line, "AGENTS.md removed on Sep 30, 2026: 5 rules", instead of just inflating the count of removed rules. In the `--json`, the `teamRules` field carries `deletedFiles` (`file`, `removedAt`, `rules`), `unclassifiedInWindow` and every rule, with `file`, `sha`, `addedAt`, `removedAt`, `fileDeleted`, `theme`, `newLabel` and `effect` (`windowDays`, and `before` and `after` with `threads`, `themeThreads` and `share`).

## Preflight measurement {#preflight-measurement}

The last section measures `apontiq preflight`: do the predicted themes still come up in review?

```
## Preflight

7 of 120 merged PRs went through preflight: [#812](https://github.com/owner/name/pull/812), [#809](https://github.com/owner/name/pull/809), …

**Predicted themes that came up:** 3 of 11 predicted themes (27%) showed up in review anyway.

| Theme | Paths | With preflight | Without preflight (baseline) | |
|---|---|---|---|---|
| migration-schema | `db/migrate` | 1 of 5 PRs (20%) | 14 of 22 PRs (64%) | |
| autorizacao-tenant | `app/graphql/mutations` | 2 of 4 PRs (50%) | 9 of 17 PRs (53%) | not enough data |
```

The scan reads the runs recorded in `preflight-runs.json` in the cache and links each merged PR in the window to the latest run before the merge, by the PR's source branch or by a head SHA that is one of the PR's commits (the branch name survives a rebase; the SHA survives a renamed branch). For those PRs, it compares the predicted themes with the themes of the classified threads the PR received.

- **Predicted themes that came up.** How many of the predicted themes appeared in review anyway, across the PRs with preflight.
- **Per predicted theme.** In how many PRs with preflight the theme still appeared in a thread on the predicted paths, against the baseline: the PRs without preflight that received classified threads on those same paths, and in how many of them the theme appeared. Every percentage comes with the count next to it. Because the scan does not read the PRs' files, the baseline only sees PRs that received some thread on the path.
- **Not enough data.** With fewer than 5 PRs on either side, the row is marked `not enough data`; with fewer than 5 PRs with preflight in total, the section warns that no conclusion is possible yet.

With no recorded run, the section is a single line telling you to run `apontiq preflight` before opening PRs. With runs but no matched merged PR, it says so instead of showing empty numbers. In the `--json`, the `preflight` field carries `runs`, `pullRequests`, `withPreflight` (per PR: `number`, `url`, `runAt`, `predicted`, `received`, `hits`), `predicted`, `hits`, `themes` (per theme: `theme`, `prefixes`, `withPreflight`, and `baseline` with `prs` and `appeared`, and `enoughData`) and `minSample`.

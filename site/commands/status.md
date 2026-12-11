# PR closure: `apontiq status`

Shows what is left to decide on a PR, usually an open one: each finding with its closure, theme, severe mark, thread link and grouped duplicates. Pending findings come first, with the severe ones at the top. The output follows the CLI's [language](#language).

```bash
apontiq status                        # open PR of the current branch
apontiq status 42 --repo owner/name --model haiku
apontiq status 42 --json              # for scripts and agents
```

```
# Findings on PR #1: Add invoice export

https://github.com/owner/name/pull/1 · open · by ana

7 findings in 9 threads: 4 pending (2 severe) · 3 decided (1 refused, 1 resolved without a record, 1 changed without a record) · 2 duplicate groups

Themes by claude-code:haiku.

## Pending (4)

- **SEVERE** · `autorizacao-tenant` · `app/graphql/mutations/export_invoices.rb:7` · bruno (peer) · [a-94181a2](https://github.com/owner/name/pull/1#discussion_r1)
  `Company.find(company_id)` does not check whether the current user belongs to that company: any user can export the invoi…
- **SEVERE** · `quebra-de-contrato` · severity high (Major) · `app/graphql/mutations/export_invoices.rb:12` · coderabbitai (bot) · [a-b252de6](https://github.com/owner/name/pull/1#discussion_r2)
  The export result cannot reach GraphQL clients.
- `sem-teto` · severity high (Major) · `app/graphql/mutations/export_invoices.rb:6` (outdated) · bruno (peer) · fixed · [a-1f2dc84](https://github.com/owner/name/pull/1#discussion_r3)
  `limit` is ignored: the export has no cap and may load every invoice of the company.
  - duplicate: `app/graphql/mutations/export_invoices.rb:8` · coderabbitai (bot) · pending · [a-c0af099](https://github.com/owner/name/pull/1#discussion_r4)
- `n-mais-1` · `app/graphql/mutations/export_invoices.rb:10` · bruno (peer) · [a-4bbae1d](https://github.com/owner/name/pull/1#discussion_r5)
  `invoice.total` and `invoice.items.count` fire one query per invoice (N+1). Use `includes(:items)` or aggregate with `gro…
  - duplicate: `app/graphql/mutations/export_invoices.rb:9` · bruno (peer) · pending · [a-9858060](https://github.com/owner/name/pull/1#discussion_r6)

## Decided (3)

- refused · `nomeacao-estilo` · `app/graphql/mutations/export_invoices.rb:12` · bruno (peer) · [a-23615b6](https://github.com/owner/name/pull/1#discussion_r7)
- resolved without a record · `migration-schema` · `db/migrate/20261207000000_add_status_to_invoices.rb:3` · bruno (peer) · [a-e395b30](https://github.com/owner/name/pull/1#discussion_r8)
- changed without a record · `query-incorreta` · `app/graphql/mutations/export_invoices.rb:8` (outdated) · bruno (peer) · [a-4cd4cb4](https://github.com/owner/name/pull/1#discussion_r9)
```

The comment under each pending finding is the reviewer's text, in whatever language the reviewer wrote it. The theme slugs (`autorizacao-tenant`) are identifiers and stay in Portuguese, as in `--json`.

## Options {#options}

| Option | Default | What it does |
|---|---|---|
| `[PR]` | Open PR of the current branch | PR number, in any state |
| `--repo <owner/name>` | `origin` remote | Repository |
| `--classifier <name>` | `claude` | `claude` or `codex` |
| `--model <model>` | same as `scan` | Classifier model |
| `--classifier-auth <mode>` | `subscription` | `subscription` or `api-key`, as in [`scan`](/commands/scan#options) |
| `--no-classify` | — | Only the mechanical closure and what is already in the cache |
| `--json` | — | JSON output, stable format |
| `--post` | — | Publishes the `apontiq/fechamento` (closure) commit status on the PR's head (see [Commit status](#post)) |
| `--dry-run` | — | With `--post`, shows what would be published, without publishing |

If `claude -p` or `codex exec` fails because of authentication (not logged in, login not read, session expired, API key requested), `status` stops at the first batch that fails that way, with the cause and the next step. It exits with code 1 and publishes no commit status, even with `--post`:

```
$ apontiq status 42 --post
apontiq: The classifier could not sign in: claude -p has no valid login (Not logged in · Please run /login). Run `claude` to sign in with your subscription, or use `--no-classify` to continue with the mechanical closure only.
```

With Codex the next step is `codex login`. With `--classifier-auth api-key`, the message points at the key instead of the login, and with no credential in the environment `status` stops before reading GitHub:

```
$ apontiq status 42 --classifier-auth api-key
apontiq: Classifying with an API key found no credential in the environment: set `ANTHROPIC_API_KEY` (or `CLAUDE_CODE_USE_BEDROCK`, `CLAUDE_CODE_USE_VERTEX` or `CLAUDE_CODE_USE_FOUNDRY` with the cloud credentials), or use `--classifier-auth subscription` to classify on the subscription.
```

Any other batch error keeps the behavior described in [Commit status](#post): the thread is left without a theme and the status fails closed.

## How status decides

Closure follows the same rules as the scan ([ADR-0005](https://github.com/douglaskurotaki/apontiq/blob/main/docs/adr/0005-fechamento-mecanico-primeiro.md)), with one difference: on a PR that is not merged yet, a finding without a decision is **pending** (`pendente` in `--json`), not ignored (`ignorado`). A finding is severe when its theme is a severe theme of the taxonomy or one of the `graveThemes` in `.apontiq.json`, or when a bot wrote the highest severity in its own comment (see [Severity written by the bot](#severity-written-by-the-bot)). Theme and verdict use the same cache as the scan, so only new threads, or threads with new replies, call the classifier: a refusal recorded with `apontiq reply --refuse` on an already classified thread shows up in the next `status`.

### Counts

The unit is the finding: a duplicate group is a single finding, in the group's state, and only the thread count counts each thread. A **decided** finding is any finding that no longer needs a decision: fixed, refused, resolved without a record or changed without a record (`corrigido`, `recusado`, `resolvido_sem_registro` and `alterado_sem_registro` in `--json`). Pending plus decided gives the total number of findings. The header, the sections (`Pending` and `Decided`), the `summary` of the `--json` and the `--post` description all come from the same count, so the numbers match each other.

### Severity written by the bot

Review bots state the severity in their own comment, and `status` and `resolve` show that value ("severity highest (P0)", "severity high (Major)"). Known formats: Codex's P0 to P3 badges and CodeRabbit's Critical, Major, Minor and Trivial lines (the new format and the old one, `_⚠️ Potential issue_ | _🟠 Major_`). Only the thread's opening comment counts, and only when its author is a bot: a person can paste a badge. Only the highest level (P0, Critical) makes the finding severe, even on a theme that is not severe; P1/Major and below are shown but do not change whether the finding is severe. In a duplicate group, the highest severity among the threads applies. This reading does not depend on the classifier, so it also works with `--no-classify`. The decision is in [ADR-0007](https://github.com/douglaskurotaki/apontiq/blob/main/docs/adr/0007-severidade-do-bot-como-sinal-de-grave.md).

### Duplicates

**Duplicates** are findings on the same PR with the same theme, in the same file, with lines at most 10 apart (chained: 1–10 and 10–19 form a single group). The oldest one leads the group. A finding without a theme is never a duplicate. An outdated thread (`(outdated)`) uses the line it was opened on (`originalLine`). The group's line shows the group's state: a single member without a decision is enough to keep the group under Pending. Each member's state is on its own line; the leader's state appears before the link when it differs from the group's state (in the example, `a-1f2dc84` is fixed, but the duplicate `a-c0af099` keeps the group pending).

### `--json` output {#json}

`--json` returns `schemaVersion: 2`, the `pullRequest` (number, title, url, state, author, `headSha` and `sameHeadPullRequests`, the numbers of the other open PRs with the same head commit), the `summary` and the `findings` list, one entry per thread, in the same order as the markdown. The `summary` carries `threads`, `findings` (findings, with a duplicate group counted once), `classified` (threads with a theme), `byState` (findings by group state, across the six states, adding up to `findings`), `pending`, `decided`, `gravePending` (pending findings with a severe thread) and `duplicateGroups`. Each entry carries `id` (`a-` plus 7 hex characters derived from the thread's node id, stable across runs), `threadId` (the thread's node id on GitHub), `url`, `path`, `line`, `originalLine`, `reviewer`, `reviewerKind`, `state`, `theme`, `newLabel`, `verdict`, `grave`, `severity` (the severity the bot wrote, `{ "level": "maxima" | "alta" | "media" | "baixa", "label": "máxima (P0)" }`, or `null`), `summary`, `replies`, `createdAt`, `duplicateOf` (the `id` of the group's leader, or `null`) and `groupState` (the state of the duplicate group the finding belongs to, the same for the leader and its duplicates, by the same rule as the markdown and `--post`: the first state in the order of the six, so a member without a decision keeps the group pending; a finding on its own has its own state). New fields may appear; existing ones are not renamed or removed within the same `schemaVersion`.

`schemaVersion` went from 1 to 2 in two ways: the `id` gained the `a-` prefix, so it is not mistaken for a commit SHA, and the `summary` started counting findings (in version 1, `findings` and `byState` counted threads; `threads`, `pending` and `decided` are new).

## Language {#language}

The markdown, the progress lines, the errors, the `--post` confirmation and the commit status description follow the CLI's [language](/commands/#language): English, or Brazilian Portuguese with a `pt*` locale or `APONTIQ_LANG=pt-BR`. What other tools read stays the same: `--json` is byte for byte the same in both languages (keys, states such as `pendente`, theme slugs, `schemaVersion: 2`), and so are the commit status context, `apontiq/fechamento`, and its state.

```
$ APONTIQ_LANG=pt-BR apontiq status 42 --post --dry-run
…
Status que seria publicado (--dry-run) em a1b2c3d: apontiq/fechamento · failure · 2 graves pendentes · 4 pendentes · 3 decididos
```

The description on GitHub is the one from the last run, so on a team where people use different locales it changes language with whoever posted last. The [GitHub Action](/github-action#language) has its own `language` input, English by default.

## Commit status: `--post` {#post}

Publishes the PR's closure as a commit status, so the team can see it (or require it) before the merge. `apontiq status --post` publishes, from your account (`gh` or `GH_TOKEN`), a commit status with the `apontiq/fechamento` context on the PR's most recent commit.

```
$ apontiq status 42 --post
…
Status published on a1b2c3d: apontiq/fechamento · failure · 2 severe pending · 4 pending · 3 decided

$ apontiq status 42 --post --dry-run
…
Status that would be published (--dry-run) on a1b2c3d: apontiq/fechamento · failure · 2 severe pending · 4 pending · 3 decided
```

The state is `failure` when there is at least one pending severe finding, and `success` otherwise. Duplicates count once. The description carries the counts, in the CLI's [language](#language), and the status link opens the PR. The context, `apontiq/fechamento`, is the same in every language.

When in doubt, the status fails closed. If the classifier ran and a thread was left without a theme (a batch that failed, an id the model skipped), there is no way to know whether it is severe: the state is `failure`, the description starts with how many threads were left without a theme, and the command exits with code 1, also with `--dry-run`. Run it again: only the missing threads go to the classifier.

```
Status published on a1b2c3d: apontiq/fechamento · failure · 1 thread without a theme · 4 pending · 3 decided
1 thread was left without a theme, so the status is failure: without a theme there is no knowing whether it is severe. Run it again to classify only what is missing.
```

The status belongs to the commit, not to the PR. When another open PR in the repository has the same head commit (two PRs from the same branch, for example), both publish on the same SHA and the last run wins: a PR without findings would turn green another one with a pending severe finding. So the state is `failure`, the description starts with the other PR, and the command exits with code 1, also with `--dry-run`. Close the other PR or make this one point to a different head commit, and run it again: another branch alone is not enough when it points to the same commit, and a push to a branch both PRs share moves both heads. Two legitimate PRs from the same branch (a backport to another base, for example) both stay `failure` until one of them closes. An open PR that only contains the commit, with more commits on top (a stacked branch), does not count. If the other PRs cannot be read right before publishing, the status is `failure` too, with that cause first ("could not check the other PRs with this commit"), and the command exits with code 1. Without `--post`, the report says the same under the PR's link. The decision and what it leaves out are in [ADR-0014](https://github.com/douglaskurotaki/apontiq/blob/main/docs/adr/0014-portao-falha-com-outro-pr-no-mesmo-commit.md).

```
$ apontiq status 42 --post
# Findings on PR #42: Add invoice export

https://github.com/acme/api/pull/42 · open · by ana

_Another open PR, #57, has this same head commit: `apontiq/fechamento` belongs to the commit, not to the PR, so `--post` publishes failure until the other PR closes or this one has a different head commit._
…
Status published on a1b2c3d: apontiq/fechamento · failure · another open PR has this same commit · PR #57 · 4 pending · 3 decided
Another open PR, #57, has this same head commit. The commit status belongs to the commit, not to the PR, so one PR's run would overwrite the other's: the status is failure. Close the other PR or make this one point to a different head commit, and run it again.
```

GitHub accepts at most 140 characters in the description. The causes of a failure come first, so a cut would never drop them, and the four counts fit with room to spare in both languages. The numbers of the other PRs on the same commit go between the causes and the counts, only as many whole numbers as fit, with `+N` for the rest (`PRs #100001, #100002, #100003, #100004 +16`).

- Open PRs only: a merged or closed PR has nothing left to protect, and the command refuses with a message.
- `--dry-run` shows the state and the description without calling the API.
- A new push changes the PR's head, and the previous status is left behind. Run the command again after each push or each decision.
- The whole PR is read (every thread, every comment in each thread and every commit), so a "Fixed in `<sha>`" or "Corrigido em `<sha>`" reply in a late comment or the SHA of an old commit counts.
- Without themes (`--no-classify` and an empty cache), severe findings by theme are not detected (severe findings by bot severity still are) and the status may come out `success`. The command warns you when this happens.

### Warning or blocking {#warning-or-blocking}

The command publishes the same states in both `check.mode` modes, `aviso` (warning) and `bloqueio` (blocking). What changes is whether the team marks the status as required. For **blocking**:

1. In the repository, open **Settings → Branches** (or **Rules → Rulesets**) and edit the rule for the base branch, for example `main`.
2. Check **Require status checks to pass before merging**.
3. Under **Status checks that are required**, search for `apontiq/fechamento` and add it. The name shows up in the search only after some PR in the repository has received the status.
4. Save. A PR with `failure` now has its merge blocked.

For **warning**, leave the status off the required list: it shows up as a failure in the PR's checks without preventing the merge.

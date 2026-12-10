# PR closure: `apontiq status`

Shows what is left to decide on a PR, usually an open one: each finding with its closure, theme, severe mark, thread link and grouped duplicates. Pending findings come first, with the severe ones at the top. The [output glossary](/commands/#output-glossary) translates the Portuguese states and labels.

```bash
apontiq status                        # open PR of the current branch
apontiq status 42 --repo dono/nome --model haiku
apontiq status 42 --json              # for scripts and agents
```

```
# Achados do PR #1: Add invoice export

https://github.com/dono/nome/pull/1 · aberto · de ana

7 achados em 9 threads: 4 pendentes (2 graves) · 3 decididos (1 recusado, 1 resolvido sem registro, 1 alterado sem registro) · 2 grupos de duplicatas

Temas por claude-code:haiku.

## Pendentes (4)

- **GRAVE** · `autorizacao-tenant` · `app/graphql/mutations/export_invoices.rb:7` · bruno (colega) · [a-94181a2](https://github.com/dono/nome/pull/1#discussion_r1)
  `Company.find(company_id)` não verifica se o usuário atual pertence a essa empresa: qualquer usuário exporta faturas de…
- **GRAVE** · `quebra-de-contrato` · severidade alta (Major) · `app/graphql/mutations/export_invoices.rb:12` · coderabbitai (bot) · [a-b252de6](https://github.com/dono/nome/pull/1#discussion_r2)
  The export result cannot reach GraphQL clients.
- `sem-teto` · severidade alta (Major) · `app/graphql/mutations/export_invoices.rb:6` (desatualizada) · bruno (colega) · corrigido · [a-1f2dc84](https://github.com/dono/nome/pull/1#discussion_r3)
  `limit` é ignorado: a exportação não tem teto e pode carregar todas as faturas da empresa.
  - duplicata: `app/graphql/mutations/export_invoices.rb:8` · coderabbitai (bot) · pendente · [a-c0af099](https://github.com/dono/nome/pull/1#discussion_r4)
- `n-mais-1` · `app/graphql/mutations/export_invoices.rb:10` · bruno (colega) · [a-4bbae1d](https://github.com/dono/nome/pull/1#discussion_r5)
  `invoice.total` e `invoice.items.count` disparam uma query por fatura (N+1). Use `includes(:items)` ou agregue com `gro…
  - duplicata: `app/graphql/mutations/export_invoices.rb:9` · bruno (colega) · pendente · [a-9858060](https://github.com/dono/nome/pull/1#discussion_r6)

## Decididos (3)

- recusado · `nomeacao-estilo` · `app/graphql/mutations/export_invoices.rb:12` · bruno (colega) · [a-23615b6](https://github.com/dono/nome/pull/1#discussion_r7)
- resolvido sem registro · `migration-schema` · `db/migrate/20261207000000_add_status_to_invoices.rb:3` · bruno (colega) · [a-e395b30](https://github.com/dono/nome/pull/1#discussion_r8)
- alterado sem registro · `query-incorreta` · `app/graphql/mutations/export_invoices.rb:8` (desatualizada) · bruno (colega) · [a-4cd4cb4](https://github.com/dono/nome/pull/1#discussion_r9)
```

## Options {#options}

| Option | Default | What it does |
|---|---|---|
| `[PR]` | Open PR of the current branch | PR number, in any state |
| `--repo <dono/nome>` | `origin` remote | Repository |
| `--classifier <nome>` | `claude` | `claude` or `codex` |
| `--model <modelo>` | same as `scan` | Classifier model |
| `--classifier-auth <modo>` | `subscription` | `subscription` or `api-key`, as in [`scan`](/commands/scan#options) |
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

Closure follows the same rules as the scan ([ADR-0005](https://github.com/douglaskurotaki/apontiq/blob/main/docs/adr/0005-fechamento-mecanico-primeiro.md)), with one difference: on a PR that is not merged yet, a finding without a decision is **pending** (`pendente`), not ignored (`ignorado`). A finding is severe when its theme is a severe theme of the taxonomy or one of the `graveThemes` in `.apontiq.json`, or when a bot wrote the highest severity in its own comment (see [Severity written by the bot](#severity-written-by-the-bot)). Theme and verdict use the same cache as the scan, so only new threads, or threads with new replies, call the classifier: a refusal recorded with `apontiq reply --refuse` on an already classified thread shows up in the next `status`.

### Counts

The unit is the finding: a duplicate group is a single finding, in the group's state, and only the thread count counts each thread. A **decided** finding (`decidido`) is any finding that no longer needs a decision: `corrigido` (fixed), `recusado` (refused), `resolvido sem registro` (resolved without a record) or `alterado sem registro` (changed without a record). Pending plus decided gives the total number of findings. The header, the sections (`Pendentes` and `Decididos`), the `summary` of the `--json` and the `--post` description all come from the same count, so the numbers match each other.

### Severity written by the bot

Review bots state the severity in their own comment, and `status` and `resolve` show that value ("severidade máxima (P0)", "severidade alta (Major)": highest and high severity). Known formats: Codex's P0 to P3 badges and CodeRabbit's Critical, Major, Minor and Trivial lines (the new format and the old one, `_⚠️ Potential issue_ | _🟠 Major_`). Only the thread's opening comment counts, and only when its author is a bot: a person can paste a badge. Only the highest level (P0, Critical) makes the finding severe, even on a theme that is not severe; P1/Major and below are shown but do not change whether the finding is severe. In a duplicate group, the highest severity among the threads applies. This reading does not depend on the classifier, so it also works with `--no-classify`. The decision is in [ADR-0007](https://github.com/douglaskurotaki/apontiq/blob/main/docs/adr/0007-severidade-do-bot-como-sinal-de-grave.md).

### Duplicates

**Duplicates** are findings on the same PR with the same theme, in the same file, with lines at most 10 apart (chained: 1–10 and 10–19 form a single group). The oldest one leads the group. A finding without a theme is never a duplicate. An outdated thread (`desatualizada`) uses the line it was opened on (`originalLine`). The group's line shows the group's state: a single member without a decision is enough to keep the group under Pending. Each member's state is on its own line; the leader's state appears before the link when it differs from the group's state (in the example, `a-1f2dc84` is fixed, but the duplicate `a-c0af099` keeps the group pending).

### `--json` output {#json}

`--json` returns `schemaVersion: 2`, the `pullRequest` (number, title, url, state, author, `headSha`), the `summary` and the `findings` list, one entry per thread, in the same order as the markdown. The `summary` carries `threads`, `findings` (findings, with a duplicate group counted once), `classified` (threads with a theme), `byState` (findings by group state, across the six states, adding up to `findings`), `pending`, `decided`, `gravePending` (pending findings with a severe thread) and `duplicateGroups`. Each entry carries `id` (`a-` plus 7 hex characters derived from the thread's node id, stable across runs), `threadId` (the thread's node id on GitHub), `url`, `path`, `line`, `originalLine`, `reviewer`, `reviewerKind`, `state`, `theme`, `newLabel`, `verdict`, `grave`, `severity` (the severity the bot wrote, `{ "level": "maxima" | "alta" | "media" | "baixa", "label": "máxima (P0)" }`, or `null`), `summary`, `replies`, `createdAt`, `duplicateOf` (the `id` of the group's leader, or `null`) and `groupState` (the state of the duplicate group the finding belongs to, the same for the leader and its duplicates, by the same rule as the markdown and `--post`: the first state in the order of the six, so a member without a decision keeps the group pending; a finding on its own has its own state). New fields may appear; existing ones are not renamed or removed within the same `schemaVersion`.

`schemaVersion` went from 1 to 2 in two ways: the `id` gained the `a-` prefix, so it is not mistaken for a commit SHA, and the `summary` started counting findings (in version 1, `findings` and `byState` counted threads; `threads`, `pending` and `decided` are new).

## Commit status: `--post` {#post}

Publishes the PR's closure as a commit status, so the team can see it (or require it) before the merge. `apontiq status --post` publishes, from your account (`gh` or `GH_TOKEN`), a commit status with the `apontiq/fechamento` context on the PR's most recent commit.

```
$ apontiq status 42 --post
…
Status publicado em a1b2c3d: apontiq/fechamento · failure · 2 graves pendentes · 4 pendentes · 3 decididos

$ apontiq status 42 --post --dry-run
…
Status que seria publicado (--dry-run) em a1b2c3d: apontiq/fechamento · failure · 2 graves pendentes · 4 pendentes · 3 decididos
```

The state is `failure` when there is at least one pending severe finding, and `success` otherwise. Duplicates count once. The description carries the counts, and the status link opens the PR.

When in doubt, the status fails closed. If the classifier ran and a thread was left without a theme (a batch that failed, an id the model skipped), there is no way to know whether it is severe: the state is `failure`, the description starts with how many threads were left without a theme (`sem tema`), and the command exits with code 1, also with `--dry-run`. Run it again: only the missing threads go to the classifier.

```
Status publicado em a1b2c3d: apontiq/fechamento · failure · 1 thread sem tema · 4 pendentes · 3 decididos
1 thread ficou sem tema, então o status é failure: sem tema não se sabe se há grave. Rode de novo para classificar só o que faltou.
```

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

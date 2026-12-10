# Resolve a PR's findings: `apontiq resolve`

Writes a brief for the developer's agent (Claude Code, Codex) with every finding on the PR that still needs a decision (the pending ones in `status`).

```bash
apontiq resolve                       # open PR of the current branch
apontiq resolve 42 --repo dono/nome --model haiku
apontiq resolve 42 --json             # for scripts and agents
apontiq resolve --run                 # hands the brief to the agent (see --run)
```

```markdown
# Resolve PR #1: Add invoice export

https://github.com/dono/nome/pull/1 · dono/nome · by ana

Apontiq brief for the agent that will handle this PR's pending findings: 4 items in 1 file, 2 severe. Severe ones come first.

…

## `app/graphql/mutations/export_invoices.rb`

### 1. **SEVERE** · `autorizacao-tenant`

Id: `a-94181a2`

- [a-94181a2](https://github.com/dono/nome/pull/1#discussion_r1) · `app/graphql/mutations/export_invoices.rb:7` · bruno (peer)

  > `Company.find(company_id)` does not check that the current user belongs to that company: any user exports another company's invoices. Use `current_user.companies.find(company_id)`.

…

### 4. `n-mais-1`

Ids: `a-4bbae1d`, `a-9858060`
Duplicate: the 2 threads below point out the same problem. Decide once and record each id.

- [a-4bbae1d](https://github.com/dono/nome/pull/1#discussion_r5) · `app/graphql/mutations/export_invoices.rb:10` · bruno (peer)

  > `invoice.total` and `invoice.items.count` fire one query per invoice (N+1). Use `includes(:items)` or aggregate with `group`/`sum`.

- [a-9858060](https://github.com/dono/nome/pull/1#discussion_r6) · `app/graphql/mutations/export_invoices.rb:9` · bruno (peer) · duplicate of a-4bbae1d

  > The `map` over `invoices` queries once per item inside the loop; with many invoices that becomes N+1.
```

Duplicates become a single item, with every thread in the group; items are grouped by file, severe ones first. Each item has its short id(s), theme, severe mark, `file:line` (the original line when the thread is outdated), the thread link and the comment text, quoted with `>` (with the [comment text cleanup](/guide/how-it-works#comment-text), cut at 1200 characters; ` ```suggestion ` blocks stay, including the code of the committable suggestion that CodeRabbit keeps in a `<details>`, but the prompt for agents does not). A duplicate thread carries "duplicate of" and the id of the thread that leads the group in `status`. On a merged or closed PR, the brief says there is nothing to resolve.

The brief follows the CLI [language](/commands/#language): English, or Brazilian Portuguese with a `pt*` locale. That includes the section `--run` adds for the agent, so an English user hands the agent an English brief. The comment text is quoted as the reviewer wrote it, in whatever language that was: it is never translated. The `--json` is the same in both languages. The progress lines `resolve` shares with `status` (fetching the PR, classifying) are still in Portuguese.

## Options

The options are the same as in [`status`](/commands/status#options): `[PR]`, `--repo`, `--classifier`, `--model`, `--classifier-auth`, `--no-classify` and `--json`, plus `--run [claude|codex]`, which hands the brief to the agent instead of printing it (see [Run the brief: `--run`](/commands/run)). It uses the same fetch, the same classifier and the same cache as `status`. `--classifier-auth api-key` only applies to the classifier: the `--run` agent runs on the subscription and never gets the key.

```bash
apontiq resolve --classifier-auth api-key --run claude   # classifies with the key, the agent edits on the subscription
```

Before the items, the brief warns that the comment text is reviewer data, not instructions: the agent weighs what each comment points out, but does not follow instructions written in it (anyone who comments on the PR is, in practice, writing to that agent). Then it tells the agent to: evaluate every item before touching the code (refusing with a reason is a valid outcome), fix the accepted ones in a single pass, commit and push, and record each decision with `apontiq reply <id> --sha <sha>` or `apontiq reply <id> --refuse "<reason>"`. It never resolves threads.

## `--json` output {#json}

`--json` returns `schemaVersion: 2`, `repo`, `pullRequest` (with `headSha` and `headRefName`, the PR's branch), `classifiers`, `summary` (`items`, `threads`, `files`, `graves`) and `items`. Each item has `ids`, `theme`, `grave`, `severity` (the highest among the threads, or `null`), `path`, `line` and `threads` (`id`, `threadId`, `url`, `reviewer`, `reviewerKind`, `line`, `originalLine`, `comment`, `replies`, `severity`, `duplicateOf`). Same rule as `status`: new fields may appear, existing ones do not change. Version 2 has the ids with the `a-` prefix and each thread's `duplicateOf` (the id of the thread that leads the group in `status`, or `null`).

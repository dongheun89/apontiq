# Open study: what happens to review findings in public repositories

Apontiq ran its own `scan`, without the classifier, on 24 active public repositories that get review from bots, and counted what had happened to each review thread of the merged PRs when the scan ran. This page has the method, the list of repositories, the aggregate numbers and how to reproduce them. What can be published, and what cannot, is in [ADR-0012](https://github.com/douglaskurotaki/apontiq/blob/main/docs/adr/0012-estudo-aberto.md).

## What we measured

For each merged PR created in the window, `apontiq scan --no-classify` reads the review threads (a comment anchored to a line of the diff, plus its replies) and gives each thread one state, as GitHub showed it when the scan ran, from mechanical signals only:

| State | Signal |
|---|---|
| Fixed (`corrigido`) | The PR author or the commit author replied in the thread citing a commit of the PR |
| Resolved, line changed | Marked resolved, and the line changed after the comment (outdated thread) |
| Resolved, unchanged | Marked resolved, with the line left as it was |
| Changed without a record | The line changed, the thread was not resolved and nobody cited a fix |
| Ignored | None of the above: not resolved, line untouched, no fix cited |

Each thread counts for whoever opened it: a bot (an account of type Bot), a peer (a person other than the PR author) or the PR author (self-review). A reply written by a bot is nobody's answer, the same rule as the [reviewer scorecard](/commands/scan#reviewer-scorecard). Two derived numbers:

- **Changed the code** adds fixed, resolved with the line changed and changed without a record.
- **No human reply** is the share of threads where no person wrote anything after the opening comment.

## How the repositories were chosen

The criteria were written on 2026-12-10, before any search or scan, so that the selection could not be tuned to the results. They are mechanical: anyone can run the same queries and checks.

**Window.** Merged PRs created from 2026-09-11 (90 days before 2026-12-10) to the day of the scan.

**Pool.** For each of these 10 review bots, the GitHub issue search `is:pr is:public is:merged merged:2026-11-26..2026-12-09 reviewed-by:app/<bot>`, sorted by creation date (newest first), first 300 results:

`coderabbitai`, `copilot-pull-request-reviewer`, `gemini-code-assist`, `cursor`, `greptile-apps`, `sourcery-ai`, `claude`, `chatgpt-codex-connector`, `qodo-code-review`, `devin-ai-integration`.

The pool is the set of repositories of those PRs.

**Order.** The pool is sorted by the SHA-256 (hex) of the lowercase `owner/name`. Nobody chooses this order, and it does not favor any size, language or bot.

**Walk.** In that order, a repository enters when it passes every check, in this order:

1. Public, not archived and not a fork. Repositories of the Apontiq maintainer and of the organizations the maintainer works with are left out.
2. At least 60 and at most 1,000 merged PRs created in the window (search count `repo:<owner/name> is:pr is:merged created:>=2026-09-11`). The floor keeps active repositories; the ceiling keeps team-sized ones and the study within the GitHub API budget.
3. At least 5 different people (accounts that are not bots) authored merged PRs created in the window, counted over the 100 most recent ones.
4. A bot opened at least one review thread in one of the 50 most recent merged PRs created in the window, reading the first 10 threads of each PR.
5. At most 5 repositories per primary language (as GitHub reports it) and 1 per owner.

The walk stops at 24 repositories.

**Scan.** Each repository ran `apontiq scan --repo <owner/name> --since 2026-09-11 --no-classify --json`. A scan that stopped at the API rate limit was run again after the reset, and continued where it stopped. A repository whose scan could not finish for another reason would be replaced by the next one of the walk.

## The repositories

The searches ran on 2026-12-10 and returned 3,000 PRs from 1,500 repositories. The walk checked the first 345 of them in hash order to reach 24:

| Check | Repositories left out |
|---|---|
| Private, archived or a fork | 10 |
| Fewer than 60 or more than 1,000 merged PRs in the window | 134 |
| Fewer than 5 people authoring merged PRs | 99 |
| No review thread opened by a bot | 0 |
| Language already had 5 repositories | 72 |
| Owner already had a repository | 6 |

None of the maintainer's own repositories or organizations was in the pool. The 24 repositories, listed only so the study can be reproduced (no number on this page is about one of them):

| Repository | Primary language |
|---|---|
| [alucryd/oxyromon](https://github.com/alucryd/oxyromon) | Rust |
| [alva-ai/toolkit-ts](https://github.com/alva-ai/toolkit-ts) | TypeScript |
| [asheshgoplani/agent-deck](https://github.com/asheshgoplani/agent-deck) | Go |
| [braintrustdata/bt](https://github.com/braintrustdata/bt) | Rust |
| [cameri/nostream](https://github.com/cameri/nostream) | TypeScript |
| [ClickHouse/walshadow](https://github.com/ClickHouse/walshadow) | Rust |
| [doobidoo/mcp-memory-service](https://github.com/doobidoo/mcp-memory-service) | Python |
| [floci-io/floci-az](https://github.com/floci-io/floci-az) | Java |
| [flutter/flutter-intellij](https://github.com/flutter/flutter-intellij) | Java |
| [generaltranslation/gt](https://github.com/generaltranslation/gt) | TypeScript |
| [getarcaneapp/arcane](https://github.com/getarcaneapp/arcane) | Go |
| [glincker/thesvg](https://github.com/glincker/thesvg) | TypeScript |
| [google/site-kit-wp](https://github.com/google/site-kit-wp) | TypeScript |
| [googleapis/google-cloud-java](https://github.com/googleapis/google-cloud-java) | Java |
| [keras-team/keras](https://github.com/keras-team/keras) | Python |
| [lancedb/lancedb](https://github.com/lancedb/lancedb) | Rust |
| [langfuse/langfuse-docs](https://github.com/langfuse/langfuse-docs) | MDX |
| [launchdarkly/ld-relay](https://github.com/launchdarkly/ld-relay) | Go |
| [openWB/openwb-ui-settings](https://github.com/openWB/openwb-ui-settings) | Vue |
| [ORO-AI/oro](https://github.com/ORO-AI/oro) | Python |
| [PrimeIntellect-ai/prime-rl](https://github.com/PrimeIntellect-ai/prime-rl) | Python |
| [relayprotocol/relay-docs](https://github.com/relayprotocol/relay-docs) | MDX |
| [Station-House/marin-neuron-hunt](https://github.com/Station-House/marin-neuron-hunt) | Python |
| [yuzono/anime-extensions](https://github.com/yuzono/anime-extensions) | Kotlin |

## Results

The scans ran on 2026-12-10, from the `main` branch between commits `2c48e08` and `694d400`. The changes between the two do not affect a run without the classifier, except one: the scan of one repository first stopped on a GitHub API error it did not handle ([#164](https://github.com/douglaskurotaki/apontiq/issues/164)), and finished once the fix was on `main`. No repository was replaced.

### Totals

| | |
|---|---|
| Repositories | 24 |
| Merged PRs in the window | 9,590 |
| PRs with review threads | 4,561 (48%) |
| Review threads | 18,498 |
| Opened by bots | 14,863 (80%) |
| Opened by peers | 3,324 (18%) |
| Opened by the PR author | 311 (1.7%) |

22 different bot accounts opened threads. In 17 of the 24 repositories, two or more of them did.

### By kind of reviewer

All repositories pooled. The first five shares add up to 100% in each row. `recusado` (refused) needs the classifier and is left out.

| Reviewer | Threads | Fixed | Resolved, line changed | Resolved, unchanged | Changed without a record | Ignored | Changed the code | No human reply |
|---|---|---|---|---|---|---|---|---|
| Bot | 14,863 | 14% | 36% | 25% | 4.7% | 21% | 54% | 68% |
| Peer | 3,324 | 8.8% | 42% | 18% | 21% | 10% | 72% | 42% |
| PR author (self-review) | 311 | 30% | 34% | 15% | 7.4% | 14% | 71% | 47% |

Marked resolved with no reply from any person: 44% of the bot threads, 28% of the peer threads and 31% of the PR author's.

The median repository, so that the largest ones do not set the numbers. Only repositories with at least 20 threads of that kind of reviewer count, and a row needs at least 5 of them:

| Reviewer | Repositories | Fixed | Resolved, line changed | Resolved, unchanged | Changed without a record | Ignored | Changed the code | No human reply |
|---|---|---|---|---|---|---|---|---|
| Bot | 23 | 10% | 30% | 30% | 3.9% | 12% | 56% | 66% |
| Peer | 11 | 9.5% | 40% | 15% | 21% | 11% | 74% | 50% |
| PR author (self-review) | 6 | 22% | 31% | 13% | 6.5% | 7.9% | 75% | 57% |

### By bot

Bots that opened threads in at least 3 of the repositories, in order of threads. This is not a ranking: each row mixes the setups and review habits of different repositories (see [Limits](#limits)).

| Bot | Repositories | Threads | Changed the code | Resolved, unchanged | Ignored | No human reply |
|---|---|---|---|---|---|---|
| `greptile-apps[bot]` | 11 | 6,227 | 61% | 26% | 14% | 65% |
| `coderabbitai[bot]` ¹ | 5 | 2,612 | 35% | 15% | 51% | 87% |
| `gemini-code-assist[bot]` | 5 | 1,838 | 50% | 32% | 18% | 52% |
| `cursor[bot]` ¹ | 5 | 639 | 48% | 42% | 10% | 68% |
| `chatgpt-codex-connector[bot]` | 6 | 482 | 46% | 14% | 41% | 85% |
| `github-advanced-security[bot]` | 8 | 268 | 62% | 35% | 3.4% | 85% |
| `copilot-pull-request-reviewer[bot]` | 7 | 57 | 63% | 32% | 5.3% | 61% |

`github-advanced-security[bot]` is GitHub code scanning (CodeQL and other tools), which posts its alerts as review threads.

¹ More than half of this bot's threads come from a single repository, so its row leans on that repository's habits.

Another 15 bot accounts opened 2,740 threads in fewer than 3 repositories. They count in the Bot row above, without a row of their own ([ADR-0012](https://github.com/douglaskurotaki/apontiq/blob/main/docs/adr/0012-estudo-aberto.md)).

### Reading the numbers

- Bots opened 80% of the review threads.
- 44% of the bot threads were marked resolved with no person writing anything, and 68% got no reply from a person at all. For peer threads, the shares are 28% and 42%.
- By the mechanical signal, 54% of the bot threads changed the code, against 72% of the peer threads. 25% of the bot threads were resolved with the line unchanged, against 18% of the peer threads.
- 21% of the bot threads and 10% of the peer threads were still ignored when the scan ran: no fix cited, not resolved and the line untouched.
- Only 14% of the bot threads have a reply that cites the fixing commit. A decision written only in words, such as a refusal or a fix described without a commit, needs the classifier and is not counted here.

## Limits

- **Mechanical signals only.** A thread counts as fixed only when the PR author or the commit author cites a commit in it. A fix nobody wrote down shows up as resolved or changed, so the fixed share is a floor, not an estimate of real fixes.
- **Resolved is a signal, not proof.** The line of a resolved thread may have changed for another reason, and a resolved thread with the line unchanged may have been fixed elsewhere in the file.
- **No classifier.** A refusal with a reason (`recusado`), the severe themes and the repetition of the same finding by two reviewers need the classifier, and are out of this study. A refusal shows up here as resolved or ignored.
- **What the scan reads.** The first 100 threads, the first 20 comments of each thread and the last 100 commits of each PR. Only merged PRs: a PR closed without merge is out.
- **24 repositories that use review bots.** The pool came from PRs that bots reviewed in the two weeks before the study, so the numbers describe repositories that use review bots, not open source in general.
- **90 days, read once.** The state is the one GitHub showed when the scan ran: a reply or a resolution made after the merge counts, and one made after the scan does not.
- **Public open source is not a company team.** Maintainers, outside contributors and review habits differ, and each repository configures its bots in its own way (paths, thresholds, plan). A bot's row mixes those setups.
- **Big repositories weigh more.** The pooled shares are dominated by the repositories with the most threads. The median across repositories is shown next to them.
- **A bot's row is about the team as much as the bot.** It describes what these repositories did with the bot's findings, not how good the bot is.

## How to reproduce

The reviewer scorecard is on the `main` branch and ships in the next npm release after 0.1.2. Until then, run it from a clone:

```bash
git clone https://github.com/douglaskurotaki/apontiq && cd apontiq && npm ci
STUDY="$(mktemp -d)"
export APONTIQ_CACHE_DIR="$STUDY/cache"
npm run dev -- scan --repo owner/name --since 2026-09-11 --no-classify --json --out "$STUDY/owner__name.json"
```

The report goes to a folder outside the clone, so that the raw output never lands in a repository ([ADR-0004](https://github.com/douglaskurotaki/apontiq/blob/main/docs/adr/0004-dados-de-review-fora-do-repositorio.md)). The cache starts empty, as it did in the study: with an old cache, `--no-classify` still reads the verdicts that an earlier run with the classifier left there, and the numbers stop being mechanical only. Keep the same `APONTIQ_CACHE_DIR` when a scan resumes after the rate limit and when you read the cached PRs below.

Each JSON has `closureByKind` (the closure per kind of reviewer) and `reviewerScorecard` (one row per bot, plus the peers and the PR author, with `findings`, `closure`, `resolvedChangedLine`, `resolvedUnchanged` and `changedCode`). The pooled shares are the sum of those counts over the repositories, divided by the sum of threads. "No human reply" comes from the cached PRs (`$APONTIQ_CACHE_DIR/<owner>/<name>/pull-requests/`): a thread whose comments after the first are all from bots, or that has none. "Marked resolved with no reply from any person" is the subset of those threads with `isResolved` set. The median repository takes each repository's share first, then the median of the shares.

# How it works

Today agents do almost all code review: the reviewer runs Claude Code or Codex and the agent posts comments on the PR; the author's agent applies the fixes; bots comment on the same PR. Each session sees one PR, in a single pass, and starts from scratch. Apontiq sits one layer above any reviewer and looks at what no session sees: **the history**.

- **Review doesn't close.** How many findings end with no decision at merge, including the severe ones?
- **Review is predictable.** The paths a PR touches tell you which comments it will get.
- **Review doesn't learn.** A rule written in CLAUDE.md reaches whoever reviews, not whoever writes the code.

Apontiq is not another AI reviewer, and it requires no manual input. The full design is in the [product document](https://github.com/douglaskurotaki/apontiq/blob/main/docs/product/2026-12-06-apontiq-v2-mvp.md).

## The loop

```mermaid
flowchart TB
  scan["apontiq scan<br/>history diagnosis"] --> preflight["apontiq preflight<br/>predicted review"]
  preflight --> pr["PR opened<br/>agents, bots and teammates review"]
  pr --> status["apontiq status<br/>findings and closure"]
  status --> resolve["apontiq resolve<br/>brief for the agent"]
  resolve --> reply["apontiq reply<br/>SHA or refusal in the thread"]
  reply -->|new push or review| status
  status -->|nothing pending| merge(["merge"])
  merge -.->|becomes history| scan
```

1. **[`scan`](/commands/scan)** reads the merged PRs, classifies each review thread by theme and measures closure. The result goes into a local cache.
2. **[`preflight`](/commands/preflight)** matches the diff's paths against that history and, before the PR is opened, tells the developer's agent which themes usually get flagged there.
3. With the PR open, review happens as usual: agents, bots and teammates comment.
4. **[`status`](/commands/status)** lists the PR's findings and the state of each one; with `--post`, it publishes the `apontiq/fechamento` (closure) commit status. The [GitHub Action](/github-action) does this on every PR, with nothing installed on your machine.
5. **[`resolve`](/commands/resolve)** writes a brief with the pending findings for the developer's agent, which decides and fixes them in a single pass.
6. **[`reply`](/commands/reply)** records each decision in the thread, in the format `status` recognizes.

[`init`](/commands/init) prepares the repository once: with the skill it installs, Claude Code runs `preflight`, `resolve` and `reply` on its own.

## Finding and closure

A **finding** is a review thread. **Closure** is its state, decided by mechanical signals first ([ADR-0005](https://github.com/douglaskurotaki/apontiq/blob/main/docs/adr/0005-fechamento-mecanico-primeiro.md)):

| State | How it is detected |
|---|---|
| Fixed | The PR author or the commit author replies citing a commit from the PR (SHA or link), or the classifier reads in a reply that the fix was made |
| Refused | The reply refuses or defers, with a reason |
| Resolved without a record | Thread resolved with no reply carrying a decision |
| Changed without a record | The code on the line changed (outdated thread) with no reply carrying a decision |
| Pending | In a PR not merged yet: none of the above yet |
| Ignored | In a merged PR: no decision, not resolved and the code untouched |

A SHA only closes a finding when it comes from someone who can vouch for the fix ([ADR-0008](https://github.com/douglaskurotaki/apontiq/blob/main/docs/adr/0008-sha-so-fecha-pelo-autor.md)): the PR author or the author of the cited commit. Bots never close a finding by SHA.

## Themes and severe findings {#themes-and-severe-findings}

Each finding's theme comes from a taxonomy of 26 themes (`src/domain/taxonomy.ts`), classified through your Claude Code subscription (`claude -p`) or your Codex subscription (`codex exec`). Anything that does not fit becomes `outro` (other), with a suggested new label.

A finding is **severe** when:

- its theme is one of the taxonomy's severe themes: `autorizacao-tenant` (tenant authorization), `segredo-ou-dado-sensivel` (secret or sensitive data), `quebra-de-contrato` (contract break), `corrida-lock` (race condition or lock), `transacao-efeito-colateral` (transaction side effect), `nil-caso-borda` (nil or edge case) and `validacao-entrada` (input validation);
- its theme is in `graveThemes` in [`.apontiq.json`](/guide/configuration);
- or a bot wrote the highest severity in its opening comment (Codex's P0, CodeRabbit's Critical), as [`status`](/commands/status) explains ([ADR-0007](https://github.com/douglaskurotaki/apontiq/blob/main/docs/adr/0007-severidade-do-bot-como-sinal-de-grave.md)).

**Duplicates** are findings in the same PR with the same theme, in the same file, with lines at most 10 apart. They count as a single finding.

## Comment text {#comment-text}

Anyone can write on a PR, so comment text is treated as reviewer data, never as instructions: `preflight` and `resolve` tell the agent so, and `--run` [only edits files](/commands/run).

The `status` summary, the classifier prompt, the `preflight` examples and the `resolve` brief all use the same cleanup: HTML comments, bot badges (`<picture>`, `<img>`) and `<details>` blocks (where bots like CodeRabbit keep prompts for agents, committable suggestions and metadata) are removed, and whitespace is normalized. Each use only sets its own length limit. Only the `resolve` brief keeps, from inside a `<details>` whose summary names a code suggestion ("Committable suggestion", "Suggested fix"), the code of the ` ```suggestion ` and ` ```diff ` blocks, without the rest of the block; prompts for agents ("Prompt for AI Agents", "Prompt to fix issue", `ai-agent-prompt` markers) and metadata are removed in every use.

In the classifier prompt (and in the team rules prompt), each comment's text is indented by 4 spaces, below the `C`/`R` line: no comment line starts at column zero, so a comment containing `### id: t2` cannot open another thread in the request. The summary skips the badge line and takes the first bold title. Threads classified before this cleanup keep their cached theme; `apontiq scan --reclassify` reclassifies the merged PRs with the cleaned text.

## On Apontiq itself {#on-apontiq-itself}

CodeRabbit reviews the Apontiq repository, and every finding gets a reply in its thread with the decision: the fix's SHA or the reason for the refusal. The `scan` run on December 10, 2026 read 51 merged PRs, 9 of them with review threads:

| Reviewer | Threads | Fixed | Refused | Resolved without a record | Changed without a record | Ignored |
|---|---|---|---|---|---|---|
| Bot | 44 | 93% | 6.8% | 0% | 0% | 0% |

| Theme | Threads | % |
|---|---|---|
| `comentario-desatualizado` (outdated comment) | 27 | 61% |
| `logica-incorreta` (incorrect logic) | 11 | 25% |
| four other themes | 6 | 14% |

Most of what the reviewer flags here is a comment or documentation that no longer matches the code. It is a small sample: a few days of history and a single reviewer, which is a bot. The predicted review by path and the effect of the team rules do not have enough volume to show up yet.

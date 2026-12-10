# Data and privacy

What a team needs to know before running Apontiq on a company repository. There is no Apontiq server: everything runs on the user's machine (or on the [GitHub Action](/github-action) runner), with that person's accounts and subscriptions ([ADR-0009](https://github.com/douglaskurotaki/apontiq/blob/main/docs/adr/0009-sem-servidor-por-enquanto.md)).

## What goes to the model

Classification runs in the dev's Claude Code (`claude -p`), or in Codex (`codex exec`) with `--classifier codex`. The text goes to Anthropic or to OpenAI, as with any use of these tools. **For company repositories, check first whether this is allowed.**

| Command | What the model receives |
|---|---|
| `scan`, `status`, `resolve` | Per thread: the file path, the commenter's role (PR author, peer or bot, without the login), the opening comment (up to 1,500 characters) and the 3 most recent replies (up to 500 each), already through the [text cleanup](/guide/how-it-works#comment-text) |
| `scan` inside a clone | Also the team rules: the text of each rule (up to 600 characters) and its source file |
| `--no-classify` | Nothing to classify. With `--run`, the brief still goes to the agent ([`--run`](/commands/run)) |
| `preflight`, `reply`, `init` | Nothing: they do not call a model |
| `preflight --run`, `resolve --run` | The brief goes to the developer's agent, which runs in the repository and reads the files in order to edit them ([`--run`](/commands/run)) |

The classifier does not receive the repository's files or the diff. A code snippet written in the comment itself, such as a `suggestion` block outside `<details>`, goes along with the text. Running again only sends the classifier what is not in the cache yet: new threads, threads that gained or lost replies, and new team rules. A thread that both bots and people replied to, classified before the verdict over people's replies alone existed, goes once more in the next `scan`. The `scan` command's `--reclassify` and a taxonomy version change send again what had already been classified.

**The account used is always the subscription.** Apontiq removes the provider's API key from the environment of each call (`ANTHROPIC_API_KEY` for Claude; `OPENAI_API_KEY` and `CODEX_API_KEY` for Codex), so nothing is billed as API usage. The subscription login (including `CLAUDE_CODE_OAUTH_TOKEN`) stays.

**No model or agent receives the GitHub token.** `GH_TOKEN`, `GITHUB_TOKEN`, `GH_ENTERPRISE_TOKEN` and `GITHUB_ENTERPRISE_TOKEN` are removed from the environment of the classifiers and of the `--run` agent: comment text reaches the model, and it cannot use the token to reach GitHub.

**Each call runs in isolation.**

- `claude -p` uses `--safe-mode` (no CLAUDE.md, skills, hooks or MCP) and `--tools ""`, from a temporary directory.
- `codex exec` uses `--sandbox read-only`, `--ephemeral`, `--ignore-user-config` and `--ignore-rules`, from a temporary directory.
- `--run` is the only call that runs in the repository, and that is why it only edits files: no commit, push or GitHub access ([ADR-0006](https://github.com/douglaskurotaki/apontiq/blob/main/docs/adr/0006-run-so-edita.md)).

## What stays in the local cache {#what-stays-in-the-local-cache}

The cache lives outside the analyzed repository, one per repository:

| Variable | Path |
|---|---|
| default | `~/.cache/apontiq/<owner>/<name>` |
| `XDG_CACHE_HOME` set | `$XDG_CACHE_HOME/apontiq/<owner>/<name>` |
| `APONTIQ_CACHE_DIR` set | `$APONTIQ_CACHE_DIR/<owner>/<name>` |

| File | Contents |
|---|---|
| `pull-requests/` | Merged PRs read by `scan`, one file per PR (`<number>.json`) with the threads and the comment text, and `progress.json`, where the next `scan` resumes from. It replaces the single `pull-requests.json` of earlier versions |
| `classifications.json` | Theme and verdicts of each thread (over every reply, and over people's replies alone), with the classifier, the taxonomy version and the fingerprint of the replies |
| `rule-classifications.json` | Theme of each team rule, by the hash of its text |
| `preflight-runs.json` | Each `preflight` run: branch, head SHA, base, predicted themes and time |

Deleting the repository's folder in the cache deletes everything Apontiq stored about it; the next run fetches and classifies again. In the [GitHub Action](/github-action), the cache lives in the repository's own `actions/cache`.

Nothing is written to the analyzed repository, except by [`init`](/commands/init), which writes `.apontiq.json`, `.claude/skills/apontiq/SKILL.md` and the `AGENTS.md` block, and by the agent of a `--run`, which edits the working tree without committing. The `--out` option of [`scan`](/commands/scan) writes the report to the path you pass, and the report contains paths, PR links and team rules: if the path is inside the clone, keep the file out of the commit.

## On whose behalf the CLI publishes to GitHub

Only two commands write to GitHub, and both use the account of the token in use: `GH_TOKEN`, `GITHUB_TOKEN` or, without them, the `gh` login.

| Command | What it publishes | Account |
|---|---|---|
| [`status --post`](/commands/status#post) | The `apontiq/fechamento` (closure) commit status on the PR head | Yours, through the token |
| [`reply`](/commands/reply) | A reply in the finding's thread (it never resolves the thread) | Yours, through the token |
| [GitHub Action](/github-action) | The same commit status, on every PR event | `github-actions[bot]`, through the workflow's `github-token` |

`scan`, `status` without `--post` and `resolve` only read from GitHub; `preflight` and `init` do not talk to GitHub. The `--dry-run` option of `status --post` and `reply` shows what would be published, without publishing it.

A `reply` from your account only closes the finding by SHA when you are the author of the PR or of the cited commit ([ADR-0008](https://github.com/douglaskurotaki/apontiq/blob/main/docs/adr/0008-sha-so-fecha-pelo-autor.md)); the command warns you beforehand when that is not the case.

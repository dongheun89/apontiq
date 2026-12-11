# Configuration

An optional `.apontiq.json` at the repository root changes the defaults. Flags take precedence over it.

```json
{
  "classifier": { "provider": "claude", "model": "sonnet" },
  "graveThemes": ["n-mais-1"],
  "check": { "mode": "aviso" },
  "preflight": { "window": "90d", "minLift": 2, "minSupport": 3 },
  "run": { "agent": "claude" }
}
```

| Key | Default | What it does |
|---|---|---|
| `classifier.provider` | `claude` | `claude` or `codex` |
| `classifier.model` | `sonnet` with claude; codex's own default with codex | Classifier model |
| `classifier.auth` | `subscription` | `subscription` (the Claude Code or Codex login) or `api-key`: the classifier uses the API key or cloud account in the environment, billed to it (see [Data and privacy](/guide/privacy#api-key-mode)) |
| `graveThemes` | `[]` | Themes this team also treats as severe, on top of the taxonomy's |
| `check.mode` | `aviso` | `aviso` (warning) or `bloqueio` (blocking), for the closure check |
| `preflight.window` | `90d` | History window for `preflight` (the `--window` flag takes precedence) |
| `preflight.minLift` | `2` | Minimum lift for a theme to enter the predicted review |
| `preflight.minSupport` | `3` | Minimum number of threads of the theme in the path |
| `run.agent` | `claude` | `claude` or `codex`: the agent for a `--run` with no value in `preflight` and `resolve` |

[`apontiq init`](/commands/init) creates the file with the defaults. An unknown key, a theme that does not exist in the [taxonomy](/guide/how-it-works#themes-and-severe-findings) or a value of the wrong type stops the command with the list of errors. `check.mode` does not change what `status --post` publishes: blocking comes from marking the status as required in branch protection (see [Warning or blocking](/commands/status#warning-or-blocking)). The [GitHub Action](/github-action) reads `.apontiq.json` from the PR's base branch, never from the PR's code.

## Environment variables

| Variable | What it does |
|---|---|
| `GH_TOKEN`, `GITHUB_TOKEN` | GitHub token. Without them, the CLI uses the `gh` login (`gh auth token`) |
| `APONTIQ_LANG` | Language of the CLI: a `pt*` value gives Brazilian Portuguese, anything else English. Without it, `LC_ALL`, `LC_MESSAGES` and `LANG` decide (see [Language](/commands/#language)) |
| `APONTIQ_CACHE_DIR` | Cache folder, instead of `~/.cache/apontiq` |
| `XDG_CACHE_HOME` | Cache base when `APONTIQ_CACHE_DIR` is not set |
| `ANTHROPIC_API_KEY`, `CODEX_API_KEY`, `OPENAI_API_KEY`, Bedrock, Vertex, Foundry, Claude Platform on AWS and Claude Models on Google Cloud variables, Anthropic profile and federation variables (`ANTHROPIC_PROFILE`, `ANTHROPIC_FEDERATION_RULE_ID`…) and Codex workload identity variables (`OPENAI_FEDERATION_RULE_ID`, `OPENAI_IDENTITY_TOKEN_FILE`) | Only with `classifier.auth: "api-key"` (or `--classifier-auth api-key`): the classifier's credential. Otherwise Apontiq removes them from every model and agent call ([Data and privacy](/guide/privacy#api-key-mode)) |

## Cache

The cache lives outside the repository, in `~/.cache/apontiq/<owner>/<name>`, and stores the PRs read, the thread classifications, the theme of each team rule and the log of `preflight` runs. Running again only fetches the PRs merged or updated since the previous `scan` (see [Cache and resuming](/commands/scan#cache-and-resuming)) and only classifies new threads and rules, plus the threads that got replies after being classified. Changing the taxonomy version discards what came from the previous version, and `apontiq scan --reclassify` redoes everything.

Two Apontiq processes on the same repository (a local `status` and a `scan`, for example) do not erase each other's classifications: each write rereads the file and merges by thread, keeping the most recent classification. Each PR read by `scan` is its own file, written in one go, so two `scan`s never leave a half-written PR. The files and what each one stores are in [Data and privacy](/guide/privacy#what-stays-in-the-local-cache).

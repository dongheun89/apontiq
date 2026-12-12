<p align="center">
  <a href="https://apontiq.com/">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/douglaskurotaki/apontiq/main/.github/assets/brand/banner-dark.svg">
      <source media="(prefers-color-scheme: light)" srcset="https://raw.githubusercontent.com/douglaskurotaki/apontiq/main/.github/assets/brand/banner-light.svg">
      <img alt="Apontiq: code review that learns and closes the loop. The scan, preflight, status, resolve and reply loop." src="https://raw.githubusercontent.com/douglaskurotaki/apontiq/main/.github/assets/brand/banner-light.svg" width="100%">
    </picture>
  </a>
</p>

<p align="center"><b>English</b> · <a href="README.pt-BR.md">Português</a></p>

<p align="center">
  <a href="https://www.npmjs.com/package/apontiq"><img alt="npm version" src="https://img.shields.io/npm/v/apontiq?color=8B7CFF&label=npm"></a>
  <a href="https://github.com/douglaskurotaki/apontiq/actions/workflows/ci.yml"><img alt="CI status" src="https://github.com/douglaskurotaki/apontiq/actions/workflows/ci.yml/badge.svg?branch=main"></a>
  <a href="https://github.com/douglaskurotaki/apontiq/blob/main/LICENSE"><img alt="MIT license" src="https://img.shields.io/npm/l/apontiq?color=34D399"></a>
  <a href="https://nodejs.org"><img alt="Node 24 or newer" src="https://img.shields.io/node/v/apontiq"></a>
  <a href="https://scorecard.dev/viewer/?uri=github.com/douglaskurotaki/apontiq"><img alt="OpenSSF Scorecard" src="https://api.scorecard.dev/projects/github.com/douglaskurotaki/apontiq/badge"></a>
  <a href="https://www.bestpractices.dev/projects/17995"><img alt="OpenSSF Best Practices" src="https://www.bestpractices.dev/projects/17995/badge"></a>
</p>

<p align="center">
  <a href="#why">Why</a> ·
  <a href="#how-it-works">How it works</a> ·
  <a href="#installation">Installation</a> ·
  <a href="#quick-start">Quick start</a> ·
  <a href="#commands">Commands</a> ·
  <a href="#data-and-privacy">Privacy</a> ·
  <a href="#roadmap">Roadmap</a> ·
  <a href="https://apontiq.com/">Documentation</a>
</p>

Apontiq is a CLI that reads the code review history of your GitHub repository, predicts what reviewers will flag on the next PR and tracks every finding until it has a decision. It is for teams that review with Claude Code, Codex and review bots and don't want a severe finding reaching the merge without an answer. It runs on your Claude Code or Codex subscription, with no server and no API credits.

<p align="center">
  <img alt="Terminal running Apontiq on a sample PR: preflight predicts the diff's themes, status lists the findings with one severe finding pending, reply records the fix, and status --post shows the commit status it would publish." src="https://raw.githubusercontent.com/douglaskurotaki/apontiq/main/.github/assets/demo.gif" width="100%">
</p>
<p align="center"><sub>Made-up data (<code>acme/api</code>). The recording is generated from <a href="https://github.com/douglaskurotaki/apontiq/blob/main/.github/assets/demo.tape"><code>.github/assets/demo.tape</code></a> with <a href="https://github.com/charmbracelet/vhs">VHS</a>, and shows the output in Brazilian Portuguese; the CLI speaks English unless your locale is <code>pt*</code> (<a href="https://apontiq.com/commands/#language">Language</a>).</sub></p>
<p align="center"><sub>Real data: on this repository, 44 CodeRabbit threads across 9 PRs, 93% fixed and 6.8% refused with a reason, none ignored (<a href="https://apontiq.com/guide/how-it-works#on-apontiq-itself">details</a>).</sub></p>
<p align="center"><sub>Open study: what happened to 18,498 review threads in 24 public repositories that get review from bots (<a href="https://apontiq.com/study">method and numbers</a>).</sub></p>

## Why

Each agent session sees one PR, in a single pass, and starts from scratch. Apontiq sits one layer above any reviewer and looks at what no session sees: **the history**.

- **Review doesn't close.** How many findings end with no decision at merge, including the severe ones?
- **Review is predictable.** The paths a PR touches tell you which comments it will get.
- **Review doesn't learn.** A rule written in CLAUDE.md reaches whoever reviews, not whoever writes the code.

Apontiq is not another AI reviewer, and it requires no manual input.

## How it works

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

`scan` classifies each review thread of the merged PRs by theme and stores the result in a local cache. `preflight` uses that history to tell the agent, before the PR, what the diff's paths usually get flagged for. After the review, `status` shows the state of each finding (fixed, refused, resolved or changed without a record, pending), `resolve` hands the pending ones to the agent, and `reply` records each decision in the thread. The details are in [How it works](https://apontiq.com/guide/how-it-works).

## Installation

```bash
npm install -g apontiq          # installs the apontiq command
npx apontiq@latest --help       # or runs it without installing
```

From source:

```bash
git clone https://github.com/douglaskurotaki/apontiq.git
cd apontiq
npm ci && npm run build && npm link
```

## Requirements

- Node 24 or newer.
- Access to the repository on GitHub: a [`gh`](https://cli.github.com) login or `GH_TOKEN`/`GITHUB_TOKEN`. Read access is enough, except for `reply` and `status --post`, which write to the PR.
- To classify: [Claude Code](https://claude.com/claude-code) logged in with your subscription (the default) or [Codex CLI](https://github.com/openai/codex) logged in with ChatGPT (`--classifier codex`, or `"classifier": { "provider": "codex" }` in `.apontiq.json` for every command). Without a subscription, `--classifier-auth api-key` (or `"auth": "api-key"` under `classifier`) classifies with an API key or a Bedrock, Vertex or Foundry account from the environment, billed to it.

## Quick start

```bash
cd ~/code/my-repo
apontiq scan --model haiku --out diagnosis.md     # 1. diagnosis of the last 6 months
apontiq init                                       # 2. .apontiq.json, Claude Code skill and AGENTS.md block

apontiq preflight                                  # 3. before the PR: the predicted review for the diff
apontiq status                                     # 4. after the review: the PR's findings
apontiq resolve                                    # 5. brief with the pending findings, for your agent
apontiq reply a-94181a2 --sha 3f9c2ab              # 6. records the fix (or --refuse "reason")
```

With the skill from `init`, Claude Code runs `preflight`, `resolve` and `reply` on its own. The same skill also comes as a Claude Code plugin, without `init`. For the repository you are in, run `claude plugin marketplace add douglaskurotaki/apontiq --scope project` and `claude plugin install apontiq@apontiq --scope project`, then commit `.claude/settings.json`. The step-by-step guide is in [Getting started](https://apontiq.com/guide/getting-started).

## Commands

| Command | What it does |
|---|---|
| [`scan`](#scan) | Review diagnosis from merged PRs |
| [`init`](#init) | Prepares the repository for Claude Code and Codex |
| [`preflight`](#preflight) | Predicted review for the local diff, before you open the PR |
| [`status`](#status) | A PR's findings and closure; publishes the `apontiq/fechamento` (closure) commit status |
| [`resolve`](#resolve) | A brief with every pending finding, for the dev's agent |
| [`reply`](#reply) | Records the decision (SHA or refusal) in a finding's thread |

`apontiq <command> --help` shows every option. The full reference, with output samples, is in the [documentation](https://apontiq.com/commands/).

The CLI speaks English, or Brazilian Portuguese with a `pt*` locale: `APONTIQ_LANG` decides first, then `LC_ALL`, `LC_MESSAGES` and `LANG` (`APONTIQ_LANG=pt-BR apontiq status`). Identifiers are the same in both languages: the states and theme slugs in `--json` (`corrigido`, `autorizacao-tenant`), the `apontiq/fechamento` commit status and `.apontiq.json`. The details are in [Language](https://apontiq.com/commands/#language).

### `scan`

Measures the review of merged PRs: how much of it closes, how much each reviewer (each bot, peers, the PR author) is listened to, what it is about, where each theme shows up, the team rules (CLAUDE.md, AGENTS.md, skills, `.claude/rules/`) and their effect.

```bash
apontiq scan --since 90d --out diagnosis.md
apontiq scan --classifier codex      # classifies with Codex
apontiq scan --no-classify           # closure only, without calling a model
```

[`scan` reference](https://apontiq.com/commands/scan)

### `init`

Creates `.apontiq.json`, the `.claude/skills/apontiq/SKILL.md` skill and a marked block in `AGENTS.md`. It never overwrites the configuration; running it again only updates the block.

```bash
apontiq init --dry-run
apontiq init
```

[`init` reference](https://apontiq.com/commands/init)

### `preflight`

Matches the diff's paths against the history and writes a brief for the agent: the themes that usually get flagged there, the historical probability and examples. Without `--run`, it calls neither the network nor the model.

```bash
apontiq preflight
apontiq preflight --base develop --window 6m
apontiq preflight --run              # hands the brief to the agent, which only edits files
```

[`preflight` reference](https://apontiq.com/commands/preflight)

### `status`

Lists the PR's findings with their state, theme, severe mark and grouped duplicates. With `--post`, it publishes the `apontiq/fechamento` commit status: `failure` while any severe finding is pending.

```bash
apontiq status
apontiq status 42 --json
apontiq status --post --dry-run
```

[`status` reference](https://apontiq.com/commands/status)

### `resolve`

Writes a brief for the dev's agent with every finding that still needs a decision, severe ones first. The brief asks the agent to evaluate everything, fix it in a single pass and record each decision with `reply`.

```bash
apontiq resolve
apontiq resolve 42 --run codex
```

`--run codex` needs Codex 0.156.0 or newer.

[`resolve` reference](https://apontiq.com/commands/resolve) · [`--run`](https://apontiq.com/commands/run)

### `reply`

Replies in the thread with your account, in the format `status` recognizes. It never resolves the thread.

```bash
apontiq reply a-94181a2 --sha 3f9c2ab
apontiq reply a-94181a2 --refuse "out of scope"
```

[`reply` reference](https://apontiq.com/commands/reply)

### GitHub Action

Publishes `apontiq/fechamento` on every PR, with nothing installed on the team's machines, using `uses: douglaskurotaki/apontiq@v0.3.0` and, in an optional secret, a Claude API key (for a team repository) or the subscription token (for a personal one). The `language` input sets the language of the status description and of the log: `en` by default, or `pt-BR`. The full workflow is in [GitHub Action](https://apontiq.com/github-action), along with the one for a [public repository](https://apontiq.com/github-action#public-repository), where outside comments must not run the classification.

This repository uses Apontiq itself: the [`apontiq.yml`](https://github.com/douglaskurotaki/apontiq/blob/main/.github/workflows/apontiq.yml) workflow publishes `apontiq/fechamento` on every PR opened from a branch in this repository, as in [#108](https://github.com/douglaskurotaki/apontiq/pull/108). Since the repository is public, the job runs only for events from people with access and from installed apps, and skips PRs from a fork, as in the [public repository](https://apontiq.com/github-action#public-repository) workflow.

## Configuration

An optional `.apontiq.json` at the repository root changes the defaults; flags take precedence.

```json
{
  "classifier": { "provider": "claude", "model": "sonnet" },
  "graveThemes": ["n-mais-1"],
  "check": { "mode": "aviso" },
  "preflight": { "window": "90d", "minLift": 2, "minSupport": 3 },
  "run": { "agent": "claude" }
}
```

The cache lives outside the repository, in `~/.cache/apontiq/<owner>/<name>` (or in `$XDG_CACHE_HOME/apontiq`, or in `APONTIQ_CACHE_DIR`). Every key is described in [Configuration](https://apontiq.com/guide/configuration).

## Data and privacy

- **What goes to the model.** To classify, `scan`, `status` and `resolve` send your Claude Code (or Codex) the file path and the text of each thread: the opening comment, the 3 most recent replies and, if none of them is a person's, the most recent person's reply, without the login of whoever wrote them. Inside a clone, `scan` also sends the text of the team rules. The repository's files and the diff do not go, but a code snippet written in the comment itself, outside `<details>`, goes along with the text. With `--no-classify`, nothing goes out for classification, but the brief of a `--run` still goes to the agent.
- **What stays in the local cache.** In `~/.cache/apontiq/<owner>/<name>`: the PRs read, the classification of each thread and of each rule, and the log of `preflight` runs. Nothing is written to the analyzed repository, except by `init`, by the agent of a `--run` and by `scan --out`, which writes the report wherever you tell it to.
- **Which account the CLI publishes as.** Only `status --post` and `reply` write to GitHub, through the account of the token in use (`GH_TOKEN`, `GITHUB_TOKEN` or the `gh` login). In the GitHub Action, the status is published as `github-actions[bot]`.
- **What never goes out.** API keys (`ANTHROPIC_API_KEY`, `ANTHROPIC_AUTH_TOKEN`, `OPENAI_API_KEY`, `CODEX_API_KEY`), the switches that send Claude Code to Bedrock, Vertex, Foundry, Claude Platform on AWS or Claude Models on Google Cloud, with the credential variables their pages document, the Anthropic profile and federation variables (`ANTHROPIC_PROFILE`, `ANTHROPIC_FEDERATION_RULE_ID`, `ANTHROPIC_ORGANIZATION_ID` and the ones they use), Codex's workload identity variables (`OPENAI_FEDERATION_RULE_ID`, `OPENAI_IDENTITY_TOKEN_FILE`), and GitHub tokens are removed from the environment of the model and the agent: by default the account used is the subscription, and comment text cannot reach GitHub. Only in api-key mode (`"auth": "api-key"` under `classifier` in `.apontiq.json`, or `--classifier-auth api-key`) does the classifier keep its own provider's credentials; the `--run` agent never gets them.

For company repositories, check first whether you may send the review text to Anthropic or OpenAI. The details are in [Data and privacy](https://apontiq.com/guide/privacy).

## Roadmap

The six commands and the GitHub Action are shipped and tested. Next steps:

| Item | Issue |
|---|---|
| Validate at scale: run on a second repository and measure the done criteria | [#85](https://github.com/douglaskurotaki/apontiq/issues/85) |
| Semantic duplicates | [#86](https://github.com/douglaskurotaki/apontiq/issues/86) |
| Production data on demand | [#87](https://github.com/douglaskurotaki/apontiq/issues/87) |
| Web dashboard | [#88](https://github.com/douglaskurotaki/apontiq/issues/88) |
| GitHub App with a server (postponed, [ADR-0009](https://github.com/douglaskurotaki/apontiq/blob/main/docs/adr/0009-sem-servidor-por-enquanto.md)) | [#10](https://github.com/douglaskurotaki/apontiq/issues/10) |

What changes in each version is in the [CHANGELOG](https://github.com/douglaskurotaki/apontiq/blob/main/CHANGELOG.md).

## Contributing

Issues and PRs are welcome. [CONTRIBUTING](https://github.com/douglaskurotaki/apontiq/blob/main/CONTRIBUTING.md) explains how to run the project locally, the tests and the branch and commit conventions. To get started, look at the issues labeled [`good first issue`](https://github.com/douglaskurotaki/apontiq/issues?q=is%3Aopen+label%3A%22good+first+issue%22). Questions and ideas go to [Discussions](https://github.com/douglaskurotaki/apontiq/discussions). Report vulnerabilities privately, as [SECURITY](https://github.com/douglaskurotaki/apontiq/blob/main/SECURITY.md) explains. Everyone who takes part follows the [Code of Conduct](https://github.com/douglaskurotaki/apontiq/blob/main/CODE_OF_CONDUCT.md).

## License

[MIT](https://github.com/douglaskurotaki/apontiq/blob/main/LICENSE) © Douglas Kurotaki

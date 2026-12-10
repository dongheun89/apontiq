# GitHub Action: closure on every PR, with nothing to install

Posts the `apontiq/fechamento` (closure) status on every review, comment or commit, without running anything on your machine and with no server. On each trigger, it installs Apontiq from source, restores the classification cache, runs `apontiq status <PR> --post` and saves the cache. The status is posted as `github-actions[bot]`.

Create `.github/workflows/apontiq.yml` in your team's repository:

```yaml
name: Apontiq

on:
  pull_request:
    types: [opened, synchronize, reopened]
  pull_request_review:
    types: [submitted, edited, dismissed]
  pull_request_review_comment:
    types: [created, edited, deleted]

permissions:
  statuses: write
  pull-requests: read
  contents: read

concurrency:
  group: apontiq-${{ github.event.pull_request.number }}
  cancel-in-progress: true

jobs:
  fechamento:
    runs-on: ubuntu-latest
    steps:
      - uses: douglaskurotaki/apontiq@v0.1.2
        with:
          claude-code-oauth-token: ${{ secrets.CLAUDE_CODE_OAUTH_TOKEN }}
```

For a team repository, the Claude API key in `anthropic-api-key` is the better choice, from the first version after 0.1.2 on: `@v0.1.2` does not know that input yet and, with the key alone, runs `--no-classify`. See [Which credential to use](#which-credential-to-use).

## Pin the version

The Action does not download Apontiq from npm: it runs the source at its own ref. With `@v0.1.2`, it runs the 0.1.2 code, because the release workflow only publishes a tag that matches the version in `package.json`. Version tags (`vX.Y.Z`) do not move: the repository blocks deleting or moving them. From 0.1.2 on, the log starts with the version that ran (0.1.2 itself writes it in Portuguese; see [Language](#language)):

```text
Apontiq 0.1.2, running the source in /home/runner/work/_actions/douglaskurotaki/apontiq/v0.1.2.
```

To pin to a commit, use the full SHA instead of the tag and keep the version in a comment:

```yaml
      - uses: douglaskurotaki/apontiq@d8ab5fd280f785d284a1ee51085e0ccba53e3380 # v0.1.2
```

To find the SHA of another version:

```bash
git ls-remote https://github.com/douglaskurotaki/apontiq 'refs/tags/v0.1.1' 'refs/tags/v0.1.1^{}'
```

An annotated tag shows up on two lines, and the commit SHA is the one on the line ending in `^{}`: the other one is the tag object. A lightweight tag shows up on a single line, which is already the commit.

With Dependabot for `github-actions` in your team's repository, updates arrive as PRs, and Dependabot changes the tag or the SHA along with the version comment:

```yaml
# .github/dependabot.yml
version: 2
updates:
  - package-ecosystem: github-actions
    directory: /
    schedule:
      interval: weekly
```

From 1.0 on, the `v1` tag will follow the latest 1.x.y version: with `@v1`, the workflow gets fixes and compatible features without changing the reference. In 0.x there is no major tag, because a minor version can still change behavior.

## Inputs

| Input | Default | What it does |
|---|---|---|
| `anthropic-api-key` | — | Claude API key, for a team repository, from the first version after 0.1.2 on. With it, new threads are classified by `claude -p` with `--classifier-auth api-key`, billed to the key's account, unless the job env turns on `CLAUDE_CODE_USE_BEDROCK`, `CLAUDE_CODE_USE_VERTEX` or `CLAUDE_CODE_USE_FOUNDRY`, which Claude Code puts ahead of the key (the log names the variable). It wins over `claude-code-oauth-token` |
| `claude-code-oauth-token` | — | Claude Code subscription token, for a personal repository. With it, new threads are classified by `claude -p` on that subscription. Without it or the key, the Action runs with `--no-classify` |
| `model` | `haiku` | Model used for classification |
| `language` | `en` | Language of the commit status description and of the job log: `en` or `pt-BR`, from the first version after 0.1.2 on (see [Language](#language)) |
| `github-token` | <code v-pre>${{ github.token }}</code> | Token that posts the status |
| `pull-request` | PR number from the event | Only change it to call the Action outside PR events |

## Language {#language}

The `language` input sets the language of the commit status description and of the job log: `en` (the default) or `pt-BR`. The default does not follow the runner's locale, which is not your team's. The Action hands the input to the CLI as `APONTIQ_LANG`, so `status` prints in the same [language](/commands/#language).

```yaml
        with:
          claude-code-oauth-token: ${{ secrets.CLAUDE_CODE_OAUTH_TOKEN }}
          language: pt-BR
```

```text
apontiq/fechamento · failure · 1 severe pending · 3 pending · 2 decided      # language: en (default)
apontiq/fechamento · failure · 1 grave pendente · 3 pendentes · 2 decididos  # language: pt-BR
```

Up to 0.1.2, the Action always wrote in Portuguese. From the first version after 0.1.2 on, it writes in English unless you pass `language: pt-BR`, so updating changes the description your team sees on each PR. Only the description changes: the context, `apontiq/fechamento`, and the state (`success` or `failure`) are the same in both languages, so a branch protection rule that requires the status keeps working.

## Permissions

`statuses: write` posts the commit status; `pull-requests: read` reads the review threads; `contents: read` is the minimum for the workflow to exist. Nothing else.

## Which credential to use {#which-credential-to-use}

The Action classifies with `claude -p` and takes one of two credentials. As in Anthropic's own guide to [Claude Code in GitHub Actions](https://code.claude.com/docs/en/github-actions), use:

| Repository | Input | Secret | Who pays |
|---|---|---|---|
| A team's or an organization's | `anthropic-api-key` | `ANTHROPIC_API_KEY`, a key from the [Claude Console](https://platform.claude.com) | The key's Console account, as API usage |
| Your personal one | `claude-code-oauth-token` | `CLAUDE_CODE_OAUTH_TOKEN`, from `claude setup-token` | Your subscription's limit |

The subscription token is tied to the subscription of whoever ran `claude setup-token`: in a team repository, every PR uses up that person's limit, and classification stops when the token expires or the person leaves. With the key, the Action runs `status --classifier-auth api-key` ([ADR-0010](https://github.com/douglaskurotaki/apontiq/blob/main/docs/adr/0010-chave-de-api-por-opcao.md)): only the classifier's `claude -p` gets the key. With both inputs, the key wins, as in Claude Code itself, and the log says so:

```text
Classifying with the API key (anthropic-api-key); the claude-code-oauth-token goes unused.
```

The mode comes from the inputs, not from `classifier.auth` in `.apontiq.json`: only the workflow knows which secret it passed. Either way the default `model` is `haiku`, the cheapest.

### API key

1. In the [Claude Console](https://platform.claude.com), create a key for this repository.
2. In the repository, open **Settings → Secrets and variables → Actions → New repository secret**, name it `ANTHROPIC_API_KEY`, and paste the key.
3. In the workflow, replace the `claude-code-oauth-token` line with the `anthropic-api-key` input, taking the `ANTHROPIC_API_KEY` secret. The input arrives in the first version after 0.1.2: pin the Action to that version.

For several repositories, an organization-level secret avoids one copy per repository.

### Subscription token

1. On your machine, with Claude Code installed, run `claude setup-token` and copy the token (`sk-ant-oat01-…`).
2. In the repository, open **Settings → Secrets and variables → Actions → New repository secret**, name it `CLAUDE_CODE_OAUTH_TOKEN`, and paste the token.
3. Pass it to the Action with `claude-code-oauth-token`, as in the workflow at the top of this page.

The token belongs to your account: whoever runs the classification uses up your subscription's limit.

### Codex and the ChatGPT login

The Action only installs Claude Code, so it always classifies with `claude`, whatever `classifier.provider` says. Do not take the Codex ChatGPT login (`~/.codex/auth.json`) to the CI of a public repository: OpenAI reserves that workflow for trusted private automation and says not to use it in public or open-source repositories ([CI/CD authentication](https://learn.chatgpt.com/docs/auth/ci-cd-auth)).

## Without a credential

The Action works the same way, with `--no-classify`: the status only has the mechanical closure counts, and the log warns that severe findings are not detected without classification (the status can come out `success` even with a pending severe finding).

## Team configuration

The Action runs without a checkout, so it reads `.apontiq.json` from the PR's base branch through the GitHub API (`GET /contents/.apontiq.json?ref=<base SHA>`), never from the PR's code: the PR author cannot remove severe themes or break the file. The log says where it came from: `Configuration: .apontiq.json read from the base branch (abc1234) through the GitHub API, not from the PR's code.` Without the file on the base branch, the log warns you and the defaults apply. An invalid file on the base branch (broken JSON, unknown theme) or an API error other than 404 fails the job with the cause in the log, without posting the status. A change to `.apontiq.json` in a PR only takes effect after the merge. Internally, the Action writes the file to `$RUNNER_TEMP/apontiq-config.json` and calls `apontiq status --config-file <caminho>`, an internal flag that ignores the local `.apontiq.json` and is not meant for manual use. Outside the Action, the command still reads the file at the repository root.

## Claude Code version

The install step pins the package (`@anthropic-ai/claude-code@2.1.337` in `action.yml`), because Claude Code runs with your key or subscription token in the environment. To update it, change the version on that line (`npm view @anthropic-ai/claude-code version` shows the latest one), read the changelog and run the Action on a test PR before you pin a tag.

## Cache

The classification cache lives in `actions/cache`, with a rolling key per repository and PR (`apontiq-<owner>/<name>-pr<N>-<run>`): each run restores the most recent entry and saves a new one, even when the step fails, and only new threads or threads with new replies call `claude`. GitHub Actions only lets a PR restore a cache created by that same PR or by the default branch.

## Warning mode

The status is a warning: the merge is only blocked if the team marks `apontiq/fechamento` as required (see [Warning or blocking](/commands/status#warning-or-blocking)). If a classification batch fails, the status comes out `failure` with the number of threads left without a theme, and the step fails; the next run classifies only what was left.

## Limitation: PRs from a fork

GitHub does not give secrets or write access to a `pull_request` from a fork. In that case the Action runs with `--no-classify` and, since the token is read-only, it does not post the status: the closure only shows up in the job log. Do not switch the trigger to `pull_request_target` to get around this: it runs with secrets and write access on code that is not the team's.

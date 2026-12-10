# GitHub Action: closure on every PR, with nothing to install

Posts the `apontiq/fechamento` (closure) status on every review, comment or commit, without running anything on your machine, with no server and no API credits. On each trigger, it installs Apontiq from source, restores the classification cache, runs `apontiq status <PR> --post` and saves the cache. The status is posted as `github-actions[bot]`.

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
      - uses: douglaskurotaki/apontiq@v0.1.1
        with:
          claude-code-oauth-token: ${{ secrets.CLAUDE_CODE_OAUTH_TOKEN }}
```

## Pin the version

The Action does not download Apontiq from npm: it runs the source at its own ref. With `@v0.1.1`, it runs the 0.1.1 code, because the release workflow only publishes a tag that matches the version in `package.json`. Version tags (`vX.Y.Z`) do not move: the repository blocks deleting or moving them. In versions after 0.1.1, the log starts with the version that ran:

```text
Apontiq 0.2.0, rodando a fonte em /home/runner/work/_actions/douglaskurotaki/apontiq/v0.2.0.
```

To pin to a commit, use the full SHA instead of the tag and keep the version in a comment:

```yaml
      - uses: douglaskurotaki/apontiq@1c9bce14697bbf75b89ac1a1bc2bf6734cd36dd2 # v0.1.1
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
| `claude-code-oauth-token` | — | Claude Code subscription token. With it, new threads are classified by `claude -p`. Without it, the Action runs with `--no-classify` |
| `model` | `haiku` | Model used for classification |
| `github-token` | <code v-pre>${{ github.token }}</code> | Token that posts the status |
| `pull-request` | PR number from the event | Only change it to call the Action outside PR events |

## Permissions

`statuses: write` posts the commit status; `pull-requests: read` reads the review threads; `contents: read` is the minimum for the workflow to exist. Nothing else.

## Subscription token

Classification uses your Claude Code subscription, not an API key ([ADR-0002](https://github.com/douglaskurotaki/apontiq/blob/main/docs/adr/0002-classificacao-pela-assinatura-do-claude-code.md)); the Action never reads `ANTHROPIC_API_KEY`. The repository owner generates the token once:

1. On your machine, with Claude Code installed, run `claude setup-token` and copy the token (`sk-ant-oat01-…`).
2. In the repository, open **Settings → Secrets and variables → Actions → New repository secret**, name it `CLAUDE_CODE_OAUTH_TOKEN`, and paste the token.

The token belongs to your account: whoever runs the classification uses up your subscription's limit. That is why the default `model` is `haiku`.

## Without the secret

The Action works the same way, with `--no-classify`: the status only has the mechanical closure counts, and the log warns that severe findings are not detected without classification (the status can come out `success` even with a pending severe finding).

## Team configuration

The Action runs without a checkout, so it reads `.apontiq.json` from the PR's base branch through the GitHub API (`GET /contents/.apontiq.json?ref=<base SHA>`), never from the PR's code: the PR author cannot remove severe themes or break the file. The log says where it came from: `Configuração: .apontiq.json lido da branch base (abc1234) pela API do GitHub, não do código do PR.` Without the file on the base branch, the log warns you and the defaults apply. An invalid file on the base branch (broken JSON, unknown theme) or an API error other than 404 fails the job with the cause in the log, without posting the status. A change to `.apontiq.json` in a PR only takes effect after the merge. Internally, the Action writes the file to `$RUNNER_TEMP/apontiq-config.json` and calls `apontiq status --config-file <caminho>`, an internal flag that ignores the local `.apontiq.json` and is not meant for manual use. Outside the Action, the command still reads the file at the repository root.

## Claude Code version

The install step pins the package (`@anthropic-ai/claude-code@2.1.337` in `action.yml`), because the job runs with your subscription token in the environment. To update it, change the version on that line (`npm view @anthropic-ai/claude-code version` shows the latest one), read the changelog and run the Action on a test PR before you pin a tag.

## Cache

The classification cache lives in `actions/cache`, with a rolling key per repository and PR (`apontiq-<owner>/<name>-pr<N>-<run>`): each run restores the most recent entry and saves a new one, even when the step fails, and only new threads or threads with new replies call `claude`. GitHub Actions only lets a PR restore a cache created by that same PR or by the default branch.

## Warning mode

The status is a warning: the merge is only blocked if the team marks `apontiq/fechamento` as required (see [Warning or blocking](/commands/status#warning-or-blocking)). If a classification batch fails, the status comes out `failure` with the number of threads left without a theme, and the step fails; the next run classifies only what was left.

## Limitation: PRs from a fork

GitHub does not give secrets or write access to a `pull_request` from a fork. In that case the Action runs with `--no-classify` and, since the token is read-only, it does not post the status: the closure only shows up in the job log. Do not switch the trigger to `pull_request_target` to get around this: it runs with secrets and write access on code that is not the team's.

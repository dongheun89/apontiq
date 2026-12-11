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
      - uses: douglaskurotaki/apontiq@v0.3.0
        with:
          anthropic-api-key: ${{ secrets.ANTHROPIC_API_KEY }}
```

The Claude API key is the choice for a team repository. In a personal repository, the Claude Code subscription token in `claude-code-oauth-token` works too. See [Which credential to use](#which-credential-to-use).

This workflow is for a private repository. In a public one, use the workflow in [Public repository](#public-repository).

## Public repository {#public-repository}

In a public repository, any GitHub account can comment on a PR. When the PR's branch is in the repository itself, the event runs with the secrets: with the workflow above, every outside comment runs a classification billed to the team's key (or to the subscription). And with `concurrency` at the workflow level, that event cancels the run in progress. In a private repository only people with access can comment, so the problem does not exist there.

In a public repository, use this workflow:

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

jobs:
  fechamento:
    if: >-
      github.event.pull_request.head.repo.full_name == github.repository && (
        github.event.action == 'synchronize' ||
        github.event.sender.type == 'Bot' ||
        github.event.sender.login == github.repository_owner ||
        contains(fromJSON('["OWNER", "MEMBER", "COLLABORATOR"]'),
          github.event.comment.author_association || github.event.review.author_association || github.event.pull_request.author_association)
      )
    concurrency:
      group: apontiq-${{ github.event.pull_request.number }}
      cancel-in-progress: true
    runs-on: ubuntu-latest
    steps:
      - uses: douglaskurotaki/apontiq@v0.3.0
        with:
          anthropic-api-key: ${{ secrets.ANTHROPIC_API_KEY }}
```

Compared with the workflow at the top of this page:

- The `if` runs the job only on PRs from a branch in the repository, and only in one of these cases:
  - a push to the PR's branch (`synchronize`), whoever opened the PR: to update the branch of a PR from this repository, whether by push or by the **Update branch** button, you need write permission on the repository ([Update a pull request branch](https://docs.github.com/en/rest/pulls/pulls#update-a-pull-request-branch), [`synchronize` in the webhook events](https://docs.github.com/en/webhooks/webhook-events-and-payloads#pull_request));
  - the author of the comment, of the review or, in `opened` and `reopened`, of the PR is an owner, member or collaborator (`author_association`);
  - the event comes from the owner of a personal repository or from an app installed on the repository (`sender.type == 'Bot'`, such as a review bot).

  Outside `synchronize`, the event does not say whether whoever triggered it has access, so the `if` goes by the author: when someone with access edits, deletes or dismisses an outside account's comment or review, the job is skipped too. And `opened` and `reopened` keep going by the author of the PR, because on a public repository someone with read access only can open a PR from a branch that already exists in it.
- `concurrency` moves into the job: an event that skips the job does not join the group, so it does not cancel the run in progress.

What changes for the team: a comment from an outside account does not run the job, so the status stays as the last run left it. If it was `success`, it stays green, and if the status is required, the PR can be merged before that comment is classified. The next event that passes the `if` classifies the threads left behind. That includes the outside comment, which reaches the classifier quoted, like any comment ([What goes to the model](/guide/privacy#what-goes-to-the-model)). The classifier runs with no tools, so a comment cannot get at the key. A PR from a fork skips the job (see [Limitation: PRs from a fork](#limitation-prs-from-a-fork)).

An outside account can also open a second PR from a branch that already exists in the repository. A review by an installed bot, or a push to that branch, runs the job for that PR too, and its status lands on the same commit as the team's PR, because a commit status belongs to the commit. So while another open PR has the same head commit, the status is `failure` on both PRs, with the other PR at the start of the description, and the step fails: one PR's run never turns the other one green. Closing the extra PR does not run the workflow: the next push, review or review comment publishes the closure again, or re-run the last run, as in [Resolving or reopening a thread](#resolving-or-reopening-a-thread). The command's side is in [Commit status](/commands/status#post).

An organization member whose membership is private can show up in `author_association` the way an outside account does (`CONTRIBUTOR` or `NONE`). Then their comments and reviews do not run the job, and neither does opening or reopening a PR. A push to their PR still runs it. GitHub does not document this behavior, but it has been reported in [apache/arrow#34381](https://github.com/apache/arrow/issues/34381). For a member's events to count, the member makes the membership public: on the organization's **People** page, they choose **Public** in the visibility next to their name ([Publicizing or hiding organization membership](https://docs.github.com/en/account-and-profile/how-tos/organization-membership/publicizing-or-hiding-organization-membership)).

## Pin the version

The Action does not download Apontiq from npm: it runs the source at its own ref. With `@v0.3.0`, it runs the 0.3.0 code, because the release workflow only publishes a tag that matches the version in `package.json`. Version tags (`vX.Y.Z`) start at `v0.2.0` and do not move: the repository blocks deleting or moving them. The log starts with the version that ran, in the job's [language](#language):

```text
Apontiq 0.3.0, running the source in /home/runner/work/_actions/douglaskurotaki/apontiq/v0.3.0.
```

To pin to a commit, use the full SHA instead of the tag and keep the version in a comment:

```yaml
      - uses: douglaskurotaki/apontiq@dc9e43cadc6359b4b9c343ecca0187bbb28eb0b1 # v0.3.0
```

To find the SHA of another version:

```bash
git ls-remote https://github.com/douglaskurotaki/apontiq 'refs/tags/v0.2.0' 'refs/tags/v0.2.0^{}'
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
| `anthropic-api-key` | — | Claude API key, for a team repository, from 0.2.0 on. With it, new threads are classified by `claude -p` with `--classifier-auth api-key`, billed to the key's account, unless the job env turns on `CLAUDE_CODE_USE_BEDROCK`, `CLAUDE_CODE_USE_VERTEX`, `CLAUDE_CODE_USE_FOUNDRY`, `CLAUDE_CODE_USE_ANTHROPIC_AWS` or `CLAUDE_CODE_USE_ANTHROPIC_GOOGLE_CLOUD`, which Claude Code puts ahead of the key (the log names the variable). It wins over `claude-code-oauth-token` |
| `claude-code-oauth-token` | — | Claude Code subscription token, for a personal repository. With it, new threads are classified by `claude -p` on that subscription. Without it or the key, the Action runs with `--no-classify` |
| `model` | `haiku` | Model used for classification |
| `language` | `en` | Language of the commit status description and of the job log: `en` or `pt-BR`, from 0.2.0 on (see [Language](#language)) |
| `github-token` | <code v-pre>${{ github.token }}</code> | Token that posts the status |
| `pull-request` | PR number from the event | Only change it to call the Action outside PR events |

## Language {#language}

The `language` input sets the language of the commit status description and of the job log: `en` (the default) or `pt-BR`. The default does not follow the runner's locale, which is not your team's. The Action hands the input to the CLI as `APONTIQ_LANG`, so `status` prints in the same [language](/commands/#language).

```yaml
        with:
          anthropic-api-key: ${{ secrets.ANTHROPIC_API_KEY }}
          language: pt-BR
```

```text
apontiq/fechamento · failure · 1 severe pending · 3 pending · 2 decided      # language: en (default)
apontiq/fechamento · failure · 1 grave pendente · 3 pendentes · 2 decididos  # language: pt-BR
```

The Action writes in English unless you pass `language: pt-BR`. The language changes only the description: the context, `apontiq/fechamento`, and the state (`success` or `failure`) are the same in both languages, so a branch protection rule that requires the status keeps working.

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
3. In the workflow, pass the `anthropic-api-key` input with the `ANTHROPIC_API_KEY` secret, as in the workflow at the top of this page.

For several repositories, an organization-level secret avoids one copy per repository.

### Subscription token

1. On your machine, with Claude Code installed, run `claude setup-token` and copy the token (`sk-ant-oat01-…`).
2. In the repository, open **Settings → Secrets and variables → Actions → New repository secret**, name it `CLAUDE_CODE_OAUTH_TOKEN`, and paste the token.
3. In the workflow at the top of this page, replace the `anthropic-api-key` line with:

   ```yaml
             claude-code-oauth-token: ${{ secrets.CLAUDE_CODE_OAUTH_TOKEN }}
   ```

The token belongs to your account: whoever runs the classification uses up your subscription's limit.

### Codex and the ChatGPT login

The Action only installs Claude Code, so it always classifies with `claude`, whatever `classifier.provider` says. Do not take the Codex ChatGPT login (`~/.codex/auth.json`) to the CI of a public repository: OpenAI reserves that workflow for trusted private automation and says not to use it in public or open-source repositories ([CI/CD authentication](https://learn.chatgpt.com/docs/auth/ci-cd-auth)).

## Without a credential

The Action works the same way, with `--no-classify`: the status only has the mechanical closure counts, and the log warns that severe findings are not detected without classification (the status can come out `success` even with a pending severe finding).

## Team configuration

The Action runs without a checkout, so it reads `.apontiq.json` from the PR's base branch through the GitHub API (`GET /contents/.apontiq.json?ref=<base SHA>`), never from the PR's code: the PR author cannot remove severe themes or break the file. The log says where it came from: `Configuration: .apontiq.json read from the base branch (abc1234) through the GitHub API, not from the PR's code.` Without the file on the base branch, the log warns you and the defaults apply. An invalid file on the base branch (broken JSON, unknown theme) or an API error other than 404 fails the job with the cause in the log, without posting the status. A change to `.apontiq.json` in a PR only takes effect after the merge. Internally, the Action writes the file to `$RUNNER_TEMP/apontiq-config.json` and calls `apontiq status --config-file <path>`, an internal flag that ignores the local `.apontiq.json` and is not meant for manual use. Outside the Action, the command still reads the file at the repository root.

## Claude Code version

The install step pins the package (`@anthropic-ai/claude-code@2.1.337` in `action.yml`), because Claude Code runs with your key or subscription token in the environment. To update it, change the version on that line (`npm view @anthropic-ai/claude-code version` shows the latest one), read the changelog and run the Action on a test PR before you pin a tag.

## Cache

The classification cache lives in `actions/cache`, with a rolling key per repository and PR (`apontiq-<owner>/<name>-pr<N>-<run>`): each run restores the most recent entry and saves a new one, even when the step fails, and only new threads or threads with new replies call `claude`. GitHub Actions only lets a PR restore a cache created by that same PR or by the default branch.

## Warning mode

The status is a warning: the merge is only blocked if the team marks `apontiq/fechamento` as required (see [Warning or blocking](/commands/status#warning-or-blocking)). If a classification batch fails, the status comes out `failure` with the number of threads left without a theme, and the step fails; the next run classifies only what was left. If another open PR has the same head commit, the status also comes out `failure`, naming that PR, and the step fails (see [Public repository](#public-repository)).

## Resolving or reopening a thread {#resolving-or-reopening-a-thread}

Resolving or reopening a thread does not run the workflow: GitHub has no [workflow trigger](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows) for it, and none of `pull_request`, `pull_request_review` or `pull_request_review_comment` fires on it. The closure counts the resolved thread ([ADR-0005](https://github.com/douglaskurotaki/apontiq/blob/main/docs/adr/0005-fechamento-mecanico-primeiro.md)), so until the next run `apontiq/fechamento` keeps the state of the last one:

- a severe thread that was resolved still shows `failure`, and holds the merge if the status is required;
- a severe thread that was reopened without a comment is pending again, but the status stays `success`.

The next push, review or review comment (on a line of the code) updates it; a general comment on the PR does not, because `issue_comment` is not a trigger. In the [public repository](#public-repository) workflow, a review or review comment only counts when it comes from someone with access. To update it right away, re-run the PR's last run: `status` reads the threads again and posts the current state on the PR's head commit, not on the commit of the original event. It reads the `.apontiq.json` from the base branch at the commit of the original event, so a configuration changed since then is not applied: to apply it, generate a new run, with a push, a review or a review comment.

```bash
gh run list --workflow apontiq.yml --branch <PR branch> --limit 5 --json databaseId,event,conclusion,displayTitle
gh run rerun <id>
```

`<id>` is the `databaseId` of the run you pick, and `--workflow` takes the workflow's file name. **Re-run all jobs** on the run's page in the **Actions** tab does the same. Only people with write access to the repository can re-run a run, and GitHub only allows it up to 30 days after the run ([Re-running workflows and jobs](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/re-run-workflows-and-jobs)). In the [public repository](#public-repository) workflow, a re-run repeats the `if` on the original event, so pick a run in which the job ran: one whose `conclusion` is `success`, not `skipped`.

## Limitation: PRs from a fork {#limitation-prs-from-a-fork}

GitHub does not give secrets or write access to a `pull_request` from a fork. In that case the Action runs with `--no-classify` and, since the token is read-only, it does not post the status: the closure only shows up in the job log. With the [public repository](#public-repository) workflow, the job is skipped on a PR from a fork. Do not switch the trigger to `pull_request_target` to get around this: it runs with secrets and write access on code that is not the team's.

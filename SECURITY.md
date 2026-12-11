# Security

## How to report

**Do not open a public issue for a vulnerability.** Use GitHub's private reporting: [Security → Report a vulnerability](https://github.com/douglaskurotaki/apontiq/security/advisories/new). Only the project maintainers see the report.

Include the version (`apontiq --version`), the command or the workflow, what happens and how to reproduce it. Do not paste real tokens: if a token showed up in a log or in a report, revoke it and generate a new one before anything else.

The initial response comes within 7 days. The fix goes into the latest version published on npm, with credit to the reporter, if they want it.

## Supported versions

Only the latest version on npm receives fixes. Update with `npm install -g apontiq@latest`.

## The tokens Apontiq uses

| Token | What for | Where it must never reach |
|---|---|---|
| GitHub token: `GH_TOKEN`, `GITHUB_TOKEN` or the `gh` login | Read PRs and threads; publish the commit status (`status --post`) and reply to threads (`reply`) | The classifier (`claude -p`, `codex exec`), the `--run` agent, the cache and the logs |
| The Claude Code or Codex subscription login; in the Action, the `CLAUDE_CODE_OAUTH_TOKEN` secret | Classify threads and run the `--run` agent through the subscription | The repository, the cache and the logs |
| `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `CODEX_API_KEY` | Nothing: Apontiq does not use API keys | They are removed from the environment of model and agent processes, so that nothing is billed as API usage |

Review comment text is written by anyone who comments on the PR, and it reaches the model and the agent. That is why the CLI:

- removes the GitHub tokens (`GH_TOKEN`, `GITHUB_TOKEN`, `GH_ENTERPRISE_TOKEN`, `GITHUB_ENTERPRISE_TOKEN`) from the environment of every model or agent process;
- runs the classifier isolated (`claude -p --safe-mode --tools ""`, `codex exec --sandbox read-only`), from a temporary directory;
- runs the `--run` agent without network access and without a GitHub token, so it does not push or talk to GitHub ([ADR-0006](docs/adr/0006-run-so-edita.md)). Its environment comes from an allowlist ([ADR-0013](docs/adr/0013-agente-do-run-so-com-lista-do-que-passa.md)), so the shell's other credentials, such as `NPM_TOKEN`, do not reach it, and Codex, which runs commands, gets no login token. Claude Code only reads and edits files, with no terminal; Codex, on the other hand, runs local commands, under a permission profile that reads and writes the repository, reads only the system minimum and never the home folder (`~/.npmrc`, `~/.aws`, `~/.ssh`), with the network off ([ADR-0015](docs/adr/0015-codex-do-run-so-le-a-arvore-de-trabalho.md)). The brief forbids commit and push, and the CLI warns when the agent touches paths that run code (`.git/`, `.github/`, `.husky/`, `.claude/`, `.codex/`, `package.json`, lockfiles). The warning compares, before and after, the `git status`, the git-ignored files in those folders (such as `.claude/settings.local.json`), the local git configuration together with the files it includes (`include.path`), and the hooks (`.git/hooks/` or the `core.hooksPath` folder from before the run; if the agent changes that setting, the warning lists `.git/config`, and the new folder has to be checked by hand). It does not see changes in the rest of `.git/`, such as `.git/info/` and a worktree's own configuration (`config.worktree`), in an ignored file outside `.github/`, `.husky/`, `.claude/` and `.codex/` (an ignored `package.json`, for example), or inside a repository nested in the clone, such as a worktree in `.claude/worktrees/`;
- in the GitHub Action, reads `.apontiq.json` from the base branch, never from the PR's code, and does not run on `pull_request_target`.

## What counts as a vulnerability

- A GitHub or subscription token that reaches the model, the agent, the cache in `~/.cache/apontiq` or a log.
- A review comment that makes the classifier run a command or write a file, or that takes the `--run` agent out of the isolation described above: Claude Code running a command, or either of the two reaching the network or GitHub, pushing, or writing outside the repository (and, for Codex, outside the temporary directories).
- A PR (including one from a fork) that makes the Action publish with the workflow token, read the subscription secret or change the team's configuration.
- Review data written inside the analyzed repository without `init` or `--run`.

A wrong theme from the classification, or a finding closed in the wrong state, is a bug, not a vulnerability: open an [issue](https://github.com/douglaskurotaki/apontiq/issues/new/choose).

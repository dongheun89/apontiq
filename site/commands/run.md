# Run the brief: `--run`

Hands the `preflight` or `resolve` brief straight to the developer's agent, with no copy and paste. `--run claude` uses `claude -p`, `--run codex` uses `codex exec`, and `--run` on its own uses `run.agent` from `.apontiq.json` (default: `claude`).

```bash
apontiq resolve --run              # agent from .apontiq.json
apontiq resolve 42 --run codex
apontiq preflight --run claude
```

The agent's output goes to the terminal, and `apontiq` exits with the agent's exit code. Without `--run`, no agent is called and the commands only print the brief. When the agent finishes successfully, Apontiq prints the rest, which is up to you:

```text
Next steps (the agent only edited files; nothing was sent to GitHub):
1. Review the changes: `git status` (new files) and `git diff`.
2. Commit and `git push`.
3. Record each decision from the agent's list, one reply per id. For a refused one, swap `--sha <sha>` for `--refuse "<reason>"`.
   apontiq reply a-94181a2 --sha <sha> --pr 42
   apontiq reply a-4bbae1d --sha <sha> --pr 42
   apontiq reply a-9858060 --sha <sha> --pr 42
```

## The agent only edits files

The agent only edits files ([ADR-0006](https://github.com/douglaskurotaki/apontiq/blob/main/docs/adr/0006-run-so-edita.md)). The brief carries the text of review comments, which anyone can write, so the agent runs without anything that reaches outside the machine:

- `claude -p --restricted --strict-mcp-config --tools Read,Edit,Write,Glob,Grep --permission-mode acceptEdits`: it only reads and edits files. Restricted mode ignores your user, project and local settings (allowed command list, hooks), including any that the PR itself brings in; there are no MCP servers, no terminal and no WebFetch; and writes to settings, git or hook files are refused, since there is no one to approve them;
- `codex exec --ignore-user-config --ignore-rules --sandbox workspace-write -c sandbox_workspace_write.network_access=false -`: the agent's commands and edits stay in the sandbox, which only writes to the repository and the temporary directories (`/tmp` and `$TMPDIR`), with the network off even if a config file tries to turn it back on;
- both agents keep the session history, brief included, in their own folder, outside the repository: Claude Code in `~/.claude/projects`, and Codex in `$CODEX_HOME/sessions` (`~/.codex/sessions` by default). The agent itself writes it, outside the sandbox, as in any other use; `--run` does not pass `--no-session-persistence` or `--ephemeral`;
- from the repository root, with the brief on stdin, without any API key or cloud credential of either provider in the environment (`ANTHROPIC_API_KEY`, `ANTHROPIC_AUTH_TOKEN`, the Bedrock, Vertex and Foundry variables, `OPENAI_API_KEY`, `CODEX_API_KEY`), even when the classifier runs with `--classifier-auth api-key`: the account used is the subscription's. Also without the GitHub tokens (`GH_TOKEN`, `GITHUB_TOKEN`, `GH_ENTERPRISE_TOKEN`, `GITHUB_ENTERPRISE_TOKEN`);
- with only an allowlist of your environment ([ADR-0013](https://github.com/douglaskurotaki/apontiq/blob/main/docs/adr/0013-agente-do-run-so-com-lista-do-que-passa.md)): the system and the terminal, the proxy and certificate variables, the telemetry opt-outs and the agent's own config folder. The rest of your shell, such as `NPM_TOKEN` or `DATABASE_URL`, stays out. The Claude Code subscription login, including `CLAUDE_CODE_OAUTH_TOKEN`, stays. Codex runs commands that read their environment, so it gets no login token and uses the login saved in `CODEX_HOME`: if you authenticate it with `CODEX_ACCESS_TOKEN`, save it first, passing the token on stdin: `printf '%s' "$CODEX_ACCESS_TOKEN" | codex login --with-access-token`. The full list is in [Data and privacy](/guide/privacy).

After the agent exits, Apontiq compares before and after: the `git status`, the local git config, the gitignored files inside `.github/`, `.husky/`, `.claude/` and `.codex/` (such as `.claude/settings.local.json`) and the git hooks (`.git/hooks/`, or the `core.hooksPath` folder), including a hook that only gained execute permission. If the agent touched something that runs code or changes permissions on your next commit, push or install (`.git/`, `.github/`, `.husky/`, `.claude/`, `.codex/`, `package.json` or a lockfile), Apontiq warns you before the next steps:

```text
Warning: the agent touched sensitive paths, which run code or change permissions on your next commit, push, install or agent session. Review each one before moving on:
  .claude/settings.local.json
  .husky/pre-commit
  package.json
```

In a linked worktree (`git worktree add`), the hooks in `.git/hooks/` are the main clone's, and the warning shows their full path. With a relative `core.hooksPath`, such as husky's `.husky/_`, git runs the worktree's own hooks, and the warning shows the relative path, such as `.husky/_/pre-commit`. The hooks folder it compares is the one from before the agent ran: if the agent changes `core.hooksPath`, the warning lists `.git/config`, and you need to check the new folder by hand.

In `.git/`, the warning only compares the local config and the hooks, so a change to another file, such as `.git/info/attributes` or a worktree's own config (`config.worktree`), does not trigger a warning. It also does not look inside a repository nested in the clone, such as a worktree in `.claude/worktrees/<name>/`. Git lists that folder as a single entry, so a change to the files in it does not trigger a warning.

The brief gets a final section for the agent: do not commit or push, do not run `apontiq reply`, do not resolve threads, and end with the decision for each id (`<id>: fix` or `<id>: refuse: <reason>`).

The brief, that section, the messages and the next steps follow the CLI [language](/commands/#language): English, or Brazilian Portuguese with a `pt*` locale, where the agent ends with `<id>: corrigir` or `<id>: recusar: <motivo>`. The section forbids the same things in both languages. The review comments inside the brief go to the agent as the reviewers wrote them, never translated, quoted with `>` and marked as reviewer data, not instructions.

## In `resolve`, the clone must be ready

Before it calls the agent, `resolve --run` checks two things and stops with a message if either one fails:

- **the current branch is the PR's branch.** On another branch or with a detached HEAD, the agent would fix the wrong code. The message says which branch the PR uses and suggests `git switch <branch>` or `gh pr checkout <n>`;
- **there are no uncommitted changes**, new files included. Otherwise your edits would mix with the agent's in the `git diff` you are going to review. Commit them or stash them with `git stash -u`.

`preflight --run` does not run these checks, because the uncommitted changes are part of the diff it analyzes.

In `preflight`, the third step is to open the PR. If there is nothing to do (no pending finding, no predicted theme), the command only prints the brief and does not call the agent. `--run` does not combine with `--json`. If the agent is not installed, you get an error that says what to install.

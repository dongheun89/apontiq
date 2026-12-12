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
- `codex exec --ignore-user-config --ignore-rules -c 'approval_policy="never"' -c 'default_permissions="apontiq"' -c 'permissions.apontiq.filesystem={":minimal"="read",":workspace_roots"={"."="write"},"/tmp"="deny","/var/tmp"="deny"}' -c 'permissions.apontiq.network.enabled=false' -`: the agent's commands and edits run under a Codex permission profile ([ADR-0015](https://github.com/douglaskurotaki/apontiq/blob/main/docs/adr/0015-codex-do-run-so-le-a-arvore-de-trabalho.md)). They read and write the repository and read only the system minimum. They never reach your home folder (`~/.npmrc`, `~/.aws`, `~/.ssh`, `~/.codex/auth.json`) or the system temp folders (`/tmp`, `/var/tmp` and your `$TMPDIR`) outside the repository: a repository inside `/tmp`, or a `TMPDIR` inside the repository, stays readable and writable, since the working tree entry wins over the denial. The network stays off. With `approval_policy="never"`, Codex never asks for an approval, which `codex exec` could not show anyway: the commands still run inside the profile, and a request to run one outside it is refused. Up to 0.173.x, `codex exec` already ran this way. From 0.174.0 on, it follows the configured policy, whose default asks a person, and without this setting it would open with a warning about human approval. Managed Codex requirements from your organization or machine, such as `/etc/codex/requirements.toml` or an MDM profile, still apply, since `--ignore-user-config` skips only your own config. If they do not allow `never`, Codex falls back to an allowed policy, such as `on-request`: the sandbox stays the same and `codex exec` still refuses every approval request, but the warning comes back. Codex itself still reads its login and signs in with your subscription. Apontiq calls Codex by the real path of the binary on your `PATH`, because inside the sandbox Codex can only read the path it was called by, and a symlink such as Homebrew's points outside the profile. Inside the sandbox, the agent does not run `git` or tools outside the system minimum, such as Homebrew's or nvm's, and has no temp folder outside the repository: a zsh here-document (`<<`) fails, since zsh writes it to `/tmp`, and so does `mktemp`, unless your `TMPDIR` is inside the repository. On Windows, which has neither folder, the profile goes without the `/tmp` and `/var/tmp` entries. The protection covers your home folder, not credentials inside the working tree: if the repository itself holds one, such as a repository at `~/.codex` with its `auth.json`, the agent reads it. You review the diff afterwards, as with Claude;
- both agents keep the session history, brief included, in their own folder, outside the repository: Claude Code in `~/.claude/projects`, and Codex in `$CODEX_HOME/sessions` (`~/.codex/sessions` by default). The agent itself writes it, outside the sandbox, as in any other use; `--run` does not pass `--no-session-persistence` or `--ephemeral`;
- from the repository root, with the brief on stdin, without any API key or cloud credential of either provider in the environment (`ANTHROPIC_API_KEY`, `ANTHROPIC_AUTH_TOKEN`, the Bedrock, Vertex and Foundry variables, `OPENAI_API_KEY`, `CODEX_API_KEY`), even when the classifier runs with `--classifier-auth api-key`: the account used is the subscription's. Also without the GitHub tokens (`GH_TOKEN`, `GITHUB_TOKEN`, `GH_ENTERPRISE_TOKEN`, `GITHUB_ENTERPRISE_TOKEN`);
- with only an allowlist of your environment ([ADR-0013](https://github.com/douglaskurotaki/apontiq/blob/main/docs/adr/0013-agente-do-run-so-com-lista-do-que-passa.md)): the system and the terminal, the proxy and certificate variables, the telemetry opt-outs and the agent's own config folder. The rest of your shell, such as `NPM_TOKEN` or `DATABASE_URL`, stays out. The Claude Code subscription login, including `CLAUDE_CODE_OAUTH_TOKEN`, stays. Codex runs commands that read their environment, so it gets no login token and uses the login saved in `CODEX_HOME`: if you authenticate it with `CODEX_ACCESS_TOKEN`, save it first, passing the token on stdin: `printf '%s' "$CODEX_ACCESS_TOKEN" | codex login --with-access-token`. The full list is in [Data and privacy](/guide/privacy).

`--run codex` needs Codex 0.156.0 or newer, the first version in which the `deny` entries close `/tmp` and `/var/tmp`. On macOS, the profile alone was checked with `codex sandbox` on Codex 0.131.0, 0.132.0, 0.133.0, 0.155.1, 0.156.0 and 0.177.1. A real `resolve --run codex` ran only with Codex 0.177.1: the agent edited the tree, and its commands ran. Apontiq does not check the version. From 0.133.0 to 0.155.x, Codex accepts the profile, but on macOS the system minimum still lets the agent read and write both folders, so a secret left in a temporary file there, or a home folder inside `/tmp`, could be copied into the tree. Before 0.133.0, Codex does not know `deny`: it refuses the profile with a config error (`data did not match any variant of untagged enum FilesystemPermissionToml`), and the agent does not start.

Both agents get the whole working tree, so `--run` stops before calling the agent when the repository root is your home folder or holds it, as in a dotfiles repository. Comparing real paths, a symlink to the home folder counts too:

```text
apontiq: The repository root, /Users/ana, is your home folder or holds it. --run hands the agent the whole working tree, which would include ~/.npmrc, ~/.ssh and your other credentials. Run it from a repository in a folder of its own.
```

`--run` also stops when your `PATH` has an empty or relative entry, such as `.` or a `:` at either end: the agent starts from the repository root, where that entry would run a `claude` or `codex` that the PR put in the tree. And the agent never comes from the working tree: Apontiq skips every `PATH` entry that is the repository root or a folder inside it, such as the `node_modules/.bin` that `npm run` adds, comparing real paths, so a symlink into the tree counts too. The agent gets your `PATH` without those entries.

On Windows, a program called by name is looked up in the current folder before the `PATH`, and the `PATH` often ends with `;`, so `--run` runs no such check there. Instead, Apontiq looks for the agent itself, only in the absolute entries of your `PATH` outside the repository (such as `C:\Users\ana\.local\bin`), comparing paths in any case, with the `PATHEXT` extensions that start a program (`.com`, `.exe`, `.bat` and `.cmd`), and calls it by that full path. A `claude.exe` or `claude.cmd` that the PR put anywhere in the working tree, or in a folder of a relative entry, never runs. A native install, such as `claude.exe`, is called directly. An npm install, such as `claude.cmd`, goes through `cmd.exe`, which Windows requires for a `.cmd`, with the same fixed arguments; the brief still goes on stdin. A `.cmd` or `.bat` with a `%` in its path stops `--run` with a message, since `cmd.exe` would expand that `%` even inside quotes. So does a `.cmd` or `.bat` when the repository root is a network (UNC) path, such as `\\server\share\api`: `cmd.exe` cannot start in a UNC folder and would run the agent in the Windows folder. A native `.exe` runs there as usual. The agent gets your `PATH` with only its absolute entries outside the repository and `NoDefaultCurrentDirectoryInExePath` set, so neither `cmd.exe`, when the npm `.cmd` looks for `node`, nor the agent's own commands search the repository root. When none of those entries has the agent:

```text
apontiq: `claude` is not on the PATH. Install Claude Code and run `claude` once to sign in with your account.
```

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

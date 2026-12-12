# Data and privacy

What a team needs to know before running Apontiq on a company repository. There is no Apontiq server: everything runs on the user's machine (or on the [GitHub Action](/github-action) runner), with that person's accounts and subscriptions ([ADR-0009](https://github.com/douglaskurotaki/apontiq/blob/main/docs/adr/0009-sem-servidor-por-enquanto.md)).

## What goes to the model

Classification runs in the dev's Claude Code (`claude -p`), or in Codex (`codex exec`) with `--classifier codex`. The text goes to Anthropic or to OpenAI, as with any use of these tools. **For company repositories, check first whether this is allowed.**

| Command | What the model receives |
|---|---|
| `scan`, `status`, `resolve` | Per thread: the file path, the commenter's role (PR author, peer or bot, without the login), the opening comment (up to 1,500 characters), the 3 most recent replies and, if none of them is a person's, the most recent person's reply (up to 500 each), already through the [text cleanup](/guide/how-it-works#comment-text) |
| `scan` inside a clone | Also the team rules: the text of each rule (up to 600 characters) and its source file |
| `--no-classify` | Nothing to classify. With `--run`, the brief still goes to the agent ([`--run`](/commands/run)) |
| `preflight`, `reply`, `init` | Nothing: they do not call a model |
| `preflight --run`, `resolve --run` | The brief goes to the developer's agent, which runs in the repository and reads the files in order to edit them ([`--run`](/commands/run)) |

The classifier does not receive the repository's files or the diff. A code snippet written in the comment itself, such as a `suggestion` block outside `<details>`, goes along with the text. Running again only sends the classifier what is not in the cache yet: new threads, threads that gained or lost replies, and new team rules. A thread that both bots and people replied to, classified before the verdict over people's replies alone existed, goes once more in the next `scan`. A thread where a person replied but the 3 most recent replies are all bots', classified before the person's reply went along, goes once more in the next `scan` or `status`. The `scan` command's `--reclassify` and a taxonomy version change send again what had already been classified.

**By default, the account used is the subscription.** Apontiq removes from the environment of each call the variables that make either CLI bill an API or cloud account, so nothing is billed as API or cloud usage: for Claude, `ANTHROPIC_API_KEY`, `ANTHROPIC_AUTH_TOKEN`, the Bedrock, Vertex and Foundry variables (`CLAUDE_CODE_USE_BEDROCK`, `CLAUDE_CODE_USE_VERTEX`, `CLAUDE_CODE_USE_FOUNDRY` and the credentials, region and project they use), the Claude Platform on AWS and Claude Models on Google Cloud (Anthropic managed) variables (`CLAUDE_CODE_USE_ANTHROPIC_AWS`, `CLAUDE_CODE_USE_ANTHROPIC_GOOGLE_CLOUD` and the API key, workspace, project and location they use: `ANTHROPIC_AWS_API_KEY`, `ANTHROPIC_AWS_WORKSPACE_ID`, `ANTHROPIC_GOOGLE_CLOUD_PROJECT`, `GOOGLE_CLOUD_PROJECT`, `ANTHROPIC_GOOGLE_CLOUD_WORKSPACE_ID` and `ANTHROPIC_GOOGLE_CLOUD_LOCATION`, besides the AWS and Google credentials, the same as Bedrock's and Vertex's) and the Anthropic profile and federation variables (`ANTHROPIC_PROFILE`, `ANTHROPIC_FEDERATION_RULE_ID`, `ANTHROPIC_ORGANIZATION_ID` and the profile directory, identity token, service account and workspace they use: `ANTHROPIC_CONFIG_DIR`, `ANTHROPIC_IDENTITY_TOKEN_FILE`, `ANTHROPIC_IDENTITY_TOKEN`, `ANTHROPIC_SERVICE_ACCOUNT_ID` and `ANTHROPIC_WORKSPACE_ID`); for Codex, `OPENAI_API_KEY`, `CODEX_API_KEY` and the workload identity variables (`OPENAI_FEDERATION_RULE_ID` and `OPENAI_IDENTITY_TOKEN_FILE`). The subscription login (including `CLAUDE_CODE_OAUTH_TOKEN`) stays. Claude Code also gets `ANTHROPIC_CONFIG_DIR` pointing at an empty folder created for the run in the system's temporary folder, under a random name and readable only by your user, and deleted when the call ends. So an active federation profile saved in `~/.config/anthropic` does not come before the subscription either. To bill an API key instead, see [Classifying with an API key](#api-key-mode).

**No model or agent receives the GitHub token.** `GH_TOKEN`, `GITHUB_TOKEN`, `GH_ENTERPRISE_TOKEN` and `GITHUB_ENTERPRISE_TOKEN` are removed from the environment of the classifiers and of the `--run` agent: comment text reaches the model, and it cannot use the token to reach GitHub.

**The `--run` agent gets only an allowlist of your environment** ([ADR-0013](https://github.com/douglaskurotaki/apontiq/blob/main/docs/adr/0013-agente-do-run-so-com-lista-do-que-passa.md)), not a copy of your shell's. Anything off the list, such as `NPM_TOKEN`, `DATABASE_URL` or a cloud provider's credentials, stays out. Names match in any case, so `https_proxy` and Windows' `Path` also pass. The GitHub tokens and the API credentials above never pass, even if someone adds them to the list.

| Agent | What passes |
|---|---|
| Both | `PATH`, `HOME`, `USER`, `LOGNAME`, `SHELL`, `TMPDIR`, `TMP`, `TEMP`, `TERM`, `COLORTERM`, `NO_COLOR`, `FORCE_COLOR`, `TZ`, `LANG` and every `LC_*`; `XDG_CONFIG_HOME`, `XDG_DATA_HOME`, `XDG_CACHE_HOME`, `XDG_STATE_HOME` and `XDG_RUNTIME_DIR`; `HTTP_PROXY`, `HTTPS_PROXY`, `NO_PROXY`, `NODE_EXTRA_CA_CERTS`, `SSL_CERT_FILE` and `SSL_CERT_DIR`; `DO_NOT_TRACK`; on Windows, `SYSTEMROOT`, `APPDATA`, `LOCALAPPDATA`, `USERPROFILE`, `COMSPEC` and `PATHEXT`, plus `NoDefaultCurrentDirectoryInExePath`, set by Apontiq, with `PATH` cut to its absolute entries ([`--run`](/commands/run)) |
| Claude Code | `CLAUDE_CONFIG_DIR` and `CLAUDE_CODE_OAUTH_TOKEN`; `ANTHROPIC_CONFIG_DIR`, set by Apontiq to an empty folder created for the run, as above; the [corporate network](https://code.claude.com/docs/en/network-config) ones, `CLAUDE_CODE_CERT_STORE`, `CLAUDE_CODE_CLIENT_CERT`, `CLAUDE_CODE_CLIENT_KEY` and `CLAUDE_CODE_CLIENT_KEY_PASSPHRASE`; `DISABLE_TELEMETRY`, `DISABLE_ERROR_REPORTING` and `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC` |
| Codex | `CODEX_HOME`, `CODEX_CA_CERTIFICATE` and `ALL_PROXY` |

Codex runs commands that can read their environment, so it gets no login token: it uses the login saved in `CODEX_HOME`. If you authenticate Codex with `CODEX_ACCESS_TOKEN`, save it first, passing the token on stdin: `printf '%s' "$CODEX_ACCESS_TOKEN" | codex login --with-access-token`. The list covers the environment. For files, Codex's commands read only the repository and the system minimum, never your home folder (`~/.npmrc`, `~/.aws`, `~/.ssh`) or the system temp folders (`/tmp`, `/var/tmp`, `$TMPDIR`) outside the repository, with Codex 0.156.0 or newer: see [`--run`](/commands/run).

**Each call runs in isolation.**

- `claude -p` uses `--safe-mode` (no CLAUDE.md, skills, hooks or MCP) and `--tools ""`, from a temporary directory.
- `codex exec` uses `--sandbox read-only`, `-c 'approval_policy="never"'`, `--ephemeral`, `--ignore-user-config` and `--ignore-rules`, from a temporary directory. With `never`, Codex does not ask for approval and refuses any request to leave the sandbox.
- `--run` is the only call that runs in the repository, and that is why it only edits files: no commit, push or GitHub access ([ADR-0006](https://github.com/douglaskurotaki/apontiq/blob/main/docs/adr/0006-run-so-edita.md)).

## Classifying with an API key {#api-key-mode}

When the subscription is not an option (a team that pays through the Claude Console, Amazon Bedrock, Claude Platform on AWS, Google Vertex AI, Claude Models on Google Cloud or Microsoft Foundry, or a shared CI secret), ask for it explicitly with `"classifier": { "auth": "api-key" }` in `.apontiq.json` or `--classifier-auth api-key` on `scan`, `status` and `resolve`. The flag takes precedence over the file both ways, and `--classifier-auth subscription` goes back to the subscription ([ADR-0010](https://github.com/douglaskurotaki/apontiq/blob/main/docs/adr/0010-chave-de-api-por-opcao.md)).

```bash
export ANTHROPIC_API_KEY=...          # or CLAUDE_CODE_USE_BEDROCK=1 with your AWS credentials
apontiq scan --classifier-auth api-key
```

- Only the classifier keeps a credential, and only its own provider's: `ANTHROPIC_API_KEY`, `ANTHROPIC_AUTH_TOKEN`, the Bedrock, Vertex, Foundry, Claude Platform on AWS and Claude Models on Google Cloud variables and the Anthropic profile and federation variables for Claude; `CODEX_API_KEY`, `OPENAI_API_KEY` and the workload identity variables for Codex. The call is billed to that key or account. `codex exec` only reads `CODEX_API_KEY`, so with `OPENAI_API_KEY` alone Apontiq hands it over under that name.
- A profile named in `ANTHROPIC_PROFILE`, or `ANTHROPIC_FEDERATION_RULE_ID` together with `ANTHROPIC_ORGANIZATION_ID`, counts as Claude's credential; for Codex, `OPENAI_FEDERATION_RULE_ID` together with `OPENAI_IDENTITY_TOKEN_FILE`.
- The classifier loses its provider's subscription token (`CLAUDE_CODE_OAUTH_TOKEN` for Claude, `CODEX_ACCESS_TOKEN` for Codex), so the call is never billed to the subscription. Claude Code would pick that token over a profile or federation.
- The `--run` agent never gets a key, in any mode: it runs on the subscription login.
- The GitHub tokens stay out, and the call keeps the same flags and the same isolation as above. `--bare` is never passed.
- Without any way to authenticate in the environment (a key, a profile, federation or a cloud provider switch turned on), the command stops before reading GitHub or calling the model. This check only sees that a route is configured: whether its credential works, Claude Code or Codex finds out on the first batch. Without any route, the message is:

```text
apontiq: Classifying with an API key found no credential in the environment: set `ANTHROPIC_API_KEY` (or `CLAUDE_CODE_USE_BEDROCK`, `CLAUDE_CODE_USE_VERTEX` or `CLAUDE_CODE_USE_FOUNDRY` with the cloud credentials), or use `--classifier-auth subscription` to classify on the subscription.
```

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
| `classifications.json` | Theme and verdicts of each thread (over every reply, and over people's replies alone), with the classifier, the taxonomy version, the fingerprint of the replies and the version of the rule that picks the replies sent |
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

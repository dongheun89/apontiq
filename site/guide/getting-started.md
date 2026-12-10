# Getting started

From zero to your first PR with every finding decided.

## Requirements

- Node 24 or newer.
- Access to the repository on GitHub: a [`gh`](https://cli.github.com) login or `GH_TOKEN`/`GITHUB_TOKEN`. Read access is enough for `scan`, `preflight` and `status`. `reply` and `status --post` write to the PR, so the token also needs write access to pull requests (`reply`) and to commit statuses (`status --post`).
- To classify: [Claude Code](https://claude.com/claude-code) logged in with your account (the default, `claude -p`, Pro or Max subscription) or [Codex CLI](https://github.com/openai/codex) logged in with ChatGPT (`--classifier codex`, `codex exec`). Either way, it uses your subscription, not API credits, unless you ask for an [API key](/guide/privacy#api-key-mode) with `--classifier-auth api-key` or `"auth": "api-key"` under `classifier` in `.apontiq.json`.
- `git`: `preflight`, `init` and the team rules read the local clone.

## Installation

```bash
npm install -g apontiq
apontiq --version
```

To try it without installing, use `npx` (Node 24 is still required):

```bash
npx apontiq@latest scan --no-classify
```

The package has no runtime dependencies and ships only the build (`dist/`), `package.json`, the README and the license. Changes are listed in [`CHANGELOG.md`](https://github.com/douglaskurotaki/apontiq/blob/main/CHANGELOG.md). License: [MIT](https://github.com/douglaskurotaki/apontiq/blob/main/LICENSE).

**From source.**

```bash
git clone https://github.com/douglaskurotaki/apontiq.git
cd apontiq
npm ci
npm run build
npm link            # makes the `apontiq` command available
```

Without a build, straight from the source: `npm run dev -- scan --repo dono/nome`.

## Get started in 5 minutes

**1. See your repository's diagnosis.** It reads the PRs merged in the last 6 months and classifies the review threads with your subscription.

```bash
cd ~/codigo/meu-repo
apontiq scan --model haiku --out diagnostico.md
```

With Codex instead of Claude Code, switch the classifier and drop `--model haiku`, which is a Claude model: `apontiq scan --classifier codex --out diagnostico.md`.

The report is still in Brazilian Portuguese, like most of the CLI output for now; the [output glossary](/commands/#output-glossary) maps the terms you will see.

**2. Prepare the repository for agents.** It creates `.apontiq.json`, the Claude Code skill and a block in AGENTS.md. Commit all three.

```bash
apontiq init --dry-run      # shows what it will create
apontiq init
# with Codex: set "classifier": { "provider": "codex" } in .apontiq.json now
git add .apontiq.json .claude/skills/apontiq AGENTS.md
git commit -m "Prepara o repositório para o Apontiq"
```

With Codex, edit `.apontiq.json` before `git add`, as the comment says, so the setting goes into the commit for every clone. `--classifier` only applies to the command it is passed to; without it, `status` and `resolve` use the provider in `.apontiq.json`, which is Claude Code unless the file says otherwise ([Configuration](/guide/configuration)).

**3. Close the loop on a PR.**

```bash
apontiq preflight                     # before opening the PR: the predicted review for the diff
gh pr create                          # open the PR and wait for the review
apontiq status                        # findings of the current branch's PR, pending first
apontiq resolve                       # brief with the pending findings, for your agent
# fix, commit and push
apontiq reply a-94181a2 --sha 3f9c2ab                   # records the fix in the thread
apontiq reply a-b252de6 --refuse "fora do escopo"       # or the refusal, with a reason
apontiq status --post                 # publishes the apontiq/fechamento (closure) commit status
```

With the skill from `init`, Claude Code runs `preflight`, `resolve` and `reply` on its own. In a repository with few merged PRs, `preflight` says there is no history to predict themes from yet; everything else works the same.

**4. Optional: the Action.** To publish `apontiq/fechamento` on every PR without running anything on your machine, copy the workflow from the [GitHub Action](/github-action) page.

## Next steps

- [How it works](/guide/how-it-works): the loop, the states of a finding and what counts as severe.
- [Commands](/commands/): the reference for each command, with options and output examples.
- [Data and privacy](/guide/privacy): what goes to the model, what stays in the cache and on whose behalf the CLI publishes to GitHub.

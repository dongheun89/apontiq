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

Without a build, straight from the source: `npm run dev -- scan --repo owner/name`.

## Get started in 5 minutes

**1. See your repository's diagnosis.** It reads the PRs merged in the last 6 months and classifies the review threads with your subscription.

```bash
cd ~/code/my-repo
apontiq scan --model haiku --out diagnosis.md
```

With Codex instead of Claude Code, switch the classifier and drop `--model haiku`, which is a Claude model: `apontiq scan --classifier codex --out diagnosis.md`.

The report follows the CLI [language](/commands/#language): English, or Brazilian Portuguese with a `pt*` locale.

**2. Prepare the repository for agents.** It creates `.apontiq.json`, the Claude Code skill and a block in AGENTS.md. Commit all three.

```bash
apontiq init --dry-run      # shows what it will create
apontiq init
# with Codex: set "classifier": { "provider": "codex" } in .apontiq.json now
git add .apontiq.json .claude/skills/apontiq AGENTS.md
git commit -m "Prepare the repository for Apontiq"
```

With Codex, edit `.apontiq.json` before `git add`, as the comment says, so the setting goes into the commit for every clone. `--classifier` only applies to the command it is passed to; without it, `status` and `resolve` use the provider in `.apontiq.json`, which is Claude Code unless the file says otherwise ([Configuration](/guide/configuration)).

**Or the skill as a Claude Code plugin.** If you only use Claude Code, the plugin replaces `init` for the skill. Install it for the repository (project scope), from the repository root:

```bash
claude plugin marketplace add douglaskurotaki/apontiq --scope project
claude plugin install apontiq@apontiq --scope project
git add .claude/settings.json
git commit -m "Enable the Apontiq plugin"
```

Both commands write to the repository's `.claude/settings.json`: the first declares the marketplace, the second enables the plugin. Once the file is committed, the skill applies only to this repository, and each teammate runs the same `claude plugin install` once in their own clone. In a Claude Code session, `/plugin install apontiq` opens the plugin's details, where you can choose the same scope.

To have the skill in every repository you open, install it for yourself (user scope) in a Claude Code session. The skill then also shows up in repositories that don't use Apontiq:

```
/plugin marketplace add douglaskurotaki/apontiq
/plugin install apontiq@apontiq
```

The plugin brings only the skill, in English: the same text that `init` writes with the CLI in English. Without `init`, the CLI uses the [configuration](/guide/configuration) defaults, and Codex and other agents go without the AGENTS.md block. Keep either the plugin or the skill from `init`, not both, or Claude Code loads the same instructions twice. To get a newer skill: `/plugin marketplace update apontiq`.

**3. Close the loop on a PR.**

```bash
apontiq preflight                     # before opening the PR: the predicted review for the diff
gh pr create                          # open the PR and wait for the review
apontiq status                        # findings of the current branch's PR, pending first
apontiq resolve                       # brief with the pending findings, for your agent
# fix, commit and push
apontiq reply a-94181a2 --sha 3f9c2ab                   # records the fix in the thread
apontiq reply a-b252de6 --refuse "out of scope"         # or the refusal, with a reason
apontiq status --post                 # publishes the apontiq/fechamento (closure) commit status
```

With the skill, from `init` or from the plugin, Claude Code runs `preflight`, `resolve` and `reply` on its own. In a repository with few merged PRs, `preflight` says there is no history to predict themes from yet; everything else works the same.

**4. Optional: the Action.** To publish `apontiq/fechamento` on every PR without running anything on your machine, copy the workflow from the [GitHub Action](/github-action) page.

## Next steps

- [How it works](/guide/how-it-works): the loop, the states of a finding and what counts as severe.
- [Commands](/commands/): the reference for each command, with options and output examples.
- [Data and privacy](/guide/privacy): what goes to the model, what stays in the cache and on whose behalf the CLI publishes to GitHub.

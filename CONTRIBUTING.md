# Contributing to Apontiq

Thanks for your interest. Apontiq is a CLI in Node 24 + TypeScript with no runtime dependencies. The CLI speaks English, or Brazilian Portuguese with a `pt*` locale ([ADR-0011](docs/adr/0011-idioma-da-cli.md)). The documentation is in English, with a pt-BR version of the README and of the site. Identifiers in the code are in English.

You can write issues and pull requests in English or Portuguese.

Before you change behavior, open an [issue](https://github.com/douglaskurotaki/apontiq/issues/new/choose) or comment on an existing one: the [Roadmap](https://apontiq.com/roadmap) lists what is already planned. Fixes to text, to documentation or to a small bug can go straight to a PR. Vulnerabilities do not go through issues: see [SECURITY.md](SECURITY.md).

For a first contribution, start with the issues labeled [`good first issue`](https://github.com/douglaskurotaki/apontiq/issues?q=is%3Aopen+label%3A%22good+first+issue%22) and [`help wanted`](https://github.com/douglaskurotaki/apontiq/issues?q=is%3Aopen+label%3A%22help+wanted%22). Questions, ideas and the way you use Apontiq go to [Discussions](https://github.com/douglaskurotaki/apontiq/discussions).

## Running locally

You need Node 24 or newer and `git`.

```bash
git clone https://github.com/douglaskurotaki/apontiq.git
cd apontiq
npm ci
npm run dev -- --help                  # runs the CLI straight from src/, no build
npm run dev -- scan --repo dono/nome --no-classify
```

Node 24 runs the `.ts` files directly (type stripping); you only need the build to publish, for `npm link` and for the smoke test.

To run against a real repository without mixing it with your cache in `~/.cache/apontiq`, use a temporary cache, and use `--no-classify` when classification does not matter (without it, `scan` and `status` call `claude -p` through your subscription):

```bash
APONTIQ_CACHE_DIR="$(mktemp -d)" npm run dev -- status 42 --repo dono/nome --no-classify
```

## Tests and checks

```bash
npm test                 # node:test on test/**/*.test.ts
npm run typecheck        # tsc --noEmit on src/ and test/
npm run build            # generates dist/
npm run smoke            # packs, installs the tarball in a temporary project and runs the installed apontiq
npm pack --dry-run       # lists what goes to npm: only the build, package.json, the two READMEs and the license
```

A single file: `node --disable-warning=ExperimentalWarning --test test/closure.test.ts`.

New behavior comes with tests, and a bug fix comes with a test that fails without the fix.

CI runs typecheck, tests, build and smoke on every PR. No test calls the network, GitHub or a real model: the orchestration is tested with GraphQL and classifier fakes, and the fixtures use made-up data (`acme/api`). Data from real repositories (PRs, comments, reports) never goes into this repository, which is public.

## Code

The code rules, the safeguards of `--run` and of the classifiers, and the vocabulary are in [`AGENTS.md`](AGENTS.md), which applies to people and agents alike and which [`CLAUDE.md`](CLAUDE.md) imports. Per-area rules, skills and the Claude Code hook live in `.claude/`, and the project settings enable the [mattpocock-skills](https://github.com/mattpocock/skills) plugin. The settings only enable it: install it once with `claude plugin install mattpocock-skills@claude-plugins-official`, whose default user scope covers every worktree. Agents work one ticket per session, each in its own git worktree. The essentials:

- Only syntax that type stripping erases: no `enum`, `namespace` or parameter properties. Relative imports with the `.ts` extension, and `import type` for types.
- No runtime dependency without an ADR in `docs/adr/`.
- User-facing messages exist in English and in pt-BR, in the tables of `src/i18n/` (`en.ts` and `pt-br.ts`): a new message goes into both in the same PR. In pt-BR, use the terms in [`GLOSSARY.md`](GLOSSARY.md), such as *achado* (finding), *fechamento* (closure) and *grave* (severe). States and theme slugs are identifiers and stay in pt-BR in both languages.
- `--json` outputs only gain fields; renaming or removing a field bumps the `schemaVersion`.
- A technical decision that is hard to reverse becomes an ADR in `docs/adr/NNNN-slug.md`, numbered sequentially.

```
src/
  cli.ts, main.ts          entry point and command registration
  commands/                one module per command + context and shared helpers
  i18n/                    language from the environment and one message table per language
  config.ts, git.ts        .apontiq.json and git access
  child-env.ts             environment of child processes: classifiers without GitHub tokens or API keys, --run agent from an allowlist
  github/                  GraphQL (token, retry, rate limit), REST, merged PRs and their cache sync, open PR, origin remote
  classify/                prompt + schema, claude -p and codex exec adapters, factory, batches, classification cache
  domain/                  pure functions: taxonomy, closure, priors, predicted review, team rules
  rules/                   team rules from the local clone's git history
  report/                  aggregates and markdown for the report and the briefs
  agent/run.ts             --run: hands the brief to the agent, which only edits files
  init/templates.ts        what init writes into the repository
  action/                  the GitHub Action (status --post on every PR)
  store/cache.ts           per-repository cache outside the repo
test/                      one file per area, with GitHub and classifier fakes
site/                      documentation (VitePress), published on GitHub Pages
.claude-plugin/            Claude Code marketplace that lists the plugin below
plugins/apontiq/           Claude Code plugin with init's English skill, generated by node scripts/plugin-skill.ts
```

## Documentation

A behavior change updates both READMEs, `README.md` and `README.pt-BR.md` (if it touches the essentials), and the command's page in `site/`, in both languages: English at the root and pt-BR in `site/pt-BR/`. The site is published at <https://apontiq.com/> on every merge to `main`; to view it locally:

```bash
cd site
npm ci
npm run dev       # http://localhost:5173/
npm run build     # fails on a broken link between pages
```

The visual identity lives in `.github/assets/brand/` (see the [folder's README](.github/assets/brand/README.md)). The README GIF comes from `.github/assets/demo.tape`: `vhs .github/assets/demo.tape`, with made-up data and no network.

## Branch, commit and PR

- **Issue first.** Work is planned in issues: specs carry the `spec` label, and tickets are sub-issues.
- **Branch:** `<type>/<issue>-<slug>`, branched from `main`, with `feat`, `fix`, `docs`, `chore` or `refactor`. Examples: `feat/13-preflight`, `fix/77-reply-guard`.
- **Commits:** short messages in English, in the imperative mood, one change per commit. Example: `Add path priors to scan report`.
- **PR title:** `[#<issue>] <type>: <what changes, in English>`. Example: `[#77] fix: let reply record a decision on threads resolved or changed without one`.
- **PR description:** in pt-BR or English, starting with `Closes #<issue>` (or `Refs #<issue>` when the PR does not close the issue), with the sections Por que (Why), O que muda (What changes), Como revisar (How to review) and Verificação (Verification). The [template](.github/pull_request_template.md) has the checklist.
- PRs are squash-merged, with the PR number at the end of the title.

## Release

A version ships from a tag. The `.github/workflows/release.yml` workflow runs typecheck, tests, build and the package smoke test, publishes to npm and creates the GitHub release with the CHANGELOG section.

1. Set `version` in `package.json` (for example `0.2.0`).
2. In `CHANGELOG.md`, move what is under `[Não lançado]` (Unreleased) to a `## [0.2.0] - YYYY-MM-DD` section. Without that section the workflow fails.
3. Replace the tag in the Action examples (`douglaskurotaki/apontiq@v…`) in `README.md`, `README.pt-BR.md`, `site/github-action.md` and `site/pt-BR/github-action.md` with the new version. `test/action-docs.test.ts` fails until it matches `package.json`.
4. Commit, open the PR and, after the merge, create the tag: `git tag v0.2.0 && git push origin v0.2.0`. The tag must be `v` plus the version in `package.json`, or the workflow fails.
5. In a docs PR, replace the SHA in the "pin to a commit" example in `site/github-action.md` and `site/pt-BR/github-action.md` with the new tag's commit (`git rev-parse 'v0.2.0^{commit}'`), and the comment with the new version.

The `vX.Y.Z` tags are never moved or deleted: a repository ruleset blocks it, and releases are immutable. A wrong version is fixed with another version.

**Major tag `v1`.** It exists only from 1.0.0 on, so that anyone who uses `douglaskurotaki/apontiq` with `@v1` gets the compatible versions without changing the reference. In 0.x there is no major tag, because a minor version can still change behavior. After the workflow of each 1.x.y version finishes green, move `v1` to the same commit:

```bash
git fetch origin --tags
git tag -f v1 'v1.2.3^{commit}'
git push --force origin refs/tags/v1
```

`v1` does not trigger `release.yml`, whose trigger is `v*.*.*`, and it is outside the ruleset for version tags, so it can move. It has no Release of its own. An incompatible version (2.0.0) creates `v2`, and `v1` stays at the last 1.x.

**Publishing without a token.** npm accepts this repository's `release.yml` through GitHub's OIDC (trusted publishing): no token is stored in a secret, and every published version comes with a provenance attestation. The trust relationship is created once, by whoever maintains the package on npm, with 2FA enabled on the account and npm 11.15.0 or newer (Node 24.0 ships with 11.3):

```bash
npm install -g npm@11   # npm trust requires 11.15.0 or newer
npm trust github apontiq --file release.yml --repo douglaskurotaki/apontiq --allow-publish
```

It points to the file by name: renaming `release.yml` breaks publishing. A version that is already on npm is skipped with a warning, and the GitHub release is created anyway.

## Conduct

Everyone who participates follows the [Code of Conduct](CODE_OF_CONDUCT.md).

The code of Apontiq v1 (the viewer for pasted reviews) was removed from the repository and remains in the git history, up to commit `59a7a35`.

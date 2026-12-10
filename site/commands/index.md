# Commands

```bash
apontiq <command> [options]
apontiq <command> --help   # help for one command
apontiq --version
```

::: info
The CLI speaks English, or Brazilian Portuguese with a `pt*` locale (see [Language](#language)). The output samples in these docs are in English, except the ones that set the language to pt-BR. Identifiers, such as the states and theme slugs in `--json`, stay in Portuguese in both languages: the [glossary below](#output-glossary) translates them.
:::

| Command | When to use | What it does | Talks to |
|---|---|---|---|
| [`scan`](/commands/scan) | Once, then from time to time | Review diagnosis from merged PRs: closure, reviewer scorecard, themes, predicted review by path, team rules and preflight measurement | GitHub (read) and the classifier |
| [`init`](/commands/init) | Once per repository | Creates `.apontiq.json`, the Claude Code skill and a block in AGENTS.md | Local files only |
| [`preflight`](/commands/preflight) | Before you open the PR | Predicted review for the local diff, with the historical probability and examples | Local git and the cache only |
| [`status`](/commands/status) | While the PR is open | The PR's findings and closure; `--post` publishes the `apontiq/fechamento` (closure) commit status | GitHub and the classifier |
| [`resolve`](/commands/resolve) | After the review | A brief with every pending finding, for your agent | GitHub and the classifier |
| [`reply`](/commands/reply) | After each fix or refusal | Records the decision (`--sha` or `--refuse`) in the finding's thread | GitHub (write) |

`preflight` and `resolve` accept [`--run [claude|codex]`](/commands/run), which hands the brief to your agent instead of printing it. The agent only edits files.

## Common options

| Option | Commands | What it does |
|---|---|---|
| `--repo <owner/name>` | all but `init` | Repository; defaults to the `origin` remote of the current directory |
| `--classifier <name>` | `scan`, `status`, `resolve` | `claude` (`claude -p`) or `codex` (`codex exec`) |
| `--model <model>` | `scan`, `status`, `resolve` | Classifier model (`haiku`, `sonnet`, `opus`… for Claude) |
| `--classifier-auth <mode>` | `scan`, `status`, `resolve` | `subscription` (default) or `api-key`, which bills the [API key in the environment](/guide/privacy#api-key-mode) |
| `--no-classify` | `scan`, `status`, `resolve` | Does not call the classifier; uses only the mechanical closure and the cache |
| `--json` | `scan`, `preflight`, `status`, `resolve` | JSON output. The `status` and `resolve` outputs have `schemaVersion` |
| `--dry-run` | `init`, `status --post`, `reply` | Shows what it would do, without writing or publishing |

The CLI reaches GitHub with `GH_TOKEN`, `GITHUB_TOKEN` or your `gh` login. Optional configuration lives in [`.apontiq.json`](/guide/configuration).

## Language {#language}

The CLI picks its language from the environment when it starts: `APONTIQ_LANG` first, then `LC_ALL`, `LC_MESSAGES` and `LANG`. The first one that is set and not empty decides. A `pt*` value (`pt_BR.UTF-8`, `pt-BR`) gives Brazilian Portuguese; anything else, or nothing, gives English.

```bash
apontiq --help                        # English, unless your locale is pt*
APONTIQ_LANG=pt-BR apontiq --help     # Brazilian Portuguese
APONTIQ_LANG=en apontiq scan --help   # English, even on a pt_BR system
```

```
$ apontiq scan --bogus
apontiq: Unknown option: --bogus. See apontiq scan --help.
$ APONTIQ_LANG=pt-BR apontiq scan --bogus
apontiq: Opção desconhecida: --bogus. Veja apontiq scan --help.
$ apontiq scan --since yesterday
apontiq: Invalid --since: "yesterday". Use 90d, 6w, 6m, 1y or YYYY-MM-DD.
```

These follow the language:

- the general help and each command's `--help`;
- the argument parsing errors (an unknown command or option, an option missing its value or given one it does not take, and an unexpected argument) and the checks on values (such as `--max-prs 0` or `--since yesterday`);
- the errors every command shares (an invalid `.apontiq.json`, no GitHub token, the API rate limit, a repository or PR not found, a detached HEAD);
- the classifier's progress and errors;
- the progress lines and report of `scan`;
- [`init`](/commands/init#language), which writes its output, the skill and the AGENTS.md block in the language;
- the `preflight` and `resolve` briefs, with their errors and the `--run` messages and next steps;
- [`reply`](/commands/reply#language-of-the-reply): the reply it posts on GitHub, its warnings and its errors;
- [`status`](/commands/status#language): the report, the progress lines it shares with `resolve`, the errors and the `--post` commit status description;
- the [GitHub Action](/github-action#language) log and status description, in the language of its `language` input, English by default.

Identifiers stay the same in both languages: the states and theme slugs in `--json`, the `apontiq/fechamento` commit status and the keys and values of `.apontiq.json`.

## Output glossary {#output-glossary}

These values are identifiers, so they stay in Portuguese in both languages: a script that reads `--json`, a branch rule that requires the commit status and a shared `.apontiq.json` keep working whatever the language of whoever runs the CLI. Only the text around them follows the language.

| Value | In English | Where |
|---|---|---|
| `pendente`, `corrigido`, `recusado`, `resolvido_sem_registro`, `alterado_sem_registro`, `ignorado` | pending, fixed, refused, resolved without a record, changed without a record, ignored: the [states of a finding](/guide/how-it-works#finding-and-closure) | the `--json` of `status` (`state`, `groupState`, `byState`) and of `scan` (the counts per state) |
| `autorizacao-tenant`, `n-mais-1`, `migration-schema`… | the theme slugs of the [taxonomy](/guide/how-it-works#themes-and-severe-findings), such as tenant authorization and N+1 | every report, the `--json` and `graveThemes` in `.apontiq.json` |
| `outro` | other: a finding or rule outside the taxonomy, with a suggested new label: `newLabel` in each `status` finding and each `scan` team rule, and `newLabels` (`label`, `threads`) for the `scan` threads | the `--json` of `scan` and `status` |
| `grave` | severe, in keys such as `grave`, `gravePending` and `graveIgnored` | the `--json`, and `graveThemes` in `.apontiq.json` |
| `aceite`, `recusa`, `ambigua`, `sem_resposta` | accepted, refused, ambiguous, no reply: the classifier's verdict on the replies | `verdict` in the `status` `--json` |
| `maxima`, `alta`, `media`, `baixa`, and the `label` (`máxima (P0)`) | highest, high, medium, low: the severity a bot wrote | `severity` in the `--json` of `status` and `resolve` |
| `description` of a prediction | the theme's description in the taxonomy | the `preflight` `--json` |
| `apontiq/fechamento` | closure: the commit status context | `status --post`, GitHub Action |
| `aviso`, `bloqueio` | warning, blocking: the values of `check.mode` | `.apontiq.json` |

# Prepare the repository for agents: `apontiq init`

Gets the repository ready so that the developer's agent knows when to use Apontiq. Run it once, at the repository root or in any subfolder of it.

```bash
apontiq init --dry-run      # shows what would change, without writing
apontiq init
apontiq init --force        # resets the skill to the default version
```

```
$ apontiq init --dry-run
apontiq init --dry-run: nothing was written. Without the flag, init would:
  created  .apontiq.json
  created  .claude/skills/apontiq/SKILL.md
  created  AGENTS.md

$ apontiq init
apontiq init:
  skipped  .apontiq.json (already exists; init never overwrites the configuration)
  created  .claude/skills/apontiq/SKILL.md
  updated  AGENTS.md (only the apontiq block)
```

## Files

| File | What `init` does |
|---|---|
| `.apontiq.json` | Creates it with the [configuration](/guide/configuration) defaults. If it already exists, skips it: it never overwrites it |
| `.claude/skills/apontiq/SKILL.md` | Claude Code skill: run `apontiq preflight` before opening the PR, `apontiq resolve` when handling the review, and `apontiq reply` after each fix or refusal. An existing skill with different content is only overwritten with `--force` |
| `AGENTS.md` | The same flow for Codex and other agents, in a block between `<!-- apontiq:start -->` and `<!-- apontiq:end -->`. The rest of the file stays as it is; if there is no AGENTS.md, it creates the file with just the block |

The skill and the block come from the same text. Running it again rewrites only the marked block, without duplicating anything. If the markers are broken (one without the other, out of order, or repeated), the command stops with an error before writing any file.

Each file is reported as `created`, `updated`, `unchanged` or `skipped`. The generated files are meant to be committed to the repository: the whole team gets the skill and the block.

## Language

The output, the skill and the AGENTS.md block come out in the CLI's [language](/commands/#language): English, or Brazilian Portuguese with a `pt*` locale. `.apontiq.json` is the same in both languages, because its keys and values are identifiers.

Running `init` again in the other language swaps the AGENTS.md block in place, so the file never ends up with two blocks. The skill is left as it is, like any skill with different content, and only changes with `--force`:

```bash
APONTIQ_LANG=pt-BR apontiq init        # the skill and the block in Portuguese
APONTIQ_LANG=en apontiq init           # swaps the block, skips the skill
APONTIQ_LANG=en apontiq init --force   # replaces the skill too
```

```
$ APONTIQ_LANG=en apontiq init
apontiq init:
  skipped  .apontiq.json (already exists; init never overwrites the configuration)
  skipped  .claude/skills/apontiq/SKILL.md (it is the pt-BR version; use --force to replace it with the English one)
  updated  AGENTS.md (only the apontiq block)
```

In a team where people use different locales, set `APONTIQ_LANG` when running `init`, so the block does not switch languages with whoever ran it last.

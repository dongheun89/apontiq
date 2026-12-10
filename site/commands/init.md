# Prepare the repository for agents: `apontiq init`

Gets the repository ready so that the developer's agent knows when to use Apontiq. Run it once, at the repository root or in any subfolder of it.

```bash
apontiq init --dry-run      # shows what would change, without writing
apontiq init
apontiq init --force        # resets the skill to the default version
```

```
$ apontiq init --dry-run
apontiq init --dry-run: nada foi gravado. Sem a flag, o init faria:
  criado  .apontiq.json
  criado  .claude/skills/apontiq/SKILL.md
  criado  AGENTS.md

$ apontiq init
apontiq init:
  pulado       .apontiq.json (já existe; o init nunca sobrescreve a configuração)
  criado       .claude/skills/apontiq/SKILL.md
  atualizado   AGENTS.md (só o bloco do apontiq)
```

## Files

| File | What `init` does |
|---|---|
| `.apontiq.json` | Creates it with the [configuration](/guide/configuration) defaults. If it already exists, skips it: it never overwrites it |
| `.claude/skills/apontiq/SKILL.md` | Claude Code skill: run `apontiq preflight` before opening the PR, `apontiq resolve` when handling the review, and `apontiq reply` after each fix or refusal. An existing skill with different content is only overwritten with `--force` |
| `AGENTS.md` | The same flow for Codex and other agents, in a block between `<!-- apontiq:start -->` and `<!-- apontiq:end -->`. The rest of the file stays as it is; if there is no AGENTS.md, it creates the file with just the block |

The skill and the block come from the same text. Running it again rewrites only the marked block, without duplicating anything. If the markers are broken (one without the other, out of order, or repeated), the command stops with an error before writing any file.

Each file is reported as `criado` (created), `atualizado` (updated), `sem mudança` (unchanged) or `pulado` (skipped). The generated files are meant to be committed to the repository: the whole team gets the skill and the block.

# Record the decision: `apontiq reply`

Replies on a finding's thread from your account, in the format that `status` recognizes ([ADR-0005](https://github.com/douglaskurotaki/apontiq/blob/main/docs/adr/0005-fechamento-mecanico-primeiro.md)). It never resolves the thread.

```bash
apontiq reply a-94181a2 --sha 3f9c2ab                 # "Fixed in 3f9c2ab."
apontiq reply a-94181a2 --refuse "out of scope"       # "Won't apply: out of scope"
apontiq reply a-94181a2 --sha 3f9c2ab --dry-run       # shows the reply without posting it
```

```
$ apontiq reply a-94181a2 --sha 3f9c2ab --dry-run
Fetching PR #1 of owner/name…
[dry-run] Would reply to finding a-94181a2 (app/graphql/mutations/export_invoices.rb) on PR #1:
Fixed in 3f9c2ab.
```

On success, without `--dry-run`, it prints the link to the reply.

## Language of the reply

The reply is written in the CLI's [language](/commands/#language), like the command's own warnings and errors: `Fixed in <sha>.` and `Won't apply: <reason>` in English, `Corrigido em <sha>.` and `Não vou aplicar: <motivo>` in pt-BR. `--message` goes after that sentence as you wrote it.

```
$ APONTIQ_LANG=pt-BR apontiq reply a-94181a2 --sha 3f9c2ab --dry-run
Buscando o PR #1 de dono/nome…
[dry-run] Responderia ao achado a-94181a2 (app/graphql/mutations/export_invoices.rb) do PR #1:
Corrigido em 3f9c2ab.
```

`status` recognizes both forms, so replies in both languages can share a thread, on a team where each person runs the CLI in their own language. The SHA closes the finding whatever sentence surrounds it ([ADR-0011](https://github.com/douglaskurotaki/apontiq/blob/main/docs/adr/0011-idioma-da-cli.md)), and a refusal without a SHA, in either language, goes through the classifier's verdict. The SHA comes first: a reason that cites a commit of the PR, written by the PR author or the commit's author, closes the finding as fixed even in a `--refuse` ([ADR-0008](https://github.com/douglaskurotaki/apontiq/blob/main/docs/adr/0008-sha-so-fecha-pelo-autor.md)).

## Options

| Option | Default | What it does |
|---|---|---|
| `<id>` | — | Id that `status` shows (`a-f750f21`; it also accepts the id without the `a-`, as it used to be printed), or the full thread id |
| `--sha <sha>` | — | Commit on the PR that fixes the finding (7 to 40 characters) |
| `--refuse <motivo>` | — | Why you are not going to apply it. Exactly one of `--sha` and `--refuse` |
| `--message <texto>` | — | Extra text after the standard sentence |
| `--pr <n>` | open PR of the current branch | PR number |
| `--repo <dono/nome>` | `origin` remote | Repository |
| `--force` | — | Replies even on a thread that does not need a reply (see below) |
| `--dry-run` | — | Shows the reply, the target and the warning, without posting |

`--sha` must be a commit on the PR; if you have not pushed it yet, the command asks you to run `git push`. An unknown or ambiguous id gives an error that points you to `apontiq status`.

## Account that does not close by SHA

`reply` posts from the token's account (`gh` or `GH_TOKEN`), usually yours, which is the author of the PR or of the commit. When it is neither (you replying on a teammate's PR about one of their commits, or a bot token), the SHA does not close the finding ([ADR-0008](https://github.com/douglaskurotaki/apontiq/blob/main/docs/adr/0008-sha-so-fecha-pelo-autor.md)). The command warns you before it replies, in `--dry-run` too, and replies anyway:

```
The reply goes out as zeca, which does not close the finding by SHA: only the PR author (ana) and the author of commit 3f9c2ab (carla) do. The state will depend on the classifier reading the reply as accepting the finding. To close it by SHA, ask ana or carla to reply.
```

## Thread that does not need a reply

Before posting, `reply` computes the thread's state the way `status` would, and stops with a warning when the thread already has a recorded decision (fixed or refused):

```
This thread is already fixed. To reply anyway, use --force.
```

A thread resolved without a record or changed without a record goes through without a warning: the reply is the missing record. This is the common case, because pushing the fix changes the commented line and makes the thread outdated before `reply --sha`.

With `--force`, the warning is printed and the reply is posted. In `--dry-run`, the warning shows up and nothing is posted. `reply` never calls the classifier: the state comes from the mechanical signals (a PR commit SHA cited in a reply from the PR author or the commit author, a resolved thread, an outdated thread) and from the verdict already in the cache. A duplicate does not trigger the warning: a group only leaves `Pendentes` (pending) once each of its threads has its own decision, so replying to each one is the normal `resolve` flow.

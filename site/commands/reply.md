# Record the decision: `apontiq reply`

Replies on a finding's thread from your account, in the format that `status` recognizes ([ADR-0005](https://github.com/douglaskurotaki/apontiq/blob/main/docs/adr/0005-fechamento-mecanico-primeiro.md)). It never resolves the thread.

```bash
apontiq reply a-94181a2 --sha 3f9c2ab                 # "Corrigido em 3f9c2ab."
apontiq reply a-94181a2 --refuse "fora do escopo"     # "Não vou aplicar: fora do escopo"
apontiq reply a-94181a2 --sha 3f9c2ab --dry-run       # shows the reply without posting it
```

```
$ apontiq reply a-94181a2 --sha 3f9c2ab --dry-run
Buscando o PR #1 de dono/nome…
[dry-run] Responderia ao achado a-94181a2 (app/graphql/mutations/export_invoices.rb) do PR #1:
Corrigido em 3f9c2ab.
```

On success, without `--dry-run`, it prints the link to the reply.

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
A resposta sai pela conta zeca, que não fecha o achado pelo SHA: só o autor do PR (ana) e o autor do commit 3f9c2ab (carla) fecham. O estado vai depender do classificador ler a resposta como aceite. Para fechar pelo SHA, peça para ana ou carla responder.
```

## Thread that does not need a reply

Before posting, `reply` computes the thread's state the way `status` would, and stops with a warning when the thread already has a recorded decision (fixed or refused):

```
Esta thread já está corrigida. Para responder mesmo assim, use --force.
```

A thread resolved without a record or changed without a record goes through without a warning: the reply is the missing record. This is the common case, because pushing the fix changes the commented line and makes the thread outdated before `reply --sha`.

With `--force`, the warning is printed and the reply is posted. In `--dry-run`, the warning shows up and nothing is posted. `reply` never calls the classifier: the state comes from the mechanical signals (a PR commit SHA cited in a reply from the PR author or the commit author, a resolved thread, an outdated thread) and from the verdict already in the cache. A duplicate does not trigger the warning: a group only leaves `Pendentes` (pending) once each of its threads has its own decision, so replying to each one is the normal `resolve` flow.

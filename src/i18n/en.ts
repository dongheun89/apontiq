/**
 * English messages. Their shape is the type of every table (`Messages`), so a
 * key missing from or extra in another language is a type error (ADR-0011).
 */
export const en = {
  cli: {
    help: (commands: string) => `apontiq: code review that learns and closes the loop

Usage:
  apontiq <command> [options]

Commands:
${commands}

  apontiq <command> --help   help for a command
  apontiq --version          prints the version

GitHub: uses GH_TOKEN, GITHUB_TOKEN or your \`gh\` login.
Cache: ~/.cache/apontiq/<owner>/<name> (outside the repository).
Optional configuration: .apontiq.json at the repository root.
Language: English, or pt-BR with a pt* locale (APONTIQ_LANG, LC_ALL, LC_MESSAGES, LANG).
`,
    unknownCommand: (name: string) => `unknown command "${name}". See apontiq --help.`,
    seeCommandHelp: (command: string) => `See apontiq ${command} --help.`,
    unknownOption: (option: string) => `Unknown option: ${option}.`,
    optionTakesNoValue: (option: string) => `Option ${option} does not take a value.`,
    optionNeedsValue: (option: string) => `Option ${option} needs a value.`,
    unexpectedArgument: (value: string) => `Unexpected argument: ${value}.`,
  },
  commands: {
    scan: {
      summary: "review diagnosis from merged PRs",
      help: `apontiq scan: review diagnosis from merged PRs

Reads the merged PRs and their review threads through the GitHub API,
classifies each thread by theme with your Claude Code (claude -p) or Codex
(codex exec), on your subscription, and prints the report: closure of the
findings, reviewer scorecard (how much each bot, the peers and the PR
author are listened to), themes and predicted review by path. Inside a
local clone of the repository, the team rules section reads the git history
of CLAUDE.md, AGENTS.md and the skills and shows, for each rule, the
theme's share before and after the rule came in.

The PRs read stay in the cache, page by page. The next scan fetches only the
PRs merged or updated after the previous one, and the older ones still
missing from the window. If GitHub's API rate limit stops the scan, running
the same command again resumes where it stopped.

  --repo <owner/name>  repository (default: origin remote of the current directory)
  --since <window>     90d, 6w, 6m, 1y or YYYY-MM-DD (default: 6m)
  --max-prs <n>        uses only the n newest PRs of the window
  --refresh            ignores the cached PRs and reads the window again from GitHub
  --classifier <name>  claude or codex (default: .apontiq.json or claude)
  --model <model>      haiku, sonnet, opus... with claude (default: sonnet);
                       optional with codex (default: codex's own)
  --classifier-auth <mode>
                       subscription or api-key (default: .apontiq.json or
                       subscription); api-key classifies with the key in the
                       environment (ANTHROPIC_API_KEY, Bedrock or Vertex; with
                       codex, CODEX_API_KEY or OPENAI_API_KEY)
  --batch-size <n>     threads per classifier call (default: 30)
  --concurrency <n>    calls in parallel (default: 2)
  --reclassify         classifies again, even what is already in the cache
  --no-classify        only fetches and measures closure, without calling the classifier
  --json               report in JSON instead of markdown
  --out <file>         writes the report to the file instead of printing it
`,
    },
    preflight: {
      summary: "predicted review for the local diff, before opening the PR",
      help: `apontiq preflight: predicted review for the local diff, before opening the PR

Reads the files the current branch changes relative to the base (commits,
uncommitted changes and new files) and matches their paths against the
review history in the \`apontiq scan\` cache. Prints a brief for the
developer's agent (Claude Code, Codex): the themes these paths tend to get,
the historical probability and examples of past comments.

When the directory is a clone of the repository, it links each predicted
theme to the team rules (CLAUDE.md, AGENTS.md, skills) that \`apontiq scan\`
has already classified under that theme.

It also shows the team rules in force whose text cites a path in the diff
(file, directory or file name), even without a predicted theme, and counts
the others.

It calls no LLM and no network, except with --run. Each run is recorded in
the repository's cache, to measure later whether the predicted themes came
up in the review.

  --repo <owner/name>  repository of the cache (default: origin remote of the current directory)
  --base <ref>         base of the diff (default: origin's default branch, or origin/main)
  --window <window>    history considered: 90d, 6w, 6m, 1y or YYYY-MM-DD
                       (default: .apontiq.json or 90d)
  --json               brief in JSON instead of markdown
  --run [claude|codex] hands the brief to the agent (claude -p or codex exec), which
                       only edits files; commit, push and the PR stay with you
                       (default agent: run.agent in .apontiq.json, or claude)
`,
    },
    status: {
      summary: "findings and closure of a PR, usually an open one",
      help: `apontiq status: findings and closure of a PR

Reads the PR's review threads and shows the state of each finding (pending,
fixed, refused, resolved without a record, changed without a record), with
theme, severe mark, thread link and grouped duplicates. Pending first,
severe ones at the top. Uses the same classifier and the same cache as
scan: only new threads call the classifier.

  apontiq status [PR]  PR number (default: open PR of the current branch)

  --repo <owner/name>  repository (default: origin remote of the current directory)
  --classifier <name>  claude or codex (default: .apontiq.json or claude)
  --model <model>      haiku, sonnet, opus... with claude (default: sonnet);
                       optional with codex (default: codex's own)
  --classifier-auth <mode>
                       subscription or api-key (default: .apontiq.json or
                       subscription); api-key classifies with the key in the
                       environment (ANTHROPIC_API_KEY, Bedrock or Vertex; with
                       codex, CODEX_API_KEY or OPENAI_API_KEY)
  --no-classify        only the mechanical closure and the cache, without calling the classifier
  --json               JSON output (stable format, schemaVersion 2)
  --post               publishes the apontiq/fechamento commit status on the PR's head
                       (failure with a pending severe finding or a thread the classifier
                       left without a theme, success otherwise); open PRs only
  --dry-run            with --post, shows what would be published without publishing
`,
    },
    resolve: {
      summary: "brief with every pending finding of a PR",
      help: `apontiq resolve: brief with the pending findings of a PR

Writes, for the developer's agent (Claude Code, Codex), every finding on the
PR that still needs a decision: duplicates become a single item, grouped by
file, severe ones first, each with theme, location, thread link and the
comment text. The brief tells the agent to assess everything before changing
anything, fix what it accepts in a single pass, commit and push, and record
each decision with \`apontiq reply\`. It does not resolve threads. A merged
PR has nothing to resolve.

  apontiq resolve [PR]  PR number (default: open PR of the current branch)

  --repo <owner/name>  repository (default: origin remote of the current directory)
  --classifier <name>  claude or codex (default: .apontiq.json or claude)
  --model <model>      haiku, sonnet, opus... with claude (default: sonnet);
                       optional with codex (default: codex's own)
  --classifier-auth <mode>
                       subscription or api-key (default: .apontiq.json or
                       subscription); api-key classifies with the key in the
                       environment (ANTHROPIC_API_KEY, Bedrock or Vertex; with
                       codex, CODEX_API_KEY or OPENAI_API_KEY)
  --no-classify        only the mechanical closure and the cache, without calling the classifier
  --json               JSON output (stable format, schemaVersion 2)
  --run [claude|codex] hands the brief to the agent (claude -p or codex exec), which
                       only edits files; commit, push and the \`apontiq reply\` calls
                       stay with you, and the command prints the next steps
                       (default agent: run.agent in .apontiq.json, or claude);
                       the agent runs on the subscription and never gets an API
                       key, not even with --classifier-auth api-key
`,
    },
    reply: {
      summary: "records the decision (SHA or refusal) in a finding's thread",
      help: `apontiq reply: records the decision on a finding in the PR's thread

Replies on the thread, from your account, in a way status recognizes: with
--sha the finding becomes fixed, with --refuse it becomes refused. It never
resolves the thread. The SHA only closes the finding when your account is
the author of the PR or of the cited commit; if it is not, the command
warns you before replying.

  apontiq reply <id> --sha <sha>
  apontiq reply <id> --refuse "<reason>"

  <id>                 id that status shows (a-f750f21; also accepted without the a-),
                       or the full thread id
  --sha <sha>          commit of the PR that fixes the finding (7 to 40 characters)
  --refuse <reason>    why you are not going to apply it
  --message <text>     extra text after the standard sentence
  --pr <n>             PR number (default: open PR of the current branch)
  --repo <owner/name>  repository (default: origin remote of the current directory)
  --force              replies even on a thread that is already fixed or refused
                       (without --force, the command warns and stops)
  --dry-run            shows the reply, the target and the warning, without posting
`,
    },
    init: {
      summary: "prepares the repository: .apontiq.json, Claude Code skill and a block in AGENTS.md",
      help: `apontiq init: prepares the repository for the developer's agents

At the root of the git repository (works from any subfolder):

  .apontiq.json                     configuration with the defaults; never overwrites
                                    an existing file
  .claude/skills/apontiq/SKILL.md   Claude Code skill: when to run preflight,
                                    resolve and reply; an existing skill with
                                    different content is only overwritten with --force
  AGENTS.md                         the same flow for Codex and other agents,
                                    in a block between <!-- apontiq:start --> and
                                    <!-- apontiq:end -->; the rest of the file
                                    stays as it is

Running it again only updates the AGENTS.md block. The output says, for each
file, whether it was created, updated, skipped or left unchanged.

  --force     overwrites the skill with the default version
  --dry-run   shows what would change, without writing anything
`,
    },
  },
};

export type Messages = typeof en;

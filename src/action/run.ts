import { parseRepoSlug } from "../github/repo.ts";

/** Everything `runAction` needs from the outside, so the choices it makes are testable without a runner. */
export interface ActionDeps {
  /** Runs the CLI with these arguments and returns its exit code. */
  run: (argv: string[]) => Promise<number>;
  /** Parsed JSON of the workflow event (`GITHUB_EVENT_PATH`). */
  readEvent: (path: string) => Promise<unknown>;
  log: (line: string) => void;
}

interface PullRequestEvent {
  pull_request?: { number?: unknown; head?: { repo?: { full_name?: unknown } | null } };
}

async function loadEvent(env: NodeJS.ProcessEnv, deps: ActionDeps): Promise<PullRequestEvent> {
  const path = env.GITHUB_EVENT_PATH;
  if (!path) return {};
  try {
    const event = await deps.readEvent(path);
    return typeof event === "object" && event !== null ? (event as PullRequestEvent) : {};
  } catch {
    return {};
  }
}

/**
 * Entry of the reusable GitHub Action: decides how `apontiq status` runs from
 * the workflow environment. With the subscription token it classifies with
 * `claude -p`; without it, and always on PRs from forks (no secrets, read-only
 * token), it runs `--no-classify`. Fork PRs also skip `--post`, which would
 * fail with 403. `ANTHROPIC_API_KEY` is never read: ADR-0002.
 */
export async function runAction(env: NodeJS.ProcessEnv, deps: ActionDeps): Promise<number> {
  const repo = env.GITHUB_REPOSITORY?.trim();
  if (!repo) {
    deps.log("apontiq: GITHUB_REPOSITORY ausente: a Action precisa rodar dentro de um workflow do GitHub.");
    return 1;
  }
  try {
    parseRepoSlug(repo);
  } catch (error) {
    deps.log(`apontiq: ${error instanceof Error ? error.message : String(error)}`);
    return 1;
  }

  const event = await loadEvent(env, deps);
  const pullRequest = env.INPUT_PULL_REQUEST?.trim() || String(event.pull_request?.number ?? "");
  if (!/^\d+$/.test(pullRequest)) {
    deps.log("apontiq: não achei o número do PR. Use os gatilhos pull_request, pull_request_review ou pull_request_review_comment, ou passe `pull-request`.");
    return 1;
  }

  // A deleted fork has no head repo; treat it as a fork too.
  const headRepo = event.pull_request?.head?.repo;
  const fromFork = event.pull_request !== undefined && headRepo?.full_name !== repo;
  const hasToken = Boolean(env.CLAUDE_CODE_OAUTH_TOKEN?.trim());
  const classify = hasToken && !fromFork;

  const argv = ["status", pullRequest, "--repo", repo];
  if (!fromFork) argv.push("--post");
  if (classify) {
    // The Action only installs Claude Code, so a codex provider in .apontiq.json would have nothing to run.
    argv.push("--classifier", "claude");
    const model = env.INPUT_MODEL?.trim();
    if (model) argv.push("--model", model);
  } else {
    argv.push("--no-classify");
  }

  if (fromFork) {
    deps.log("PR vindo de um fork: sem secrets e com token somente leitura, o apontiq/fechamento não é publicado. O fechamento aparece só neste log.");
  } else if (!hasToken) {
    deps.log("CLAUDE_CODE_OAUTH_TOKEN ausente: rodando com --no-classify. Os graves não são detectados sem classificação, salvo pela severidade que o bot escreveu; o status traz só as contagens do fechamento mecânico.");
  }

  return deps.run(argv);
}

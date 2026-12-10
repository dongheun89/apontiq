import { tmpdir } from "node:os";
import { activeCloudSwitch } from "../child-env.ts";
import { CONFIG_FILE, parseConfigText } from "../config.ts";
import { parseRepoSlug } from "../github/repo.ts";
import type { Rest } from "../github/rest.ts";
import type { Messages } from "../i18n/en.ts";
import { messagesFor, resolveLanguage } from "../i18n/language.ts";
import { errorText } from "../i18n/localized-error.ts";
import { STATUS_CONTEXT } from "../report/commit-status.ts";

/** Everything `runAction` needs from the outside, so the choices it makes are testable without a runner. */
export interface ActionDeps {
  /** Version in the package.json next to the Action's source, which is the ref the workflow used. */
  version: string;
  /** Runs the CLI with these arguments and returns its exit code. */
  run: (argv: string[]) => Promise<number>;
  /** Parsed JSON of the workflow event (`GITHUB_EVENT_PATH`). */
  readEvent: (path: string) => Promise<unknown>;
  log: (line: string) => void;
  /** REST client with the Action's token; only used to read the config from the base branch. */
  rest: Rest;
  writeFile: (path: string, text: string) => Promise<void>;
}

interface PullRequestEvent {
  pull_request?: { number?: unknown; head?: { repo?: { full_name?: unknown } | null }; base?: { sha?: unknown } };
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

interface ContentsResponse {
  type?: string;
  encoding?: string;
  content?: string;
}

/**
 * The `.apontiq.json` at the PR's base commit, read through the API: the Action has no checkout, and
 * a checkout would hand the PR author control of the gate. `text` is null when the base has no such file.
 */
async function readBaseConfig(
  rest: Rest,
  repo: string,
  pullRequest: string,
  event: PullRequestEvent,
  t: Messages["action"],
): Promise<{ text: string | null; sha: string }> {
  const eventSha = event.pull_request?.base?.sha;
  const eventNumber = String(event.pull_request?.number ?? "");
  let sha = typeof eventSha === "string" && eventSha && eventNumber === pullRequest ? eventSha : "";
  if (!sha) {
    const pull = await rest<{ base?: { sha?: string } }>("GET", `/repos/${repo}/pulls/${pullRequest}`);
    sha = pull.base?.sha ?? "";
    if (!sha) throw new Error(t.noBaseSha(pullRequest));
  }
  try {
    const file = await rest<ContentsResponse | unknown[]>("GET", `/repos/${repo}/contents/${CONFIG_FILE}?ref=${encodeURIComponent(sha)}`);
    if (Array.isArray(file) || file.type !== "file" || file.encoding !== "base64" || typeof file.content !== "string") {
      throw new Error(t.configUnreadable(CONFIG_FILE));
    }
    return { text: Buffer.from(file.content, "base64").toString("utf8"), sha };
  } catch (error) {
    if ((error as { status?: number }).status === 404) return { text: null, sha };
    throw error;
  }
}

/**
 * Entry of the reusable GitHub Action: decides how `apontiq status` runs from
 * the workflow environment. With the `anthropic-api-key` input (`ANTHROPIC_API_KEY`)
 * it classifies with `claude -p` in `api-key` mode; with only the subscription token,
 * in `subscription` mode (ADR-0010). Without either, and always on PRs from forks
 * (no secrets, read-only token), it runs `--no-classify`. Fork PRs also skip
 * `--post`, which would fail with 403.
 *
 * The team config comes from the base branch through the API, never from the
 * PR's code, and is handed to `status` as a file (`--config-file`), so a
 * checkout in the workflow cannot swap it. No file on the base means the
 * defaults (an empty config); an unreadable or invalid one fails the run.
 *
 * The language comes from `APONTIQ_LANG`, which the `language` input sets
 * (English by default): the runner's locale is not the team's (ADR-0011).
 * `status` reads the same variable, so its output follows the same language.
 */
export async function runAction(env: NodeJS.ProcessEnv, deps: ActionDeps): Promise<number> {
  const language = resolveLanguage(env);
  const t = messagesFor(language).action;
  deps.log(t.started(deps.version, env.GITHUB_ACTION_PATH?.trim()));

  const repo = env.GITHUB_REPOSITORY?.trim();
  if (!repo) {
    deps.log(`apontiq: ${t.noRepository}`);
    return 1;
  }
  try {
    parseRepoSlug(repo);
  } catch (error) {
    deps.log(`apontiq: ${errorText(error, language)}`);
    return 1;
  }

  const event = await loadEvent(env, deps);
  const pullRequest = env.INPUT_PULL_REQUEST?.trim() || String(event.pull_request?.number ?? "");
  if (!/^\d+$/.test(pullRequest)) {
    deps.log(`apontiq: ${t.noPullRequest}`);
    return 1;
  }

  const configPath = `${env.RUNNER_TEMP || tmpdir()}/apontiq-config.json`;
  try {
    const { text, sha } = await readBaseConfig(deps.rest, repo, pullRequest, event, t);
    if (text === null) {
      deps.log(t.configDefaults(CONFIG_FILE, sha.slice(0, 7)));
      await deps.writeFile(configPath, "{}");
    } else {
      parseConfigText(text);
      deps.log(t.configRead(CONFIG_FILE, sha.slice(0, 7)));
      await deps.writeFile(configPath, text);
    }
  } catch (error) {
    deps.log(`apontiq: ${t.configFailed(errorText(error, language))}`);
    return 1;
  }

  // A deleted fork has no head repo; treat it as a fork too.
  const headRepo = event.pull_request?.head?.repo;
  const fromFork = event.pull_request !== undefined && headRepo?.full_name !== repo;
  // Claude Code puts the key ahead of the OAuth token, so the key wins here too.
  const hasApiKey = Boolean(env.ANTHROPIC_API_KEY?.trim());
  const hasToken = Boolean(env.CLAUDE_CODE_OAUTH_TOKEN?.trim());
  const classify = (hasApiKey || hasToken) && !fromFork;

  const argv = ["status", pullRequest, "--repo", repo, "--config-file", configPath];
  if (!fromFork) argv.push("--post");
  if (classify) {
    // The Action only installs Claude Code, so a codex provider in .apontiq.json would have nothing to run.
    // The auth follows the inputs, not .apontiq.json: only the workflow knows which secret it passed.
    argv.push("--classifier", "claude", "--classifier-auth", hasApiKey ? "api-key" : "subscription");
    const model = env.INPUT_MODEL?.trim();
    if (model) argv.push("--model", model);
  } else {
    argv.push("--no-classify");
  }

  if (fromFork) {
    deps.log(t.fork(STATUS_CONTEXT));
  } else if (hasApiKey) {
    const cloud = activeCloudSwitch(env);
    deps.log(cloud ? t.cloudAccount(cloud, hasToken) : t.apiKey(hasToken));
  } else if (!hasToken) {
    deps.log(t.noCredential);
  }

  return deps.run(argv);
}

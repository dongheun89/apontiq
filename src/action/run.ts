import { tmpdir } from "node:os";
import { activeCloudSwitch } from "../child-env.ts";
import { CONFIG_FILE, parseConfigText } from "../config.ts";
import { parseRepoSlug } from "../github/repo.ts";
import type { Rest } from "../github/rest.ts";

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
async function readBaseConfig(rest: Rest, repo: string, pullRequest: string, event: PullRequestEvent): Promise<{ text: string | null; sha: string }> {
  const eventSha = event.pull_request?.base?.sha;
  const eventNumber = String(event.pull_request?.number ?? "");
  let sha = typeof eventSha === "string" && eventSha && eventNumber === pullRequest ? eventSha : "";
  if (!sha) {
    const pull = await rest<{ base?: { sha?: string } }>("GET", `/repos/${repo}/pulls/${pullRequest}`);
    sha = pull.base?.sha ?? "";
    if (!sha) throw new Error(`não consegui descobrir o commit da branch base do PR #${pullRequest}.`);
  }
  try {
    const file = await rest<ContentsResponse | unknown[]>("GET", `/repos/${repo}/contents/${CONFIG_FILE}?ref=${encodeURIComponent(sha)}`);
    if (Array.isArray(file) || file.type !== "file" || file.encoding !== "base64" || typeof file.content !== "string") {
      throw new Error(`${CONFIG_FILE} na branch base não é um arquivo legível pela API (grande demais ou não é um arquivo).`);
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
 */
export async function runAction(env: NodeJS.ProcessEnv, deps: ActionDeps): Promise<number> {
  const source = env.GITHUB_ACTION_PATH?.trim();
  deps.log(`Apontiq ${deps.version}${source ? `, rodando a fonte em ${source}` : ""}.`);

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

  const configPath = `${env.RUNNER_TEMP || tmpdir()}/apontiq-config.json`;
  try {
    const { text, sha } = await readBaseConfig(deps.rest, repo, pullRequest, event);
    if (text === null) {
      deps.log(`Configuração: sem ${CONFIG_FILE} na branch base (${sha.slice(0, 7)}); usando os padrões.`);
      await deps.writeFile(configPath, "{}");
    } else {
      parseConfigText(text);
      deps.log(`Configuração: ${CONFIG_FILE} lido da branch base (${sha.slice(0, 7)}) pela API do GitHub, não do código do PR.`);
      await deps.writeFile(configPath, text);
    }
  } catch (error) {
    deps.log(`apontiq: configuração da branch base: ${error instanceof Error ? error.message : String(error)}`);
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
    deps.log("PR vindo de um fork: sem secrets e com token somente leitura, o apontiq/fechamento não é publicado. O fechamento aparece só neste log.");
  } else if (hasApiKey) {
    const cloud = activeCloudSwitch(env);
    const unused = hasToken ? "; o claude-code-oauth-token fica sem uso" : "";
    deps.log(cloud
      ? `Classificação pela conta de nuvem do ${cloud}, que o Claude Code põe na frente da anthropic-api-key${unused}.`
      : `Classificação pela chave de API (anthropic-api-key)${unused}.`);
  } else if (!hasToken) {
    deps.log("Sem anthropic-api-key nem claude-code-oauth-token: rodando com --no-classify. Os graves não são detectados sem classificação, salvo pela severidade que o bot escreveu; o status traz só as contagens do fechamento mecânico.");
  }

  return deps.run(argv);
}

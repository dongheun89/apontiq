import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { classifyWithCache } from "../src/classify/cached.ts";
import { ClassifierError, type Classifier } from "../src/classify/classifier.ts";
import { createClaudeCodeClassifier, type RunCommand } from "../src/classify/claude-code.ts";
import { createCodexClassifier } from "../src/classify/codex.ts";
import { classifyRulesWithCache } from "../src/classify/rules-cached.ts";
import type { RuleClassifier } from "../src/classify/rules.ts";
import { runScan } from "../src/commands/scan.ts";
import { runStatus } from "../src/commands/status.ts";
import { parseConfig, parseConfigText } from "../src/config.ts";
import { extractRules } from "../src/domain/team-rules.ts";
import type { Git } from "../src/git.ts";
import { createGraphQL, GitHubRateLimitError, resolveGitHubToken, type GraphQL } from "../src/github/graphql.ts";
import {
  PULL_REQUEST_COMMITS_QUERY,
  PULL_REQUEST_QUERY,
  PULL_REQUEST_THREADS_QUERY,
  THREAD_COMMENTS_QUERY,
  fetchPullRequest,
  type PullRequestNode,
} from "../src/github/pull-requests.ts";
import { parseRepoSlug, repoFromGitRemote } from "../src/github/repo.ts";
import { createRest } from "../src/github/rest.ts";
import { en } from "../src/i18n/en.ts";
import type { Language } from "../src/i18n/language.ts";
import { errorText, LocalizedError } from "../src/i18n/localized-error.ts";
import { main } from "../src/main.ts";
import { createCache, type Cache } from "../src/store/cache.ts";
import { comment, fakeContext, prNode, pullRequest, thread, threadNode } from "./fixtures.ts";

const REPO = { owner: "acme", name: "api" };

function thrown(fn: () => unknown): unknown {
  try {
    fn();
  } catch (error) {
    return error;
  }
  assert.fail("expected an error");
}

async function rejected(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  assert.fail("expected a rejection");
}

/** What a run of the CLI printed as its error, in `language`. */
async function cliError(argv: string[], language: Language = "en", overrides: Parameters<typeof fakeContext>[0] = {}): Promise<string> {
  const context = fakeContext({ language, ...overrides });
  assert.equal(await main(argv, context), 1, context.logs.join("\n"));
  return context.logs.at(-1)!;
}

async function withDir<T>(body: (dir: string) => Promise<T>): Promise<T> {
  const dir = await mkdtemp(join(tmpdir(), "apontiq-shared-messages-"));
  try {
    return await body(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** Hour and minute as the CLI writes them in each language, in the machine's time zone. */
const clock = (date: Date, locale: string) => date.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" });

describe("LocalizedError", () => {
  it("speaks the language it is asked for and keeps the pt-BR text as its message", () => {
    const error = new LocalizedError((messages) => messages.flags.positiveInteger("--max-prs"));
    assert.equal(errorText(error, "en"), "--max-prs must be a positive integer.");
    assert.equal(errorText(error, "pt-BR"), "--max-prs precisa ser um inteiro positivo.");
    assert.equal(error.message, "--max-prs precisa ser um inteiro positivo.");
    assert.equal(String(error), "Error: --max-prs precisa ser um inteiro positivo.");
  });

  it("leaves a text that is the same in every language, and any other error, as it came", () => {
    assert.equal(errorText(new LocalizedError("Something went wrong"), "en"), "Something went wrong");
    assert.equal(errorText(new Error("fatal: not a git repository"), "en"), "fatal: not a git repository");
    assert.equal(errorText("boom", "pt-BR"), "boom");
  });
});

describe(".apontiq.json errors in English", () => {
  it("lists every problem at once, with the keys and values as the file writes them", () => {
    const error = thrown(() =>
      parseConfig({
        classifier: { provider: "gemini", model: 3, auth: "chave" },
        graveThemes: ["inventado"],
        check: { mode: "talvez" },
        preflight: { window: "ontem", minLift: 0, minSupport: 1.5 },
        run: { agent: "gemini" },
        extra: true,
      }),
    );
    assert.equal(
      errorText(error, "en"),
      'Invalid .apontiq.json: unknown key "extra"; "classifier.provider" must be "claude" or "codex"; "classifier.model" must be a string; ' +
        '"classifier.auth" must be "subscription" or "api-key"; unknown theme in "graveThemes": "inventado"; "check.mode" must be "aviso" or "bloqueio"; ' +
        'invalid "preflight.window": use 90d, 6w, 6m or YYYY-MM-DD; "preflight.minLift" must be a positive number; ' +
        '"preflight.minSupport" must be a positive integer; "run.agent" must be "claude" or "codex".',
    );
    assert.equal(errorText(error, "pt-BR"), (error as Error).message);
    assert.equal((error as Error).name, "ConfigError");
  });

  it("says in English that a section is not an object, or that the file is not a JSON object", () => {
    const sections = thrown(() => parseConfig({ classifier: 1, graveThemes: "n-mais-1", check: [], preflight: null, run: "claude" }));
    assert.equal(
      errorText(sections, "en"),
      'Invalid .apontiq.json: "classifier" must be an object; "graveThemes" must be a list of themes; "check" must be an object; "preflight" must be an object; "run" must be an object.',
    );
    assert.equal(errorText(thrown(() => parseConfig([])), "en"), ".apontiq.json must be a JSON object.");
    assert.equal(errorText(thrown(() => parseConfigText("{oops")), "en"), ".apontiq.json is not valid JSON.");
  });

  it("prints a config error in the language of the run", async () => {
    await withDir(async (dir) => {
      const file = join(dir, "apontiq.json");
      await writeFile(file, JSON.stringify({ check: { mode: "talvez" } }));
      const argv = ["status", "7", "--repo", "acme/api", "--no-classify", "--config-file", file];
      assert.equal(await cliError(argv), 'apontiq: Invalid .apontiq.json: "check.mode" must be "aviso" or "bloqueio".');
      assert.equal(await cliError(argv, "pt-BR"), 'apontiq: .apontiq.json inválido: "check.mode" precisa ser "aviso" ou "bloqueio".');
    });
  });
});

describe("flag values in English", () => {
  it("rejects a bad number, window or classifier in English", async () => {
    assert.equal(await cliError(["scan", "--repo", "acme/api", "--max-prs", "0"]), "apontiq: --max-prs must be a positive integer.");
    assert.equal(await cliError(["scan", "--repo", "acme/api", "--since", "banana"]), 'apontiq: Invalid --since: "banana". Use 90d, 6w, 6m, 1y or YYYY-MM-DD.');
    assert.equal(await cliError(["preflight", "--repo", "acme/api", "--window", "ontem"]), 'apontiq: Invalid --window: "ontem". Use 90d, 6w, 6m, 1y or YYYY-MM-DD.');
    assert.equal(await cliError(["scan", "--repo", "acme/api", "--classifier", "gemini"]), 'apontiq: --classifier must be claude or codex, got "gemini".');
    assert.equal(
      await cliError(["scan", "--repo", "acme/api", "--classifier-auth", "apikey"]),
      'apontiq: --classifier-auth must be subscription or api-key, got "apikey".',
    );
  });

  it("rejects a bad PR number, a detached HEAD and a branch without an open PR in English", async () => {
    const status = ["status", "--repo", "acme/api", "--no-classify"];
    assert.equal(await cliError([...status, "abc"]), 'apontiq: Invalid PR number: "abc".');

    const onBranch = (branch: string): Git => async (args) => {
      if (args.includes("--show-toplevel")) throw new Error("not a repo");
      return branch;
    };
    assert.equal(await cliError(status, "en", { git: onBranch("HEAD") }), "apontiq: Detached HEAD: pass the PR number.");

    const noPullRequests = (async () => ({ repository: { pullRequests: { nodes: [] } } })) as GraphQL;
    const none = { git: onBranch("feat-y"), graphql: async () => noPullRequests };
    assert.equal(await cliError(status, "en", none), 'apontiq: No open PR for the branch "feat-y". Pass the PR number.');
    assert.equal(await cliError(status, "pt-BR", none), 'apontiq: Nenhum PR aberto para a branch "feat-y". Passe o número do PR.');
  });
});

describe("GitHub and git access in English", () => {
  const RESET_AT = new Date(1_796_602_920 * 1000);

  function serving(...responses: Response[]) {
    return { fetch: (async () => responses.shift()!) as unknown as typeof globalThis.fetch, sleep: async () => {} };
  }

  it("asks for a token in English", async () => {
    const error = await rejected(resolveGitHubToken({}, async () => Promise.reject(new Error("gh: not logged in"))));
    assert.equal(errorText(error, "en"), "No GitHub token. Set GH_TOKEN or run `gh auth login`.");
  });

  it("explains GraphQL and REST failures in English, keeping GitHub's own text", async () => {
    const graphql = (...responses: Response[]) => rejected(createGraphQL("tok", serving(...responses))("query{}", {}));
    const rest = (...responses: Response[]) => rejected(createRest("tok", serving(...responses))("GET", "/x"));
    const down = () => Array.from({ length: 4 }, () => new Response("", { status: 502 }));

    for (const call of [graphql, rest]) {
      assert.equal(errorText(await call(new Response("", { status: 401 })), "en"), "Invalid or expired GitHub token (401).");
      assert.equal(errorText(await call(new Response("Not Found", { status: 404 })), "en"), "GitHub answered 404: Not Found");
      assert.equal(errorText(await call(...down()), "en"), "GitHub answered 502");
    }
    assert.equal(errorText(await graphql(Response.json({ data: null })), "en"), "GitHub's response came without data.");

    const own = await graphql(Response.json({ data: null, errors: [{ message: "Something went wrong while executing your query." }] }));
    assert.equal(errorText(own, "en"), "Something went wrong while executing your query.");
    assert.equal(errorText(own, "pt-BR"), "Something went wrong while executing your query.");
  });

  it("says in English when the rate limit resets", async () => {
    const limited = Response.json(
      { errors: [{ type: "RATE_LIMITED", message: "API rate limit exceeded for user ID 1." }] },
      { headers: { "x-ratelimit-remaining": "0", "x-ratelimit-reset": String(RESET_AT.getTime() / 1000) } },
    );
    const error = await rejected(createGraphQL("tok", serving(limited))("query{}", {}));
    assert.ok(error instanceof GitHubRateLimitError);
    assert.equal(errorText(error, "en"), `GitHub refused the request for the API rate limit. The limit resets at ${clock(RESET_AT, "en-US")}. Run the command again after that.`);
    assert.equal(errorText(error, "pt-BR"), `O GitHub recusou a consulta por limite da API. O limite volta às ${clock(RESET_AT, "pt-BR")}. Rode o comando de novo depois disso.`);

    const secondary = Response.json({ message: "You have exceeded a secondary rate limit." }, { status: 403, headers: { "x-ratelimit-remaining": "4000" } });
    const unknownReset = await rejected(createRest("tok", serving(secondary))("GET", "/x"));
    assert.equal(errorText(unknownReset, "en"), "GitHub refused the request for the API rate limit. The limit usually resets within an hour. Run the command again after that.");
  });

  it("rejects a repository slug or an origin remote in English", async () => {
    assert.equal(errorText(thrown(() => parseRepoSlug("nope")), "en"), 'Invalid repository: "nope". Use owner/name.');
    assert.equal(errorText(thrown(() => parseRepoSlug("acme/..")), "en"), 'Invalid repository: "acme/..". Owner and name cannot be "." or "..".');

    const noOrigin: Git = async () => {
      throw new Error("error: No such remote 'origin'");
    };
    assert.equal(
      errorText(await rejected(repoFromGitRemote("/work/api", noOrigin)), "en"),
      "Could not find the `origin` remote. Run inside a GitHub repository or pass --repo owner/name.",
    );
    const gitlab: Git = async () => "git@gitlab.com:acme/api.git";
    assert.equal(errorText(await rejected(repoFromGitRemote("/work/api", gitlab)), "en"), "The origin remote is not on GitHub: git@gitlab.com:acme/api.git. Pass --repo owner/name.");

    assert.equal(await cliError(["scan", "--no-classify"], "en", { git: noOrigin }), "apontiq: Could not find the `origin` remote. Run inside a GitHub repository or pass --repo owner/name.");
  });

  it("says in English that the repository or the PR is not there", async () => {
    const answering = (data: unknown) => (async () => data) as GraphQL;
    const failing = (message: string) => (async () => Promise.reject(new Error(message))) as GraphQL;

    assert.equal(errorText(await rejected(fetchPullRequest(answering({ repository: { pullRequest: null } }), REPO, 7)), "en"), "PR #7 not found in acme/api.");
    assert.equal(errorText(await rejected(fetchPullRequest(answering({ repository: null }), REPO, 7)), "en"), "Repository not found or not accessible: acme/api");
    assert.equal(
      errorText(await rejected(fetchPullRequest(failing("Could not resolve to a PullRequest with the number of 99."), REPO, 99)), "en"),
      "PR #99 not found in acme/api.",
    );
    assert.equal(
      errorText(await rejected(fetchPullRequest(failing("Could not resolve to a Repository with the name 'acme/api'."), REPO, 1)), "en"),
      "Repository not found or not accessible: acme/api",
    );
  });

  it("says in English that GitHub stopped returning the pages of a PR", async () => {
    const paged = (stop: string): GraphQL => {
      const first = threadNode("T_FIRST", [["bruno", "nome ruim"]]);
      first.comments.pageInfo = { hasNextPage: true, endCursor: "comments-1" };
      const node: PullRequestNode = {
        ...prNode(7, "2026-12-01T00:00:00Z", [first]),
        commits: { pageInfo: { hasPreviousPage: true, startCursor: "commits-1" }, nodes: [] },
      };
      node.reviewThreads.pageInfo = { hasNextPage: true, endCursor: "threads-1" };
      return (async (query: string) => {
        if (query === PULL_REQUEST_QUERY) return { repository: { pullRequest: node } };
        if (query === stop) return query === THREAD_COMMENTS_QUERY ? { node: null } : { repository: { pullRequest: null } };
        if (query === PULL_REQUEST_THREADS_QUERY) return { repository: { pullRequest: { reviewThreads: { pageInfo: { hasNextPage: false, endCursor: null }, nodes: [] } } } };
        return { node: { comments: { pageInfo: { hasNextPage: false, endCursor: null }, nodes: [] } } };
      }) as GraphQL;
    };
    const stopped = async (query: string) => errorText(await rejected(fetchPullRequest(paged(query), REPO, 7)), "en");
    assert.equal(await stopped(PULL_REQUEST_THREADS_QUERY), "GitHub stopped returning the threads of PR #7.");
    assert.equal(await stopped(THREAD_COMMENTS_QUERY), "GitHub stopped returning the comments of thread T_FIRST.");
    assert.equal(await stopped(PULL_REQUEST_COMMITS_QUERY), "GitHub stopped returning the commits of PR #7.");
  });
});

describe("scan rate limit stop in English", () => {
  const RESET_AT = new Date("2026-12-07T15:42:00Z");
  const limited = (async () => Promise.reject(new GitHubRateLimitError(RESET_AT))) as GraphQL;

  it("stops the scan in the language of the run, with what to do next", async () => {
    await withDir(async (dir) => {
      const argv = ["scan", "--repo", "acme/api", "--no-classify"];
      const overrides = { env: { APONTIQ_CACHE_DIR: dir }, graphql: async () => limited };
      assert.equal(
        await cliError(argv, "en", overrides),
        `apontiq: GitHub refused the request for the API rate limit. No PR of acme/api is in the cache yet. The limit resets at ${clock(RESET_AT, "en-US")}. ` +
          "After that, run the same command again: the scan continues where it stopped.",
      );
      assert.equal(
        await cliError([...argv, "--refresh"], "en", overrides),
        `apontiq: GitHub refused the request for the API rate limit. The \`--refresh\` did not get to save any page. The limit resets at ${clock(RESET_AT, "en-US")}. ` +
          "After that, run the same command again, with `--refresh`.",
      );
      assert.equal(
        await cliError(argv, "pt-BR", overrides),
        `apontiq: O GitHub recusou a consulta por limite da API. Nenhum PR de acme/api está no cache ainda. O limite volta às ${clock(RESET_AT, "pt-BR")}. ` +
          "Depois disso, rode o mesmo comando de novo: o scan continua de onde parou.",
      );
    });
  });

  it("counts the cached PRs and points at the flag to drop after a saved --refresh", () => {
    const reset = "The limit resets at 03:42 PM.";
    assert.equal(
      en.scan.rateLimited("acme/api", 1, reset, "no"),
      "GitHub refused the request for the API rate limit. 1 PR of acme/api is already in the cache. The limit resets at 03:42 PM. After that, run the same command again: the scan continues where it stopped.",
    );
    assert.equal(
      en.scan.rateLimited("acme/api", 340, reset, "saved"),
      "GitHub refused the request for the API rate limit. 340 PRs of acme/api are already in the cache. The limit resets at 03:42 PM. After that, run the same command without `--refresh`: the scan continues where it stopped.",
    );
  });
});

describe("classifier messages in English", () => {
  const batch = () => [{ thread: thread([comment("bruno", "nome ruim")]), prAuthor: "ana" }];
  const answering = (result: { code: number | null; stdout?: string; stderr?: string }): RunCommand => async () => ({ stdout: "", stderr: "", ...result });
  const notInstalled: RunCommand = async () => Promise.reject(Object.assign(new Error("spawn ENOENT"), { code: "ENOENT" }));
  const GIVE_UP = "or use `--no-classify` to continue with the mechanical closure only.";

  it("explains a failed claude -p in English, quoting its own output as it came", async () => {
    const claude = (run: RunCommand, auth: "subscription" | "api-key" = "subscription") =>
      rejected(createClaudeCodeClassifier({ model: "sonnet", run, auth, env: { ANTHROPIC_API_KEY: "sk-ant" } }).classify(batch()));

    assert.equal(
      errorText(await claude(notInstalled), "en"),
      "Could not find `claude` in the PATH. Install Claude Code and run `claude` once to sign in with your account.",
    );
    assert.equal(errorText(await claude(answering({ code: 127, stderr: "boom" })), "en"), "claude -p exited with code 127: boom");
    assert.equal(errorText(await claude(answering({ code: 1 })), "en"), "claude -p exited with code 1: no error message");
    const overloaded = JSON.stringify({ is_error: true, subtype: "error_during_execution", result: "API Error: 529 overloaded" });
    assert.equal(errorText(await claude(answering({ code: 1, stdout: overloaded })), "en"), "claude -p failed (error_during_execution): API Error: 529 overloaded");
    assert.equal(errorText(await claude(answering({ code: 1, stdout: JSON.stringify({ is_error: true }) })), "en"), "claude -p failed (error): no error message");

    const notLoggedIn = JSON.stringify({ is_error: true, result: "Not logged in · Please run /login" });
    assert.equal(
      errorText(await claude(answering({ code: 1, stdout: notLoggedIn })), "en"),
      `The classifier could not sign in: claude -p has no valid login (Not logged in · Please run /login). Run \`claude\` to sign in with your subscription, ${GIVE_UP}`,
    );
    const rejectedKey = JSON.stringify({ is_error: true, result: "Invalid API key · Fix external API key" });
    assert.equal(
      errorText(await claude(answering({ code: 1, stdout: rejectedKey }), "api-key"), "en"),
      `The classifier could not sign in: claude -p rejected the credential in the environment (Invalid API key · Fix external API key). Check \`ANTHROPIC_API_KEY\` (or the cloud credentials), ${GIVE_UP}`,
    );
  });

  it("explains a failed codex exec in English, quoting its own output as it came", async () => {
    const codex = (run: RunCommand, auth: "subscription" | "api-key" = "subscription") =>
      rejected(createCodexClassifier({ run, auth, env: { CODEX_API_KEY: "sk-codex" } }).classify(batch()));

    assert.equal(
      errorText(await codex(notInstalled), "en"),
      "Could not find `codex` in the PATH. Install the Codex CLI and run `codex login` to sign in with your ChatGPT account.",
    );
    assert.equal(errorText(await codex(answering({ code: 1, stderr: "stream disconnected" })), "en"), "codex exec exited with code 1: stream disconnected");
    assert.equal(errorText(await codex(answering({ code: 0 })), "en"), "codex exec did not return valid JSON: no error message");
    assert.equal(
      errorText(await codex(answering({ code: 1, stderr: "Not logged in. Run codex login" })), "en"),
      `The classifier could not sign in: codex exec has no valid login (Not logged in. Run codex login). Run \`codex login\` to sign in with your ChatGPT account, ${GIVE_UP}`,
    );
    assert.equal(
      errorText(await codex(answering({ code: 1, stderr: "401 Unauthorized: Incorrect API key provided" }), "api-key"), "en"),
      `The classifier could not sign in: codex exec rejected the credential in the environment (401 Unauthorized: Incorrect API key provided). Check \`CODEX_API_KEY\` or \`OPENAI_API_KEY\`, ${GIVE_UP}`,
    );
  });

  it("asks in English for a credential in api-key mode, before any call", async () => {
    const claude = thrown(() => createClaudeCodeClassifier({ model: "sonnet", env: {}, auth: "api-key" }));
    assert.equal(
      errorText(claude, "en"),
      "Classifying with an API key found no credential in the environment: set `ANTHROPIC_API_KEY` " +
        "(or `CLAUDE_CODE_USE_BEDROCK`, `CLAUDE_CODE_USE_VERTEX` or `CLAUDE_CODE_USE_FOUNDRY` with the cloud credentials), " +
        "or use `--classifier-auth subscription` to classify on the subscription.",
    );
    const codex = thrown(() => createCodexClassifier({ env: {}, auth: "api-key" }));
    assert.equal(
      errorText(codex, "en"),
      "Classifying with an API key found no credential in the environment: set `CODEX_API_KEY` or `OPENAI_API_KEY`, or use `--classifier-auth subscription` to classify on the subscription.",
    );
    assert.equal(
      await cliError(["scan", "--repo", "acme/api", "--classifier-auth", "api-key"]),
      `apontiq: ${errorText(claude, "en")}`,
    );
  });
});

describe("classifier progress in English", () => {
  const VERDICT = { theme: "n-mais-1", newLabel: null, verdict: "sem_resposta", peopleVerdict: "sem_resposta" } as const;

  /** Classifies every thread, except a batch with `failing` in it, which fails like a claude -p that printed nothing. */
  function fakeClassifier(failing?: string): Classifier {
    return {
      name: "fake:model",
      async classify(batch) {
        if (batch.some((item) => item.thread.id === failing)) throw new ClassifierError((messages) => messages.classifier.exited("claude -p", 1, ""));
        return new Map(batch.map((item) => [item.thread.id, VERDICT]));
      },
    };
  }

  it("logs each batch, a failed batch and a cache that could not be written, in English", async () => {
    await withDir(async (dir) => {
      const threads = [1, 2, 3].map(() => thread([comment("bruno", "nome ruim")]));
      const logs: string[] = [];
      const options = { cache: createCache(dir), batchSize: 1, concurrency: 1, reclassify: false, language: "en" as const, log: (line: string) => logs.push(line) };
      await classifyWithCache([pullRequest(1, threads)], { ...options, classifier: fakeClassifier(threads[1]!.id) });
      assert.deepEqual(logs, [
        "Classifying 3 threads in 3 batches with fake:model…",
        "  1/3 threads processed",
        "  batch 2 failed and is left for the next run: claude -p exited with code 1: no output",
        "  2/3 threads processed",
        "1 batch failed. Run again to retry only what is missing.",
      ]);

      logs.length = 0;
      const readOnly = { ...createCache(dir), saveClassifications: async () => Promise.reject(new Error("EROFS: read-only file system")) } as Cache;
      await classifyWithCache([pullRequest(2, [thread([comment("bruno", "nome ruim")])])], { ...options, cache: readOnly, classifier: fakeClassifier() });
      assert.deepEqual(logs, [
        "Classifying 1 thread in 1 batch with fake:model…",
        "  could not write the classification cache; the next write tries again: EROFS: read-only file system",
        "  1/1 threads processed",
      ]);
    });
  });

  it("logs the team rules batches in English", async () => {
    await withDir(async (dir) => {
      const rules = extractRules(`commit 4040404aaaaaaabbbbbbbcccccccdddddddeeee 2026-06-01T00:00:00Z

diff --git a/AGENTS.md b/AGENTS.md
new file mode 100644
--- /dev/null
+++ b/AGENTS.md
@@ -0,0 +1,3 @@
+- Regra numero 1 sobre o estilo do código.
+- Regra numero 2 sobre o estilo do código.
+- Regra numero 3 sobre o estilo do código.
`);
      let calls = 0;
      const classifier: RuleClassifier = {
        name: "fake:model",
        async classifyRules(batch) {
          calls += 1;
          if (calls === 2) throw new ClassifierError((messages) => messages.classifier.exited("claude -p", 1, "boom"));
          return new Map(batch.map((rule) => [rule.key, { theme: "n-mais-1", newLabel: null }]));
        },
      };
      const logs: string[] = [];
      await classifyRulesWithCache(rules, { classifier, cache: createCache(dir), reclassify: false, batchSize: 2, language: "en", log: (line) => logs.push(line) });
      assert.deepEqual(logs, [
        "Linking 3 team rules to themes with fake:model…",
        "  Rules: 2/3",
        "  rule batch failed and is left for the next run: claude -p exited with code 1: boom",
        "  Rules: 3/3",
      ]);
    });
  });

  it("reaches the classifier progress of scan and status in the language of the run", async () => {
    await withDir(async (dir) => {
      const open = { ...prNode(7, "2026-12-01T00:00:00Z", [threadNode("T1", [["bruno", "nome ruim"]])]), state: "OPEN", mergedAt: null };
      const status: string[] = [];
      await runStatus(
        { repo: REPO, number: 7, batchSize: 30, concurrency: 1, language: "en" },
        { graphql: (async () => ({ repository: { pullRequest: open } })) as GraphQL, classifier: fakeClassifier(), cache: createCache(join(dir, "status")), log: (line) => status.push(line) },
      );
      assert.ok(status.includes("Classifying 1 thread in 1 batch with fake:model…"), status.join("\n"));

      const merged = (async () => ({
        repository: { pullRequests: { pageInfo: { hasNextPage: false, endCursor: null }, nodes: [prNode(2, "2026-11-20T00:00:00Z", [threadNode("T2", [["bruno", "nome ruim"]])])] } },
      })) as unknown as GraphQL;
      const scan: string[] = [];
      await runScan(
        { repo: REPO, since: new Date("2026-06-01T00:00:00Z"), until: new Date("2026-12-07T00:00:00Z"), batchSize: 30, concurrency: 1, reclassify: false },
        { graphql: merged, classifier: fakeClassifier(), cache: createCache(join(dir, "scan")), log: (line) => scan.push(line), language: "en" },
      );
      assert.ok(scan.includes("Classifying 1 thread in 1 batch with fake:model…"), scan.join("\n"));
      assert.ok(scan.includes("  1/1 threads processed"), scan.join("\n"));
    });
  });
});

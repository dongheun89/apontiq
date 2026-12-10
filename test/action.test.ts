import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { runAction, type ActionDeps } from "../src/action/run.ts";
import { GitHubError } from "../src/github/graphql.ts";

const SAME_REPO_EVENT = { pull_request: { number: 7, head: { repo: { full_name: "acme/api" } }, base: { sha: "b45e5ha0000" } } };
const FORK_EVENT = { pull_request: { number: 7, head: { repo: { full_name: "someone/api" } }, base: { sha: "b45e5ha0000" } } };

const CONFIG_PATH = "/tmp/runner/apontiq-config.json";

/** `baseConfig`: text of .apontiq.json at the base commit; null answers 404 like the API does. */
function harness(event: unknown = SAME_REPO_EVENT, baseConfig: string | null = null) {
  const calls: string[][] = [];
  const logs: string[] = [];
  const written = new Map<string, string>();
  const requests: string[] = [];
  const deps: ActionDeps = {
    version: "9.9.9",
    run: async (argv) => {
      calls.push(argv);
      return 0;
    },
    readEvent: async () => event,
    log: (line) => logs.push(line),
    writeFile: async (path, text) => {
      written.set(path, text);
    },
    rest: (async (_method: string, path: string) => {
      requests.push(path);
      if (path.startsWith("/repos/acme/api/pulls/")) return { base: { sha: "f3tch3d0000" } };
      if (baseConfig === null) throw new GitHubError("GitHub respondeu 404: Not Found", 404);
      return { type: "file", encoding: "base64", content: Buffer.from(baseConfig).toString("base64") };
    }) as ActionDeps["rest"],
  };
  return { calls, logs, deps, written, requests };
}

const BASE_ENV = { GITHUB_REPOSITORY: "acme/api", GITHUB_EVENT_PATH: "/event.json", INPUT_MODEL: "haiku", INPUT_PULL_REQUEST: "7", RUNNER_TEMP: "/tmp/runner" };

describe("runAction", () => {
  it("classifies with the subscription token and posts the status", async () => {
    const { calls, deps } = harness();
    const code = await runAction({ ...BASE_ENV, CLAUDE_CODE_OAUTH_TOKEN: "sk-ant-oat01-x" }, deps);
    assert.equal(code, 0);
    assert.deepEqual(calls, [["status", "7", "--repo", "acme/api", "--config-file", CONFIG_PATH, "--post", "--classifier", "claude", "--classifier-auth", "subscription", "--model", "haiku"]]);
  });

  it("classifies in api-key mode with the API key input, which wins over the subscription token", async () => {
    for (const oauth of [undefined, "sk-ant-oat01-x"]) {
      const { calls, logs, deps } = harness();
      assert.equal(await runAction({ ...BASE_ENV, ANTHROPIC_API_KEY: "sk-ant-api03-x", CLAUDE_CODE_OAUTH_TOKEN: oauth }, deps), 0);
      assert.deepEqual(calls, [["status", "7", "--repo", "acme/api", "--config-file", CONFIG_PATH, "--post", "--classifier", "claude", "--classifier-auth", "api-key", "--model", "haiku"]]);
      assert.match(logs.join("\n"), /Classificação pela chave de API \(anthropic-api-key\)/);
    }
  });

  it("names the cloud switch, not the key, when the job env puts a cloud provider ahead of the API key", async () => {
    for (const [name, value] of [["CLAUDE_CODE_USE_BEDROCK", "1"], ["CLAUDE_CODE_USE_VERTEX", "true"]]) {
      const { calls, logs, deps } = harness();
      await runAction({ ...BASE_ENV, ANTHROPIC_API_KEY: "sk-ant-api03-x", [name!]: value }, deps);
      assert.deepEqual(calls[0]!.slice(-4, -2), ["--classifier-auth", "api-key"]);
      const log = logs.join("\n");
      assert.match(log, new RegExp(`Classificação pela conta de nuvem do ${name}, que o Claude Code põe na frente da anthropic-api-key`));
      assert.doesNotMatch(log, /Classificação pela chave de API/);
    }
    const { logs, deps } = harness();
    await runAction({ ...BASE_ENV, ANTHROPIC_API_KEY: "sk-ant-api03-x", CLAUDE_CODE_USE_BEDROCK: "0" }, deps);
    assert.match(logs.join("\n"), /Classificação pela chave de API \(anthropic-api-key\)/);
  });

  it("falls back to --no-classify and says graves are not detected when neither credential is set", async () => {
    for (const token of [undefined, "", "  "]) {
      const { calls, logs, deps } = harness();
      await runAction({ ...BASE_ENV, CLAUDE_CODE_OAUTH_TOKEN: token, ANTHROPIC_API_KEY: token }, deps);
      assert.deepEqual(calls, [["status", "7", "--repo", "acme/api", "--config-file", CONFIG_PATH, "--post", "--no-classify"]]);
      assert.match(logs.join("\n"), /Sem anthropic-api-key nem claude-code-oauth-token: rodando com --no-classify/);
      assert.match(logs.join("\n"), /graves não são detectados sem classificação/);
    }
  });

  it("starts the log with the Apontiq version and the source the workflow resolved", async () => {
    const { logs, deps } = harness();
    await runAction({ ...BASE_ENV, GITHUB_ACTION_PATH: "/home/runner/work/_actions/douglaskurotaki/apontiq/v9.9.9" }, deps);
    assert.equal(logs[0], "Apontiq 9.9.9, rodando a fonte em /home/runner/work/_actions/douglaskurotaki/apontiq/v9.9.9.");
  });

  it("logs the version even when it stops before running status", async () => {
    const { logs, deps } = harness();
    assert.equal(await runAction({ ...BASE_ENV, GITHUB_REPOSITORY: undefined }, deps), 1);
    assert.equal(logs[0], "Apontiq 9.9.9.");
  });

  it("does not require ANTHROPIC_API_KEY", async () => {
    const { calls, deps } = harness();
    assert.equal(await runAction({ ...BASE_ENV }, deps), 0);
    assert.equal(calls.length, 1);
  });

  it("takes the PR number from the event when the input is empty", async () => {
    const { calls, deps } = harness();
    await runAction({ ...BASE_ENV, INPUT_PULL_REQUEST: "", CLAUDE_CODE_OAUTH_TOKEN: "t" }, deps);
    assert.equal(calls[0]![1], "7");
  });

  it("fails with a pt-BR message when there is no PR number anywhere", async () => {
    const { calls, logs, deps } = harness({});
    const code = await runAction({ ...BASE_ENV, INPUT_PULL_REQUEST: "" }, deps);
    assert.equal(code, 1);
    assert.equal(calls.length, 0);
    assert.match(logs.join("\n"), /número do PR/);
  });

  it("fails when the repository is missing", async () => {
    const { deps, logs } = harness();
    assert.equal(await runAction({ ...BASE_ENV, GITHUB_REPOSITORY: undefined }, deps), 1);
    assert.match(logs.join("\n"), /GITHUB_REPOSITORY/);
  });

  it("for a PR from a fork never classifies and does not post: the token is read-only there", async () => {
    const { calls, logs, deps } = harness(FORK_EVENT);
    const code = await runAction({ ...BASE_ENV, CLAUDE_CODE_OAUTH_TOKEN: "sk-ant-oat01-x", ANTHROPIC_API_KEY: "sk-ant-api03-x" }, deps);
    assert.equal(code, 0);
    assert.deepEqual(calls, [["status", "7", "--repo", "acme/api", "--config-file", CONFIG_PATH, "--no-classify"]]);
    assert.match(logs.join("\n"), /fork/);
  });

  it("treats a deleted fork (no head repo) as a fork", async () => {
    const { calls, deps } = harness({ pull_request: { number: 7, head: { repo: null } } });
    await runAction({ ...BASE_ENV, CLAUDE_CODE_OAUTH_TOKEN: "t" }, deps);
    assert.ok(!calls[0]!.includes("--post"));
  });

  it("works without an event file (manual call) as long as the PR input is given", async () => {
    const { calls, deps } = harness();
    deps.readEvent = async () => {
      throw new Error("ENOENT");
    };
    await runAction({ ...BASE_ENV, GITHUB_EVENT_PATH: undefined, CLAUDE_CODE_OAUTH_TOKEN: "t" }, deps);
    assert.deepEqual(calls[0], ["status", "7", "--repo", "acme/api", "--config-file", CONFIG_PATH, "--post", "--classifier", "claude", "--classifier-auth", "subscription", "--model", "haiku"]);
  });

  it("propagates the exit code of the status command", async () => {
    const { deps } = harness();
    deps.run = async () => 1;
    assert.equal(await runAction({ ...BASE_ENV }, deps), 1);
  });

  describe("team config from the base branch", () => {
    it("reads .apontiq.json at the base sha of the event through the API and hands it to status as a file", async () => {
      const text = JSON.stringify({ graveThemes: ["n-mais-1"], check: { mode: "bloqueio" } });
      const { calls, logs, deps, written, requests } = harness(SAME_REPO_EVENT, text);
      assert.equal(await runAction({ ...BASE_ENV }, deps), 0);
      assert.deepEqual(requests, ["/repos/acme/api/contents/.apontiq.json?ref=b45e5ha0000"]);
      assert.equal(written.get(CONFIG_PATH), text);
      assert.ok(calls[0]!.join(" ").includes(`--config-file ${CONFIG_PATH}`));
      assert.match(logs.join("\n"), /\.apontiq\.json lido da branch base \(b45e5ha\).*não do código do PR/);
    });

    it("without the file on the base, says so, uses the defaults and still pins status away from any local file", async () => {
      const { calls, logs, deps, written } = harness();
      assert.equal(await runAction({ ...BASE_ENV }, deps), 0);
      assert.match(logs.join("\n"), /sem \.apontiq\.json na branch base.*padrões/);
      assert.equal(written.get(CONFIG_PATH), "{}");
      assert.ok(calls[0]!.includes("--config-file"));
    });

    it("fails with a clear error and does not run status when the base file is not valid JSON", async () => {
      const { calls, logs, deps } = harness(SAME_REPO_EVENT, "{oops");
      assert.equal(await runAction({ ...BASE_ENV }, deps), 1);
      assert.equal(calls.length, 0);
      assert.match(logs.join("\n"), /branch base.*não é um JSON válido/);
    });

    it("fails when the base file breaks the schema", async () => {
      const { calls, logs, deps } = harness(SAME_REPO_EVENT, JSON.stringify({ graveThemes: ["tema-que-nao-existe"] }));
      assert.equal(await runAction({ ...BASE_ENV }, deps), 1);
      assert.equal(calls.length, 0);
      assert.match(logs.join("\n"), /tema desconhecido/);
    });

    it("fails closed on API errors other than 404", async () => {
      const { calls, logs, deps } = harness();
      deps.rest = (async () => {
        throw new GitHubError("GitHub respondeu 403: rate limit", 403);
      }) as ActionDeps["rest"];
      assert.equal(await runAction({ ...BASE_ENV }, deps), 1);
      assert.equal(calls.length, 0);
      assert.match(logs.join("\n"), /403/);
    });

    it("asks the API for the base sha when the event is not of this PR (manual call)", async () => {
      const { deps, requests } = harness({});
      await runAction({ ...BASE_ENV, GITHUB_EVENT_PATH: undefined }, deps);
      assert.deepEqual(requests, ["/repos/acme/api/pulls/7", "/repos/acme/api/contents/.apontiq.json?ref=f3tch3d0000"]);
    });
  });
});

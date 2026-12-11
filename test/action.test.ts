import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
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

const BASE_ENV = { GITHUB_REPOSITORY: "acme/api", GITHUB_EVENT_PATH: "/event.json", INPUT_MODEL: "haiku", INPUT_PULL_REQUEST: "7", RUNNER_TEMP: "/tmp/runner", APONTIQ_LANG: "pt-BR" };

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
    const switches = [
      ["CLAUDE_CODE_USE_BEDROCK", "1"],
      ["CLAUDE_CODE_USE_VERTEX", "true"],
      ["CLAUDE_CODE_USE_ANTHROPIC_AWS", "1"],
      ["CLAUDE_CODE_USE_ANTHROPIC_GOOGLE_CLOUD", "1"],
    ];
    for (const [name, value] of switches) {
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

  it("names the switch Claude Code routes to when the job env turns on more than one", async () => {
    const cases: [Record<string, string>, string][] = [
      [{ CLAUDE_CODE_USE_VERTEX: "1", CLAUDE_CODE_USE_ANTHROPIC_GOOGLE_CLOUD: "1" }, "CLAUDE_CODE_USE_ANTHROPIC_GOOGLE_CLOUD"],
      [{ CLAUDE_CODE_USE_ANTHROPIC_GOOGLE_CLOUD: "1", CLAUDE_CODE_USE_ANTHROPIC_AWS: "1" }, "CLAUDE_CODE_USE_ANTHROPIC_AWS"],
      [{ CLAUDE_CODE_USE_ANTHROPIC_AWS: "1", CLAUDE_CODE_USE_FOUNDRY: "1" }, "CLAUDE_CODE_USE_FOUNDRY"],
      [{ CLAUDE_CODE_USE_ANTHROPIC_AWS: "1", CLAUDE_CODE_USE_BEDROCK: "1" }, "CLAUDE_CODE_USE_BEDROCK"],
    ];
    for (const [switches, expected] of cases) {
      const { logs, deps } = harness();
      await runAction({ ...BASE_ENV, ANTHROPIC_API_KEY: "sk-ant-api03-x", ...switches }, deps);
      assert.match(logs.join("\n"), new RegExp(`conta de nuvem do ${expected},`), JSON.stringify(switches));
    }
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

  describe("language", () => {
    const ACTION = readFileSync(new URL("../action.yml", import.meta.url), "utf8");
    const ENGLISH_ENV = { ...BASE_ENV, APONTIQ_LANG: "en" };

    it("declares the language input with English as the default and hands it to the CLI as APONTIQ_LANG", () => {
      const input = /\n  language:\n((?: {4}.*\n)+)/.exec(ACTION)?.[1] ?? "";
      assert.match(input, /^ {4}default: en$/m, "language input with default en");
      assert.match(input, /^ {4}required: false$/m);
      const publish = ACTION.slice(ACTION.indexOf("- name: Publicar apontiq/fechamento"));
      assert.match(publish.slice(0, publish.indexOf("run:")), /\n {8}APONTIQ_LANG: \$\{\{ inputs\.language \}\}\n/);
    });

    it("logs in English with the default input or with no language variable, and in pt-BR with language pt-BR", async () => {
      for (const env of [ENGLISH_ENV, { ...BASE_ENV, APONTIQ_LANG: undefined }]) {
        const { calls, logs, deps } = harness();
        assert.equal(await runAction({ ...env, GITHUB_ACTION_PATH: "/actions/apontiq/v9.9.9" }, deps), 0);
        assert.deepEqual(logs, [
          "Apontiq 9.9.9, running the source in /actions/apontiq/v9.9.9.",
          "Configuration: no .apontiq.json on the base branch (b45e5ha); using the defaults.",
          "No anthropic-api-key or claude-code-oauth-token: running with --no-classify. Severe findings are not detected without classification, except by the severity a bot wrote; the status carries only the counts of the mechanical closure.",
        ]);
        assert.equal(calls.length, 1);
      }

      const { logs, deps } = harness();
      await runAction({ ...BASE_ENV, GITHUB_ACTION_PATH: "/actions/apontiq/v9.9.9" }, deps);
      assert.equal(logs[0], "Apontiq 9.9.9, rodando a fonte em /actions/apontiq/v9.9.9.");
      assert.match(logs[1]!, /^Configuração: sem \.apontiq\.json na branch base/);
    });

    it("says in English which credential classifies, and that a fork PR does not post", async () => {
      const key = harness();
      await runAction({ ...ENGLISH_ENV, ANTHROPIC_API_KEY: "sk-ant-api03-x", CLAUDE_CODE_OAUTH_TOKEN: "sk-ant-oat01-x" }, key.deps);
      assert.equal(key.logs.at(-1), "Classifying with the API key (anthropic-api-key); the claude-code-oauth-token goes unused.");

      const cloud = harness();
      await runAction({ ...ENGLISH_ENV, ANTHROPIC_API_KEY: "sk-ant-api03-x", CLAUDE_CODE_USE_BEDROCK: "1" }, cloud.deps);
      assert.equal(cloud.logs.at(-1), "Classifying on the CLAUDE_CODE_USE_BEDROCK cloud account, which Claude Code puts ahead of the anthropic-api-key.");

      const fork = harness(FORK_EVENT);
      await runAction({ ...ENGLISH_ENV }, fork.deps);
      assert.equal(fork.logs.at(-1), "PR from a fork: without secrets and with a read-only token, apontiq/fechamento is not published. The closure shows up only in this log.");

      const config = harness(SAME_REPO_EVENT, "{}");
      await runAction({ ...ENGLISH_ENV }, config.deps);
      assert.equal(config.logs[1], "Configuration: .apontiq.json read from the base branch (b45e5ha) through the GitHub API, not from the PR's code.");
    });

    it("fails with English errors, including the ones thrown outside the Action", async () => {
      const noRepo = harness();
      assert.equal(await runAction({ ...ENGLISH_ENV, GITHUB_REPOSITORY: undefined }, noRepo.deps), 1);
      assert.equal(noRepo.logs.at(-1), "apontiq: GITHUB_REPOSITORY is missing: the Action has to run inside a GitHub workflow.");

      const badRepo = harness();
      assert.equal(await runAction({ ...ENGLISH_ENV, GITHUB_REPOSITORY: "nope" }, badRepo.deps), 1);
      assert.equal(badRepo.logs.at(-1), 'apontiq: Invalid repository: "nope". Use owner/name.');

      const noPr = harness({});
      assert.equal(await runAction({ ...ENGLISH_ENV, INPUT_PULL_REQUEST: "" }, noPr.deps), 1);
      assert.equal(noPr.logs.at(-1), "apontiq: Could not find the PR number. Use the pull_request, pull_request_review or pull_request_review_comment triggers, or pass `pull-request`.");

      const badConfig = harness(SAME_REPO_EVENT, JSON.stringify({ graveThemes: ["tema-que-nao-existe"] }));
      assert.equal(await runAction({ ...ENGLISH_ENV }, badConfig.deps), 1);
      assert.equal(badConfig.logs.at(-1), 'apontiq: base branch configuration: Invalid .apontiq.json: unknown theme in "graveThemes": "tema-que-nao-existe".');

      const notAFile = harness();
      notAFile.deps.rest = (async () => []) as ActionDeps["rest"];
      assert.equal(await runAction({ ...ENGLISH_ENV }, notAFile.deps), 1);
      assert.equal(notAFile.logs.at(-1), "apontiq: base branch configuration: .apontiq.json on the base branch is not a file the API can read (too large or not a file).");

      const noBase = harness({});
      noBase.deps.rest = (async () => ({})) as ActionDeps["rest"];
      assert.equal(await runAction({ ...ENGLISH_ENV, GITHUB_EVENT_PATH: undefined }, noBase.deps), 1);
      assert.equal(noBase.logs.at(-1), "apontiq: base branch configuration: could not find the commit of the base branch of PR #7.");
    });
  });
});

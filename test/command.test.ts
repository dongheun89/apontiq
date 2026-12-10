import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { resolveClassifier, resolvePullRequestNumber, type CommandContext } from "../src/commands/command.ts";
import { DEFAULT_CONFIG, loadConfig, parseConfig } from "../src/config.ts";
import type { GraphQL } from "../src/github/graphql.ts";
import { fetchPullRequest, findOpenPullRequestForBranch } from "../src/github/pull-requests.ts";
import { main } from "../src/main.ts";
import { fakeContext, prNode } from "./fixtures.ts";

const REPO = { owner: "acme", name: "api" };

describe("parseConfig / loadConfig", () => {
  it("fills defaults for missing keys", async () => {
    assert.deepEqual(parseConfig({}), DEFAULT_CONFIG);
    assert.deepEqual(await loadConfig(null), DEFAULT_CONFIG);
    const missing = Object.assign(new Error("nope"), { code: "ENOENT" });
    assert.deepEqual(await loadConfig("/repo", async () => Promise.reject(missing)), DEFAULT_CONFIG);
  });

  it("reads overrides", async () => {
    const config = await loadConfig("/repo", async (file) => {
      assert.equal(file, "/repo/.apontiq.json");
      return JSON.stringify({ classifier: { provider: "codex", model: "gpt-5" }, graveThemes: ["n-mais-1"], check: { mode: "bloqueio" } });
    });
    assert.deepEqual(config, {
      classifier: { provider: "codex", model: "gpt-5" },
      graveThemes: ["n-mais-1"],
      check: { mode: "bloqueio" },
      preflight: { window: "90d", minLift: 2, minSupport: 3 },
      run: { agent: "claude" },
    });
    assert.deepEqual(parseConfig({ run: { agent: "codex" } }).run, { agent: "codex" });
    assert.deepEqual(parseConfig({ preflight: { window: "30d", minLift: 1.5, minSupport: 5 } }).preflight, { window: "30d", minLift: 1.5, minSupport: 5 });
    assert.deepEqual(parseConfig({ preflight: { minLift: 3 } }).preflight, { window: "90d", minLift: 3, minSupport: 3 });
  });

  it("defaults to claude with no model, so codex can use its own default", () => {
    assert.deepEqual(parseConfig({ classifier: { provider: "codex" } }).classifier, { provider: "codex" });
    assert.deepEqual(parseConfig({}).classifier, { provider: "claude" });
  });

  it("explains every problem at once, in pt-BR", async () => {
    assert.throws(
      () =>
        parseConfig({
          classifier: { provider: "gemini", model: 3 },
          graveThemes: ["inventado"],
          check: { mode: "talvez" },
          preflight: { window: "ontem", minLift: 0, minSupport: 1.5 },
          run: { agent: "gemini" },
          extra: true,
        }),
      (error: Error) =>
        /chave desconhecida "extra"/.test(error.message) &&
        /"classifier.provider" precisa ser "claude" ou "codex"/.test(error.message) &&
        /"classifier.model" precisa ser um texto/.test(error.message) &&
        /tema desconhecido em "graveThemes": "inventado"/.test(error.message) &&
        /"check.mode" precisa ser "aviso" ou "bloqueio"/.test(error.message) &&
        /"preflight.window" inválido/.test(error.message) &&
        /"preflight.minLift" precisa ser um número positivo/.test(error.message) &&
        /"preflight.minSupport" precisa ser um inteiro positivo/.test(error.message) &&
        /"run.agent" precisa ser "claude" ou "codex"/.test(error.message),
    );
    assert.throws(() => parseConfig({ run: "claude" }), /"run" precisa ser um objeto/);
    await assert.rejects(loadConfig("/repo", async () => "{oops"), /não é um JSON válido/);
  });
});

describe("open PR lookup", () => {
  it("fetches one PR with its head and state", async () => {
    const graphql = (async (_query: string, variables: Record<string, unknown>) => {
      assert.equal(variables.number, 42);
      return { repository: { pullRequest: { ...prNode(42, "2026-12-01T00:00:00Z"), state: "OPEN", mergedAt: null } } };
    }) as GraphQL;
    const pr = await fetchPullRequest(graphql, REPO, 42);
    assert.equal(pr.number, 42);
    assert.equal(pr.state, "OPEN");
    assert.equal(pr.mergedAt, null);
    assert.equal(pr.headRefName, "feature-42");
    assert.equal(pr.headSha, "a1b2c3d4e5f60718293a4b5c6d7e8f9012345678");
  });

  it("says when the PR does not exist", async () => {
    const graphql = (async () => ({ repository: { pullRequest: null } })) as GraphQL;
    await assert.rejects(fetchPullRequest(graphql, REPO, 7), /PR #7 não encontrado em acme\/api/);
  });

  it("finds the open PR of a branch", async () => {
    const graphql = (async (_query: string, variables: Record<string, unknown>) => ({
      repository: { pullRequests: { nodes: variables.branch === "feat-x" ? [{ number: 9 }] : [] } },
    })) as GraphQL;
    assert.equal(await findOpenPullRequestForBranch(graphql, REPO, "feat-x"), 9);
    assert.equal(await findOpenPullRequestForBranch(graphql, REPO, "other"), null);
  });

  it("resolves the PR from the argument or the current branch", async () => {
    const graphql = (async () => ({ repository: { pullRequests: { nodes: [{ number: 12 }] } } })) as GraphQL;
    const context = fakeContext({ git: async () => "feat-x", graphql: async () => graphql });
    assert.equal(await resolvePullRequestNumber("#31", REPO, context), 31);
    assert.equal(await resolvePullRequestNumber(undefined, REPO, context), 12);
    await assert.rejects(resolvePullRequestNumber("abc", REPO, context), /Número de PR inválido/);

    const detached = fakeContext({ git: async () => "HEAD" });
    await assert.rejects(resolvePullRequestNumber(undefined, REPO, detached), /HEAD destacado/);

    const none = fakeContext({ git: async () => "feat-y", graphql: async () => (async () => ({ repository: { pullRequests: { nodes: [] } } })) as GraphQL });
    await assert.rejects(resolvePullRequestNumber(undefined, REPO, none), /Nenhum PR aberto para a branch "feat-y". Passe o número do PR./);
    await assert.rejects(resolvePullRequestNumber(undefined, REPO, none, "Passe --pr <número>."), /Passe --pr <número>\./);
  });
});

describe("resolveClassifier", () => {
  const codexConfig = { ...DEFAULT_CONFIG, classifier: { provider: "codex" as const, model: "gpt-5" } };

  it("takes flags over .apontiq.json and null with --no-classify", () => {
    assert.equal(resolveClassifier({ classify: true }, DEFAULT_CONFIG, {})?.name, "claude-code:sonnet");
    assert.equal(resolveClassifier({ classify: true }, codexConfig, {})?.name, "codex:gpt-5");
    assert.equal(resolveClassifier({ classify: true, model: "haiku" }, DEFAULT_CONFIG, {})?.name, "claude-code:haiku");
    assert.equal(resolveClassifier({ classify: false }, DEFAULT_CONFIG, {}), null);
  });

  it("drops the configured model when --classifier switches provider", () => {
    assert.equal(resolveClassifier({ classify: true, classifier: "claude" }, codexConfig, {})?.name, "claude-code:sonnet");
  });

  it("rejects an unknown provider even with --no-classify", () => {
    assert.throws(() => resolveClassifier({ classify: false, classifier: "gemini" }, DEFAULT_CONFIG, {}), /--classifier precisa ser claude ou codex, recebi "gemini"/);
  });
});

describe("main dispatch", () => {
  it("routes to commands and reports their errors on stderr", async () => {
    const context = fakeContext();
    assert.equal(await main(["scan", "--since", "banana"], context), 1);
    assert.match(context.logs.join("\n"), /--since inválido/);
    assert.equal(await main(["nope"], context), 2);
    assert.equal(await main(["--help"], context), 0);
    assert.match(context.out.join(""), /Comandos:\n  scan/);
  });

  it("speaks the language of the context", async () => {
    const context = fakeContext({ language: "en" });
    assert.equal(await main(["--help"], context), 0);
    assert.match(context.out.join(""), /Commands:\n  scan/);
    assert.equal(await main(["status", "--help"], context), 0);
    assert.match(context.out.at(-1)!, /^apontiq status: findings and closure of a PR\n/);
    assert.equal(await main(["nope"], context), 2);
    assert.equal(context.logs.at(-1), 'apontiq: unknown command "nope". See apontiq --help.');
    assert.equal(await main(["scan", "--bogus"], context), 1);
    assert.equal(context.logs.at(-1), "apontiq: Unknown option: --bogus. See apontiq scan --help.");
  });

  it("says, in each language, that a boolean flag takes no value", async () => {
    const english = fakeContext({ language: "en" });
    assert.equal(await main(["init", "--force=yes"], english), 1);
    assert.equal(english.logs.at(-1), "apontiq: Option --force does not take a value. See apontiq init --help.");
    const portuguese = fakeContext();
    assert.equal(await main(["init", "--force=yes"], portuguese), 1);
    assert.equal(portuguese.logs.at(-1), "apontiq: A opção --force não recebe valor. Veja apontiq init --help.");
  });
});

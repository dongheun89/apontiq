import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import type { Classifier } from "../src/classify/classifier.ts";
import { runResolve } from "../src/commands/resolve.ts";
import { runStatus } from "../src/commands/status.ts";
import type { Classification } from "../src/domain/types.ts";
import type { GraphQL } from "../src/github/graphql.ts";
import type { PullRequestNode } from "../src/github/pull-requests.ts";
import type { Rest } from "../src/github/rest.ts";
import { main } from "../src/main.ts";
import { renderResolveMarkdown } from "../src/report/resolve-markdown.ts";
import { renderStatusMarkdown } from "../src/report/status-markdown.ts";
import { createCache } from "../src/store/cache.ts";
import { CODERABBIT_BODY, fakeContext, prNode, threadNode } from "./fixtures.ts";

const REPO = { owner: "acme", name: "api" };
const CODEX_P0 = "**<sub><sub>![P0 Badge](https://img.shields.io/badge/P0-red?style=flat)</sub></sub>  Unbounded export**\n\nThe loop has no cap.";
const CODEX_P2 = "**<sub><sub>![P2 Badge](https://img.shields.io/badge/P2-yellow?style=flat)</sub></sub>  Race on the lock**\n\nTake it earlier.";

function openPr(): PullRequestNode {
  return {
    ...prNode(7, "2026-12-01T00:00:00Z", [
      { ...threadNode("T_P0", [["chatgpt-codex-connector[bot]", CODEX_P0, "Bot"]]), path: "app/a.rb", line: 5 },
      { ...threadNode("T_P2", [["chatgpt-codex-connector[bot]", CODEX_P2, "Bot"]]), path: "app/b.rb", line: 9 },
      { ...threadNode("T_MAJOR", [["coderabbitai", CODERABBIT_BODY, "Bot"]]), path: "app/c.rb", line: 12 },
      { ...threadNode("T_HUMAN", [["bruno", CODEX_P0]]), path: "app/d.rb", line: 3 },
    ]),
    state: "OPEN",
    mergedAt: null,
  };
}

const THEMES: Record<string, Classification> = {
  T_P0: { theme: "sem-teto", newLabel: null, verdict: "sem_resposta" },
  T_P2: { theme: "corrida-lock", newLabel: null, verdict: "sem_resposta" },
  T_MAJOR: { theme: "logica-incorreta", newLabel: null, verdict: "sem_resposta" },
  T_HUMAN: { theme: "nomeacao-estilo", newLabel: null, verdict: "sem_resposta" },
};

const classifier: Classifier = {
  name: "fake:model",
  async classify(batch) {
    return new Map(batch.map((item) => [item.thread.id, THEMES[item.thread.id]!]));
  },
};

const fakeGraphQL = (node: PullRequestNode): GraphQL => (async () => ({ repository: { pullRequest: node } })) as GraphQL;

async function withCacheDir(fn: (dir: string) => Promise<void>): Promise<void> {
  const dir = await mkdtemp(join(tmpdir(), "apontiq-severity-"));
  try {
    await fn(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

const OPTIONS = { repo: REPO, number: 7, batchSize: 30, concurrency: 2, language: "pt-BR" as const };

describe("bot severity in status", () => {
  it("makes the top severity grave regardless of theme; the theme alone still decides the rest", async () => {
    await withCacheDir(async (dir) => {
      const report = await runStatus(OPTIONS, { graphql: fakeGraphQL(openPr()), classifier, cache: createCache(dir), log: () => {} });
      const byId = new Map(report.findings.map((finding) => [finding.threadId, finding]));

      assert.deepEqual(byId.get("T_P0")!.severity, { level: "maxima", label: "máxima (P0)" });
      assert.equal(byId.get("T_P0")!.grave, true, "sem-teto is not a grave theme, P0 is");
      assert.deepEqual(byId.get("T_P2")!.severity, { level: "media", label: "média (P2)" });
      assert.equal(byId.get("T_P2")!.grave, true, "corrida-lock is a grave theme even at P2");
      assert.deepEqual(byId.get("T_MAJOR")!.severity, { level: "alta", label: "alta (Major)" });
      assert.equal(byId.get("T_MAJOR")!.grave, false, "Major shows but does not make a finding grave");
      assert.equal(byId.get("T_HUMAN")!.severity, null, "a person pasting a badge is not a bot severity");
      assert.equal(byId.get("T_HUMAN")!.grave, false);
      assert.equal(report.summary.gravePending, 2);
      assert.equal(report.schemaVersion, 2);

      const markdown = renderStatusMarkdown(report, "pt-BR");
      assert.match(markdown, /- \*\*GRAVE\*\* · `sem-teto` · severidade máxima \(P0\) · `app\/a\.rb:5`/);
      assert.match(markdown, /- `logica-incorreta` · severidade alta \(Major\) · `app\/c\.rb:12`/);
      assert.doesNotMatch(markdown, /nomeacao-estilo` · severidade/);
    });
  });

  it("grave by severity needs no classifier", async () => {
    await withCacheDir(async (dir) => {
      const report = await runStatus(OPTIONS, { graphql: fakeGraphQL(openPr()), classifier: null, cache: createCache(dir), log: () => {} });
      assert.equal(report.summary.gravePending, 1);
      assert.equal(report.findings.find((finding) => finding.threadId === "T_P0")!.grave, true);
    });
  });

  it("--post fails on a pending P0 even without a grave theme", async () => {
    await withCacheDir(async (dir) => {
      const calls: Array<{ method: string; path: string; body: unknown }> = [];
      const ctx = fakeContext({
        env: { APONTIQ_CACHE_DIR: dir },
        git: async (args: string[]) => {
          if (args.includes("--show-toplevel")) throw new Error("not a repo");
          return "";
        },
        graphql: async () => fakeGraphQL(openPr()),
        rest: async () =>
          (async (method: string, path: string, body?: unknown) => {
            calls.push({ method, path, body });
            return {};
          }) as Rest,
      });
      assert.equal(await main(["status", "7", "--repo", "acme/api", "--no-classify", "--post"], ctx), 0, ctx.logs.join("\n"));
      assert.equal((calls[0]!.body as { state: string }).state, "failure");
      assert.match((calls[0]!.body as { description: string }).description, /^1 grave pendente · /);
    });
  });

  it("--json carries severity on every finding", async () => {
    await withCacheDir(async (dir) => {
      const ctx = fakeContext({
        env: { APONTIQ_CACHE_DIR: dir },
        git: async () => "",
        graphql: async () => fakeGraphQL(openPr()),
      });
      assert.equal(await main(["status", "7", "--repo", "acme/api", "--no-classify", "--json"], ctx), 0, ctx.logs.join("\n"));
      const json = JSON.parse(ctx.out.join(""));
      assert.equal(json.schemaVersion, 2);
      assert.deepEqual(
        json.findings.map((finding: { threadId: string; severity: unknown }) => [finding.threadId, finding.severity]).sort(),
        [
          ["T_HUMAN", null],
          ["T_MAJOR", { level: "alta", label: "alta (Major)" }],
          ["T_P0", { level: "maxima", label: "máxima (P0)" }],
          ["T_P2", { level: "media", label: "média (P2)" }],
        ],
      );
    });
  });
});

describe("bot severity in resolve", () => {
  it("shows the item's highest severity, on the thread and in the markdown", async () => {
    await withCacheDir(async (dir) => {
      const brief = await runResolve(OPTIONS, { graphql: fakeGraphQL(openPr()), classifier, cache: createCache(dir), log: () => {} });
      const p0 = brief.items.find((item) => item.threads[0]!.threadId === "T_P0")!;
      assert.equal(p0.grave, true);
      assert.deepEqual(p0.severity, { level: "maxima", label: "máxima (P0)" });
      assert.deepEqual(p0.threads[0]!.severity, p0.severity);
      assert.equal(brief.items.find((item) => item.threads[0]!.threadId === "T_HUMAN")!.severity, null);
      assert.match(renderResolveMarkdown(brief, "pt-BR"), /### \d+\. \*\*GRAVE\*\* · `sem-teto` · severidade máxima \(P0\)/);
    });
  });
});

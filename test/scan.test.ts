import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import type { Classifier } from "../src/classify/classifier.ts";
import { createClaudeCodeClassifier } from "../src/classify/claude-code.ts";
import { runScan } from "../src/commands/scan.ts";
import { TAXONOMY_VERSION } from "../src/domain/taxonomy.ts";
import type { Classification } from "../src/domain/types.ts";
import { createGraphQL, resolveGitHubToken, type GraphQL } from "../src/github/graphql.ts";
import { pullRequestsInWindow, syncMergedHistory } from "../src/github/merged-history.ts";
import { fetchPullRequest, type PullRequestNode } from "../src/github/pull-requests.ts";
import { prNode, threadNode } from "./fixtures.ts";
import { createCache, type PullRequestHistory } from "../src/store/cache.ts";
import { renderMarkdown } from "../src/report/markdown.ts";

/** Serves pages of PR nodes, newest first, and records the cursors asked for. */
function fakeGraphQL(pages: PullRequestNode[][]): GraphQL & { cursors: unknown[] } {
  const cursors: unknown[] = [];
  const graphql = (async (_query: string, variables: Record<string, unknown>) => {
    cursors.push(variables.cursor);
    const index = variables.cursor ? Number(variables.cursor) : 0;
    return {
      repository: {
        pullRequests: {
          pageInfo: { hasNextPage: index + 1 < pages.length, endCursor: String(index + 1) },
          nodes: pages[index] ?? [],
        },
      },
    };
  }) as GraphQL & { cursors: unknown[] };
  graphql.cursors = cursors;
  return graphql;
}

/** Syncs an empty history, as a first scan does, and returns the PRs of the window. */
async function firstSync(graphql: GraphQL, options: { since: Date; maxPrs?: number; onPage?: (order: string, read: number, oldest?: string) => void }) {
  const history: PullRequestHistory = { pullRequests: new Map(), progress: null };
  await syncMergedHistory(graphql, { owner: "acme", name: "api" }, history, { ...options, save: async () => {} });
  return pullRequestsInWindow(history, options.since, options.maxPrs);
}

describe("syncMergedHistory on a first scan", () => {
  it("pages until the window starts and normalizes nodes", async () => {
    const graphql = fakeGraphQL([
      [prNode(3, "2026-11-20T00:00:00Z", [threadNode("T1", [["coderabbitai", "N+1", "Bot"]]), { ...threadNode("T0", []) }])],
      [prNode(2, "2026-11-10T00:00:00Z"), prNode(1, "2026-01-01T00:00:00Z")],
      [prNode(0, "2025-12-01T00:00:00Z")],
    ]);
    const prs = await firstSync(graphql, { since: new Date("2026-06-01T00:00:00Z") });
    assert.deepEqual(prs.map((pr) => pr.number), [3, 2]);
    assert.deepEqual(graphql.cursors, [null, "1"]);
    assert.equal(prs[0]!.threads.length, 1, "threads without comments are dropped");
    assert.equal(prs[0]!.threads[0]!.comments[0]!.authorIsBot, true);
    assert.equal(prs[0]!.commitShas[0], "a1b2c3d4e5f60718293a4b5c6d7e8f9012345678");
  });

  it("honors maxPrs", async () => {
    const graphql = fakeGraphQL([[prNode(3, "2026-11-20T00:00:00Z"), prNode(2, "2026-11-10T00:00:00Z")]]);
    const prs = await firstSync(graphql, { since: new Date("2026-01-01"), maxPrs: 1 });
    assert.deepEqual(prs.map((pr) => pr.number), [3]);
  });

  it("counts every PR read and stops at the page that reaches maxPrs", async () => {
    const graphql = fakeGraphQL([
      [prNode(6, "2026-11-21T00:00:00Z"), prNode(5, "2026-11-20T00:00:00Z")],
      [prNode(4, "2026-11-19T00:00:00Z"), prNode(3, "2026-11-18T00:00:00Z")],
      [prNode(2, "2026-11-10T00:00:00Z"), prNode(1, "2026-11-09T00:00:00Z")],
    ]);
    const seen: number[] = [];
    const prs = await firstSync(graphql, { since: new Date("2026-01-01"), maxPrs: 3, onPage: (_order, read) => void seen.push(read) });
    assert.deepEqual(seen, [2, 4]);
    assert.deepEqual(prs.map((pr) => pr.number), [6, 5, 4]);
  });
});

describe("syncMergedHistory progress", () => {
  const dates = async (pages: Parameters<typeof fakeGraphQL>[0]) => {
    const seen: Array<[number, string | undefined]> = [];
    await firstSync(fakeGraphQL(pages), { since: new Date("2026-06-01T00:00:00Z"), onPage: (_order, read, oldest) => void seen.push([read, oldest]) });
    return seen;
  };

  it("reports the oldest PR inside the window when a page crosses its start", async () => {
    const seen = await dates([[prNode(3, "2026-11-20T00:00:00Z"), prNode(2, "2026-06-01T00:00:00Z"), prNode(1, "2026-05-31T23:59:59Z")]]);
    assert.deepEqual(seen, [[3, "2026-06-01T00:00:00Z"]]);
  });

  it("keeps the date of the earlier page when the next one is all before the window", async () => {
    const seen = await dates([
      [prNode(4, "2026-11-20T00:00:00Z"), prNode(3, "2026-11-10T00:00:00Z")],
      [prNode(2, "2026-05-02T00:00:00Z"), prNode(1, "2026-05-01T00:00:00Z")],
    ]);
    assert.deepEqual(seen, [[2, "2026-11-10T00:00:00Z"], [4, "2026-11-10T00:00:00Z"]]);
  });

  it("reports no date when no PR read is inside the window", async () => {
    assert.deepEqual(await dates([[prNode(1, "2026-05-01T00:00:00Z")]]), [[1, undefined]]);
  });
});

describe("GitHub not-found errors in pt-BR", () => {
  const repo = { owner: "acme", name: "api" };
  it("maps a missing PR and a missing repository", async () => {
    const missing = (message: string) => (async () => Promise.reject(new Error(message))) as GraphQL;
    await assert.rejects(fetchPullRequest(missing("Could not resolve to a PullRequest with the number of 99999."), repo, 99999), /^Error: PR #99999 não encontrado em acme\/api\.$/);
    await assert.rejects(fetchPullRequest(missing("Could not resolve to a Repository with the name 'acme/api'."), repo, 1), /Repositório não encontrado ou sem acesso: acme\/api/);
    await assert.rejects(fetchPullRequest(missing("boom"), repo, 1), /boom/);
  });
});

describe("createGraphQL", () => {
  it("retries 502 and surfaces GraphQL errors", async () => {
    const responses = [
      new Response("bad gateway", { status: 502 }),
      new Response(JSON.stringify({ errors: [{ message: "Could not resolve to a Repository" }] }), { status: 200 }),
    ];
    const graphql = createGraphQL("tok", { fetch: async () => responses.shift()!, sleep: async () => {} });
    await assert.rejects(graphql("query{}", {}), /Could not resolve to a Repository/);
    assert.equal(responses.length, 0);
  });

  it("prefers GH_TOKEN, then the gh login", async () => {
    assert.equal(await resolveGitHubToken({ GH_TOKEN: "env" }, async () => "gh"), "env");
    assert.equal(await resolveGitHubToken({}, async () => "gh\n"), "gh");
    await assert.rejects(resolveGitHubToken({}, async () => Promise.reject(new Error("no gh"))), /gh auth login/);
  });
});

describe("runScan", () => {
  it("classifies only what the cache lacks and builds the report", async () => {
    const dir = await mkdtemp(join(tmpdir(), "apontiq-scan-"));
    try {
      const graphql = fakeGraphQL([
        [
          prNode(2, "2026-11-20T00:00:00Z", [
            threadNode("T1", [["coderabbitai", "N+1 no loop", "Bot"], ["ana", "corrigido em a1b2c3d"]]),
            threadNode("T2", [["bruno", "vaza dado de outro tenant"]]),
          ]),
        ],
      ]);
      const calls: string[][] = [];
      const classifier: Classifier = {
        name: "fake:model",
        async classify(batch) {
          calls.push(batch.map((item) => item.thread.id));
          const themes: Record<string, Classification> = {
            T1: { theme: "n-mais-1", newLabel: null, verdict: "aceite" },
            T2: { theme: "autorizacao-tenant", newLabel: null, verdict: "sem_resposta" },
          };
          return new Map(batch.map((item) => [item.thread.id, themes[item.thread.id]!]));
        },
      };
      const options = {
        repo: { owner: "acme", name: "api" },
        since: new Date("2026-06-01T00:00:00Z"),
        until: new Date("2026-12-06T00:00:00Z"),
        batchSize: 1,
        concurrency: 2,
        reclassify: false,
      };
      const cache = createCache(dir);
      const logs: string[] = [];

      const first = await runScan(options, { graphql, classifier, cache, log: (line) => logs.push(line), language: "pt-BR" });
      assert.deepEqual(calls.flat().sort(), ["T1", "T2"]);
      assert.equal(first.classified, 2);
      assert.equal(first.closure.corrigido, 1);
      assert.equal(first.graveIgnored.threads, 1);
      assert.deepEqual(first.classifiers, ["fake:model"]);

      const stored = JSON.parse(await readFile(join(dir, "classifications.json"), "utf8"));
      assert.equal(stored.T2.theme, "autorizacao-tenant");
      assert.equal(stored.T2.taxonomyVersion, 1);

      calls.length = 0;
      const second = await runScan(options, { graphql, classifier, cache, log: () => {}, language: "pt-BR" });
      assert.deepEqual(calls, [], "cached threads are not sent again");
      assert.equal(second.classified, 2);

      await runScan({ ...options, reclassify: true }, { graphql, classifier, cache, log: () => {}, language: "pt-BR" });
      assert.deepEqual(calls.flat().sort(), ["T1", "T2"]);

      const bare = await runScan(options, { graphql, classifier: null, cache: createCache(join(dir, "other")), log: () => {}, language: "pt-BR" });
      assert.equal(bare.classified, 0);
      assert.equal(bare.threads, 2);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("keeps the first pages of each PR and says in the report how many PRs were cut", async () => {
    const dir = await mkdtemp(join(tmpdir(), "apontiq-scan-"));
    try {
      const manyThreads = prNode(3, "2026-11-21T00:00:00Z", [threadNode("T1", [["bruno", "sem limite"]])]);
      manyThreads.reviewThreads.pageInfo = { hasNextPage: true, endCursor: "next" };
      const longThread = threadNode("T2", [["bruno", "nome ruim"]]);
      longThread.comments.pageInfo = { hasNextPage: true, endCursor: "next" };
      const manyComments = prNode(2, "2026-11-20T00:00:00Z", [longThread]);
      const whole = prNode(1, "2026-11-19T00:00:00Z", [threadNode("T3", [["bruno", "log faltando"]])]);
      const graphql = fakeGraphQL([[manyThreads, manyComments, whole]]);
      const options = {
        repo: { owner: "acme", name: "api" },
        since: new Date("2026-06-01T00:00:00Z"),
        until: new Date("2026-12-06T00:00:00Z"),
        batchSize: 10,
        concurrency: 1,
        reclassify: false,
      };

      const report = await runScan(options, { graphql, classifier: null, cache: createCache(dir), log: () => {}, language: "pt-BR" });

      assert.deepEqual(graphql.cursors, [null], "the scan asks for no extra pages");
      assert.equal(report.truncatedPullRequests, 2);
      assert.match(renderMarkdown(report, "pt-BR"), /2 PRs tinham mais threads, comentários ou commits do que o scan lê/);

      const single = await runScan(options, { graphql: fakeGraphQL([[manyThreads]]), classifier: null, cache: createCache(join(dir, "single")), log: () => {}, language: "pt-BR" });
      assert.match(renderMarkdown(single, "pt-BR"), /1 PR tinha mais threads, comentários ou commits do que o scan lê/);
      const none = await runScan(options, { graphql: fakeGraphQL([[whole]]), classifier: null, cache: createCache(join(dir, "none")), log: () => {}, language: "pt-BR" });
      assert.doesNotMatch(renderMarkdown(none, "pt-BR"), /do que o scan lê/);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("finishes when GitHub can no longer return the account of a commit's author, and leaves that commit with no author", async () => {
    const dir = await mkdtemp(join(tmpdir(), "apontiq-scan-"));
    try {
      const gone = "9e8d7c6b5a4f30211f0e9d8c7b6a5f4e3d2c1b0a";
      const nodes = [5, 4, 3, 2, 1].map((number) => prNode(number, `2026-11-2${number}T00:00:00Z`, [threadNode(`T${number}`, [["bruno", "renomeie"]])]));
      nodes[4]!.commits.nodes = [{ commit: { oid: gone, author: { user: null } } }];
      const path = ["repository", "pullRequests", "nodes", 4, "commits", "nodes", 0, "commit", "author", "user"];
      const notFound = { type: "NOT_FOUND", path, locations: [{ line: 7, column: 30 }], message: "Not Found" };
      const payload = { data: { repository: { pullRequests: { pageInfo: { hasNextPage: false, endCursor: null }, nodes } } }, errors: [notFound, notFound] };
      const graphql = createGraphQL("tok", { fetch: async () => Response.json(payload), sleep: async () => {} });
      const options = {
        repo: { owner: "acme", name: "api" },
        since: new Date("2026-06-01T00:00:00Z"),
        until: new Date("2026-12-06T00:00:00Z"),
        batchSize: 10,
        concurrency: 1,
        reclassify: false,
      };

      const report = await runScan(options, { graphql, classifier: null, cache: createCache(dir), log: () => {}, language: "pt-BR" });

      assert.equal(report.threads, 5);
      const cached = new Map((await createCache(dir).loadPullRequests())?.map((pr) => [pr.number, pr]));
      assert.deepEqual(cached.get(1)?.commitShas, [gone]);
      assert.deepEqual(cached.get(1)?.commitAuthors, {});
      assert.deepEqual(cached.get(5)?.commitAuthors, { a1b2c3d4e5f60718293a4b5c6d7e8f9012345678: "ana" });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("stops at the first batch with the login message and caches nothing when claude is not logged in", async () => {
    const dir = await mkdtemp(join(tmpdir(), "apontiq-scan-"));
    try {
      const graphql = fakeGraphQL([[prNode(2, "2026-11-20T00:00:00Z", [threadNode("T1", [["bruno", "renomeie"]]), threadNode("T2", [["bruno", "vaza dado"]])])]]);
      let calls = 0;
      const classifier = createClaudeCodeClassifier({
        model: "haiku",
        run: async () => {
          calls += 1;
          return { code: 1, stdout: JSON.stringify({ is_error: true, result: "Not logged in · Please run /login" }), stderr: "" };
        },
      });
      const options = {
        repo: { owner: "acme", name: "api" },
        since: new Date("2026-06-01T00:00:00Z"),
        until: new Date("2026-12-06T00:00:00Z"),
        batchSize: 1,
        concurrency: 2,
        reclassify: false,
      };
      await assert.rejects(
        runScan(options, { graphql, classifier, cache: createCache(dir), log: () => {}, language: "pt-BR" }),
        /Rode `claude` para entrar com a sua assinatura, ou use `--no-classify`/,
      );
      assert.equal(calls, 1);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("measures the preflight runs recorded in the cache", async () => {
    const dir = await mkdtemp(join(tmpdir(), "apontiq-scan-"));
    try {
      const graphql = fakeGraphQL([[prNode(2, "2026-11-20T00:00:00Z", [threadNode("T1", [["coderabbitai", "N+1 no loop", "Bot"]])])]]);
      const classifier: Classifier = {
        name: "fake:model",
        async classify(batch) {
          return new Map(batch.map((item) => [item.thread.id, { theme: "n-mais-1", newLabel: null, verdict: "sem_resposta" } as Classification]));
        },
      };
      const cache = createCache(dir);
      await cache.appendPreflightRun({
        at: "2026-11-19T00:00:00Z",
        branch: "feature-2",
        headSha: "f".repeat(40),
        base: "origin/main",
        themes: ["n-mais-1"],
        predictions: [{ theme: "n-mais-1", prefix: "app/models" }],
      });
      const options = {
        repo: { owner: "acme", name: "api" },
        since: new Date("2026-06-01T00:00:00Z"),
        until: new Date("2026-12-06T00:00:00Z"),
        batchSize: 10,
        concurrency: 1,
        reclassify: false,
      };

      const report = await runScan(options, { graphql, classifier, cache, log: () => {}, language: "pt-BR" });

      assert.equal(report.preflight.runs, 1);
      assert.deepEqual(report.preflight.withPreflight.map((pr) => [pr.number, pr.hits]), [[2, ["n-mais-1"]]]);
      assert.deepEqual(report.preflight.themes[0]!.withPreflight, { prs: 1, appeared: 1 });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("classifies again a thread bots and people replied to whose cached entry has no people-only verdict, for the Placar", async () => {
    const dir = await mkdtemp(join(tmpdir(), "apontiq-scan-"));
    try {
      const mixed = threadNode("T1", [["coderabbitai", "N+1 no loop", "Bot"], ["bruno", "vou verificar"], ["github-actions", "Corrigido.", "Bot"]]);
      const graphql = fakeGraphQL([[prNode(2, "2026-11-20T00:00:00Z", [mixed])]]);
      const calls: string[][] = [];
      const classifier: Classifier = {
        name: "fake:model",
        async classify(batch) {
          calls.push(batch.map((item) => item.thread.id));
          return new Map(batch.map((item): [string, Classification] => [item.thread.id, { theme: "n-mais-1", newLabel: null, verdict: "aceite", peopleVerdict: "ambigua" }]));
        },
      };
      const cache = createCache(dir);
      const old = { theme: "n-mais-1", newLabel: null, verdict: "aceite" as const, classifier: "old:model", taxonomyVersion: TAXONOMY_VERSION, classifiedAt: "2026-11-21T00:00:00.000Z" };
      await cache.saveClassifications({ T1: { ...old, replies: "2:2026-11-01T00:00:00Z" } });
      const options = {
        repo: { owner: "acme", name: "api" },
        since: new Date("2026-06-01T00:00:00Z"),
        until: new Date("2026-12-06T00:00:00Z"),
        batchSize: 10,
        concurrency: 1,
        reclassify: false,
      };

      const report = await runScan(options, { graphql, classifier, cache, log: () => {}, language: "pt-BR" });

      assert.deepEqual(calls, [["T1"]]);
      assert.equal(report.closure.corrigido, 1, "the closure section reads the full verdict");
      assert.equal(report.reviewerScorecard[0]!.closure.corrigido, 0);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

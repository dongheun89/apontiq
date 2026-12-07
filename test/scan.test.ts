import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import type { Classifier } from "../src/classify/classifier.ts";
import { runScan } from "../src/commands/scan.ts";
import type { Classification } from "../src/domain/types.ts";
import { createGraphQL, resolveGitHubToken, type GraphQL } from "../src/github/graphql.ts";
import { fetchMergedPullRequests, type PullRequestNode } from "../src/github/pull-requests.ts";
import { createCache } from "../src/store/cache.ts";

function prNode(number: number, createdAt: string, threads: PullRequestNode["reviewThreads"]["nodes"] = []): PullRequestNode {
  return {
    number,
    title: `PR ${number}`,
    url: `https://github.com/acme/api/pull/${number}`,
    createdAt,
    mergedAt: createdAt,
    author: { login: "ana", __typename: "User" },
    commits: { nodes: [{ commit: { oid: "A1B2C3D4E5F60718293A4B5C6D7E8F9012345678" } }] },
    reviewThreads: { nodes: threads },
  };
}

function threadNode(id: string, bodies: Array<[string, string, string?]>) {
  return {
    id,
    isResolved: false,
    isOutdated: false,
    path: "app/models/user.rb",
    line: 3,
    comments: {
      nodes: bodies.map(([login, body, typename]) => ({
        url: `https://github.com/acme/api/pull/1#${id}`,
        body,
        createdAt: "2026-11-01T00:00:00Z",
        author: { login, __typename: typename ?? "User" },
      })),
    },
  };
}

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

describe("fetchMergedPullRequests", () => {
  it("pages until the window starts and normalizes nodes", async () => {
    const graphql = fakeGraphQL([
      [prNode(3, "2026-11-20T00:00:00Z", [threadNode("T1", [["coderabbitai", "N+1", "Bot"]]), { ...threadNode("T0", []) }])],
      [prNode(2, "2026-11-10T00:00:00Z"), prNode(1, "2026-01-01T00:00:00Z")],
      [prNode(0, "2025-12-01T00:00:00Z")],
    ]);
    const prs = await fetchMergedPullRequests(graphql, { owner: "acme", name: "api" }, { since: new Date("2026-06-01T00:00:00Z") });
    assert.deepEqual(prs.map((pr) => pr.number), [3, 2]);
    assert.deepEqual(graphql.cursors, [null, "1"]);
    assert.equal(prs[0]!.threads.length, 1, "threads without comments are dropped");
    assert.equal(prs[0]!.threads[0]!.comments[0]!.authorIsBot, true);
    assert.equal(prs[0]!.commitShas[0], "a1b2c3d4e5f60718293a4b5c6d7e8f9012345678");
  });

  it("honors maxPrs", async () => {
    const graphql = fakeGraphQL([[prNode(3, "2026-11-20T00:00:00Z"), prNode(2, "2026-11-10T00:00:00Z")]]);
    const prs = await fetchMergedPullRequests(graphql, { owner: "acme", name: "api" }, { since: new Date("2026-01-01"), maxPrs: 1 });
    assert.deepEqual(prs.map((pr) => pr.number), [3]);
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

      const first = await runScan(options, { graphql, classifier, cache, log: (line) => logs.push(line) });
      assert.deepEqual(calls.flat().sort(), ["T1", "T2"]);
      assert.equal(first.classified, 2);
      assert.equal(first.closure.corrigido, 1);
      assert.equal(first.graveIgnored.threads, 1);
      assert.deepEqual(first.classifiers, ["fake:model"]);

      const stored = JSON.parse(await readFile(join(dir, "classifications.json"), "utf8"));
      assert.equal(stored.T2.theme, "autorizacao-tenant");
      assert.equal(stored.T2.taxonomyVersion, 1);

      calls.length = 0;
      const second = await runScan(options, { graphql, classifier, cache, log: () => {} });
      assert.deepEqual(calls, [], "cached threads are not sent again");
      assert.equal(second.classified, 2);

      await runScan({ ...options, reclassify: true }, { graphql, classifier, cache, log: () => {} });
      assert.deepEqual(calls.flat().sort(), ["T1", "T2"]);

      const bare = await runScan(options, { graphql, classifier: null, cache: createCache(join(dir, "other")), log: () => {} });
      assert.equal(bare.classified, 0);
      assert.equal(bare.threads, 2);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { runReply } from "../src/commands/reply.ts";
import { runStatus } from "../src/commands/status.ts";
import { findingShortId } from "../src/domain/finding.ts";
import type { GraphQL } from "../src/github/graphql.ts";
import {
  PULL_REQUEST_COMMITS_QUERY,
  PULL_REQUEST_QUERY,
  PULL_REQUEST_THREADS_QUERY,
  THREAD_COMMENTS_QUERY,
  fetchPullRequest,
  type PullRequestNode,
} from "../src/github/pull-requests.ts";
import { createCache } from "../src/store/cache.ts";
import { prNode, threadNode } from "./fixtures.ts";

const REPO = { owner: "acme", name: "api" };
const NEW_SHA = "a1b2c3d4e5f60718293a4b5c6d7e8f9012345678";
const OLD_SHA = "0ff1ce0ff1ce0ff1ce0ff1ce0ff1ce0ff1ce0ff1";

const page = (hasNextPage: boolean, endCursor: string | null) => ({ hasNextPage, endCursor });

/**
 * PR #7 split across two pages of everything: threads (T_FIRST, then T_LAST),
 * the comments of T_FIRST (the "Corrigido em" reply is on the 2nd page) and
 * commits (the old commit it cites is on the 2nd page, read backwards).
 */
function pagedGraphQL(): GraphQL & { queries: string[] } {
  const first = threadNode("T_FIRST", [["coderabbitai", "**Vaza dado de outro tenant**", "Bot"]]);
  first.comments.pageInfo = page(true, "comments-1");
  const node: PullRequestNode = {
    ...prNode(7, "2026-12-01T00:00:00Z", [first]),
    state: "OPEN",
    mergedAt: null,
    commits: { pageInfo: { hasPreviousPage: true, startCursor: "commits-1" }, nodes: [{ commit: { oid: NEW_SHA.toUpperCase(), author: { user: { login: "carla" } } } }] },
  };
  node.reviewThreads.pageInfo = page(true, "threads-1");

  const queries: string[] = [];
  const graphql = (async (query: string, variables: Record<string, unknown>) => {
    switch (query) {
      case PULL_REQUEST_QUERY:
        queries.push("pr");
        assert.equal(variables.number, 7);
        return { repository: { pullRequest: node } };
      case PULL_REQUEST_THREADS_QUERY:
        queries.push("threads");
        assert.deepEqual(variables, { owner: "acme", name: "api", number: 7, cursor: "threads-1" });
        return { repository: { pullRequest: { reviewThreads: { pageInfo: page(false, null), nodes: [threadNode("T_LAST", [["bruno", "sem limite"]])] } } } };
      case THREAD_COMMENTS_QUERY: {
        queries.push("comments");
        assert.deepEqual(variables, { id: "T_FIRST", cursor: "comments-1" });
        const reply = threadNode("x", [["ana", `Corrigido em ${OLD_SHA.slice(0, 7)}.`]]).comments.nodes;
        return { node: { comments: { pageInfo: page(false, null), nodes: reply } } };
      }
      case PULL_REQUEST_COMMITS_QUERY:
        queries.push("commits");
        assert.deepEqual(variables, { owner: "acme", name: "api", number: 7, cursor: "commits-1" });
        return {
          repository: {
            pullRequest: { commits: { pageInfo: { hasPreviousPage: false, startCursor: null }, nodes: [{ commit: { oid: OLD_SHA, author: { user: null } } }] } },
          },
        };
      default:
        throw new Error(`unexpected query ${query}`);
    }
  }) as GraphQL & { queries: string[] };
  graphql.queries = queries;
  return graphql;
}

const memoryCache = () => createCache("/nonexistent/apontiq-test-cache");

describe("fetchPullRequest pagination", () => {
  it("reads every page of threads, of a thread's comments and of commits", async () => {
    const graphql = pagedGraphQL();
    const pr = await fetchPullRequest(graphql, REPO, 7);
    assert.deepEqual(pr.threads.map((thread) => thread.id), ["T_FIRST", "T_LAST"]);
    assert.equal(pr.threads[0]!.comments.length, 2);
    assert.match(pr.threads[0]!.comments[1]!.body, /Corrigido em 0ff1ce0/);
    assert.deepEqual(pr.commitShas, [OLD_SHA, NEW_SHA], "oldest commit first, as GitHub lists them");
    assert.deepEqual(graphql.queries.sort(), ["comments", "commits", "pr", "threads"]);
  });

  it("keeps the GitHub author of each commit, on every page, and leaves out commits with no linked account", async () => {
    assert.match(PULL_REQUEST_QUERY, /commit \{ oid author \{ user \{ login \} \} \}/);
    assert.match(PULL_REQUEST_COMMITS_QUERY, /commit \{ oid author \{ user \{ login \} \} \}/);
    const pr = await fetchPullRequest(pagedGraphQL(), REPO, 7);
    assert.deepEqual(pr.commitAuthors, { [NEW_SHA]: "carla" });
  });

  it("asks nothing more when the first page has everything", async () => {
    const calls: string[] = [];
    const node = prNode(8, "2026-12-01T00:00:00Z", [threadNode("T", [["bruno", "oi"]])]);
    const onePage = (async (query: string, variables: Record<string, unknown>) => {
      calls.push(query);
      return { repository: { pullRequest: { ...node, number: variables.number } } };
    }) as GraphQL;
    await fetchPullRequest(onePage, REPO, 8);
    assert.deepEqual(calls, [PULL_REQUEST_QUERY]);
  });
});

describe("status and reply over a paged PR", () => {
  it("status sees the last thread and closes the finding by a commit of the 2nd page", async () => {
    const report = await runStatus(
      { repo: REPO, number: 7, batchSize: 30, concurrency: 1 },
      { graphql: pagedGraphQL(), classifier: null, cache: memoryCache(), log: () => {} },
    );
    const byThread = new Map(report.findings.map((finding) => [finding.threadId, finding]));
    assert.equal(byThread.get("T_FIRST")?.state, "corrigido");
    assert.equal(byThread.get("T_LAST")?.state, "pendente");
  });

  it("reply accepts the SHA of a commit on the 2nd page", async () => {
    const result = await runReply(
      { repo: REPO, number: 7, id: findingShortId("T_LAST"), decision: { kind: "fixed", sha: OLD_SHA.slice(0, 7) }, dryRun: true },
      { graphql: pagedGraphQL(), log: () => {} },
    );
    assert.equal(result.body, `Corrigido em ${OLD_SHA.slice(0, 7)}.`);
  });
});

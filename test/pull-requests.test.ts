import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { runReply } from "../src/commands/reply.ts";
import { runStatus } from "../src/commands/status.ts";
import { findingShortId } from "../src/domain/finding.ts";
import { createGraphQL, type GraphQL } from "../src/github/graphql.ts";
import {
  HEAD_PULL_REQUESTS_QUERY,
  MERGED_PRS_QUERY,
  PULL_REQUEST_COMMITS_QUERY,
  PULL_REQUEST_QUERY,
  PULL_REQUEST_THREADS_QUERY,
  THREAD_COMMENTS_QUERY,
  fetchPullRequest,
  type HeadPullRequestNode,
  type PullRequestNode,
} from "../src/github/pull-requests.ts";
import { errorText } from "../src/i18n/localized-error.ts";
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
      { repo: REPO, number: 7, batchSize: 30, concurrency: 1, language: "pt-BR" },
      { graphql: pagedGraphQL(), classifier: null, cache: memoryCache(), log: () => {} },
    );
    const byThread = new Map(report.findings.map((finding) => [finding.threadId, finding]));
    assert.equal(byThread.get("T_FIRST")?.state, "corrigido");
    assert.equal(byThread.get("T_LAST")?.state, "pendente");
  });

  it("reply accepts the SHA of a commit on the 2nd page", async () => {
    const result = await runReply(
      { repo: REPO, number: 7, id: findingShortId("T_LAST"), decision: { kind: "fixed", sha: OLD_SHA.slice(0, 7) }, dryRun: true, language: "pt-BR" },
      { graphql: pagedGraphQL(), log: () => {} },
    );
    assert.equal(result.body, `Corrigido em ${OLD_SHA.slice(0, 7)}.`);
  });
});

const GONE_SHA = "9e8d7c6b5a4f30211f0e9d8c7b6a5f4e3d2c1b0a";

/** GitHub's error for a commit email linked to an account it can no longer return (suspended or deleted); the field comes back null. */
const accountGone = (path: Array<string | number>) => ({ type: "NOT_FOUND", path, locations: [{ line: 7, column: 30 }], message: "Not Found" });

const commitUserPath = (index: number) => ["repository", "pullRequest", "commits", "nodes", index, "commit", "author", "user"];

/** createGraphQL over a fetch that answers each request with the next payload. */
function serving(...payloads: unknown[]): GraphQL {
  const fetch = (async () => Response.json(payloads.shift())) as unknown as typeof globalThis.fetch;
  return createGraphQL("tok", { fetch, sleep: async () => {} });
}

/**
 * PR #7 by ana, as GitHub answers it: the first page has GONE_SHA, whose account is gone,
 * and carla's NEW_SHA; the 2nd commits page has OLD_SHA, whose account is gone too.
 */
function goneAuthorPages(threads: PullRequestNode["reviewThreads"]["nodes"] = []) {
  const node: PullRequestNode = {
    ...prNode(7, "2026-12-01T00:00:00Z", threads),
    state: "OPEN",
    mergedAt: null,
    commits: {
      pageInfo: { hasPreviousPage: true, startCursor: "commits-1" },
      nodes: [{ commit: { oid: GONE_SHA, author: { user: null } } }, { commit: { oid: NEW_SHA, author: { user: { login: "carla" } } } }],
    },
  };
  const older = { commits: { pageInfo: { hasPreviousPage: false, startCursor: null }, nodes: [{ commit: { oid: OLD_SHA, author: { user: null } } }] } };
  return {
    node,
    pages: [
      { data: { repository: { pullRequest: node } }, errors: [accountGone(commitUserPath(0))] },
      { data: { repository: { pullRequest: older } }, errors: [accountGone(commitUserPath(0))] },
    ],
  };
}

describe("a commit author GitHub can no longer return", () => {
  it("reads the PR on every commits page and leaves that commit with no author", async () => {
    const pr = await fetchPullRequest(serving(...goneAuthorPages().pages), REPO, 7);
    assert.deepEqual(pr.commitShas, [OLD_SHA, GONE_SHA, NEW_SHA]);
    assert.deepEqual(pr.commitAuthors, { [NEW_SHA]: "carla" });
  });

  it("lets status close by that SHA only on the PR author's reply", async () => {
    const fixed = `Corrigido em ${GONE_SHA.slice(0, 7)}.`;
    const { pages } = goneAuthorPages([
      threadNode("T_AUTHOR", [["coderabbitai", "**Vaza dado de outro tenant**", "Bot"], ["ana", fixed]]),
      threadNode("T_PEER", [["coderabbitai", "**N+1 no loop**", "Bot"], ["bruno", fixed]]),
    ]);
    const report = await runStatus(
      { repo: REPO, number: 7, batchSize: 30, concurrency: 1, language: "pt-BR" },
      { graphql: serving(...pages), classifier: null, cache: memoryCache(), log: () => {} },
    );
    const byThread = new Map(report.findings.map((finding) => [finding.threadId, finding.state]));
    assert.equal(byThread.get("T_AUTHOR"), "corrigido");
    assert.equal(byThread.get("T_PEER"), "pendente");
  });

  it("still fails on any other error, on errors with no data and on queries that do not expect it", async () => {
    const { node } = goneAuthorPages();
    node.commits.pageInfo = { hasPreviousPage: false, startCursor: null };
    const data = { repository: { pullRequest: node } };
    const answering = (...errors: unknown[]) => serving({ data, errors });

    await assert.rejects(fetchPullRequest(answering({ ...accountGone(commitUserPath(0)), type: "FORBIDDEN" }), REPO, 7), /^GitHubError: Not Found$/);
    await assert.rejects(fetchPullRequest(answering(accountGone(["repository", "pullRequest", "author"])), REPO, 7), /^GitHubError: Not Found$/);
    await assert.rejects(fetchPullRequest(answering(accountGone(commitUserPath(0).slice(0, -1))), REPO, 7), /^GitHubError: Not Found$/);
    await assert.rejects(fetchPullRequest(answering({ message: "Not Found" }), REPO, 7), /^GitHubError: Not Found$/);
    await assert.rejects(
      fetchPullRequest(answering(accountGone(commitUserPath(0)), { type: "INTERNAL", message: "Something went wrong" }), REPO, 7),
      /^GitHubError: Not Found; Something went wrong$/,
    );
    await assert.rejects(fetchPullRequest(serving({ data: null, errors: [accountGone(commitUserPath(0))] }), REPO, 7), /^GitHubError: Not Found$/);
    await assert.rejects(answering(accountGone(commitUserPath(0)))("query { viewer { login } }", {}), /^GitHubError: Not Found$/);
  });
});

describe("other open PRs on the head commit", () => {
  const STACKED_SHA = "c0ffeec0ffeec0ffeec0ffeec0ffeec0ffeec0ff";
  const listed = (number: number, headRefOid: string, extra: Partial<HeadPullRequestNode> = {}): HeadPullRequestNode => ({
    number,
    state: "OPEN",
    headRefOid,
    baseRepository: { nameWithOwner: "acme/api" },
    ...extra,
  });

  const lastPage = (nodes: HeadPullRequestNode[]) => ({ pageInfo: page(false, null), nodes });

  /** Open PR #7 on NEW_SHA, with what GitHub lists next to its head commit (C_HEAD) and its head branch (R_HEAD). */
  function headNode(byCommit: HeadPullRequestNode[], byRef: HeadPullRequestNode[] = []): PullRequestNode {
    return {
      ...prNode(7, "2026-12-01T00:00:00Z"),
      state: "OPEN",
      mergedAt: null,
      headCommit: { nodes: [{ commit: { id: "C_HEAD", associatedPullRequests: lastPage(byCommit) } }] },
      headRef: { id: "R_HEAD", associatedPullRequests: lastPage(byRef) },
    };
  }

  function onHead(byCommit: HeadPullRequestNode[], byRef: HeadPullRequestNode[] = []): GraphQL {
    const node = headNode(byCommit, byRef);
    return (async () => ({ repository: { pullRequest: node } })) as GraphQL;
  }

  it("keeps the open PRs of the repository whose head is the same commit, from the commit and from the head branch", async () => {
    const graphql = onHead(
      [
        listed(7, NEW_SHA.toUpperCase()),
        listed(12, NEW_SHA.toUpperCase()),
        listed(5, NEW_SHA, { state: "MERGED" }),
        listed(6, NEW_SHA, { state: "CLOSED" }),
        listed(9, NEW_SHA, { baseRepository: { nameWithOwner: "outra/api" } }),
        listed(10, NEW_SHA, { baseRepository: null }),
      ],
      [listed(7, NEW_SHA), listed(12, NEW_SHA), listed(8, NEW_SHA)],
    );
    const pr = await fetchPullRequest(graphql, REPO, 7);
    assert.deepEqual(pr.sameHeadPullRequests, [8, 12]);
  });

  it("does not count an open PR that only contains the commit, with its head further on (a stacked branch)", async () => {
    const pr = await fetchPullRequest(onHead([listed(7, NEW_SHA), listed(9, STACKED_SHA)]), REPO, 7);
    assert.deepEqual(pr.sameHeadPullRequests, []);
  });

  it("asks for them in the PR's own query, at no extra call, and leaves the scan's query as it was", async () => {
    assert.match(PULL_REQUEST_QUERY, /headCommit: commits\(last: 1\)/);
    assert.match(PULL_REQUEST_QUERY, /headRef \{ id associatedPullRequests\(states: OPEN/);
    assert.doesNotMatch(MERGED_PRS_QUERY, /associatedPullRequests/);
    const calls: string[] = [];
    await fetchPullRequest((async (query: string) => {
      calls.push(query);
      return { repository: { pullRequest: { ...prNode(7, "2026-12-01T00:00:00Z"), state: "OPEN", mergedAt: null } } };
    }) as GraphQL, REPO, 7);
    assert.deepEqual(calls, [PULL_REQUEST_QUERY]);
  });

  it("reads every page of both lists before saying which other PRs share the commit", async () => {
    const node = headNode([listed(7, NEW_SHA), listed(9, STACKED_SHA)], []);
    node.headCommit!.nodes[0]!.commit.associatedPullRequests.pageInfo = page(true, "c-1");
    node.headRef!.associatedPullRequests.pageInfo = page(true, "r-1");
    const pages: Record<string, { pageInfo: ReturnType<typeof page>; nodes: HeadPullRequestNode[] }> = {
      "C_HEAD c-1": { pageInfo: page(true, "c-2"), nodes: [listed(10, STACKED_SHA)] },
      "C_HEAD c-2": lastPage([listed(200, NEW_SHA)]),
      "R_HEAD r-1": lastPage([listed(201, NEW_SHA)]),
    };
    const asked: string[] = [];
    const graphql = (async (query: string, variables: Record<string, unknown>) => {
      if (query === PULL_REQUEST_QUERY) return { repository: { pullRequest: node } };
      assert.equal(query, HEAD_PULL_REQUESTS_QUERY);
      const key = `${variables.id} ${variables.cursor}`;
      asked.push(key);
      return { node: { associatedPullRequests: pages[key] } };
    }) as GraphQL;
    const pr = await fetchPullRequest(graphql, REPO, 7);
    assert.deepEqual(pr.sameHeadPullRequests, [200, 201]);
    assert.deepEqual(asked.sort(), ["C_HEAD c-1", "C_HEAD c-2", "R_HEAD r-1"]);
  });

  it("fails, instead of finding no other PR, when GitHub stops returning a list halfway", async () => {
    const node = headNode([listed(7, NEW_SHA)]);
    node.headCommit!.nodes[0]!.commit.associatedPullRequests.pageInfo = page(true, "c-1");
    const graphql = (async (query: string) => (query === PULL_REQUEST_QUERY ? { repository: { pullRequest: node } } : { node: null })) as GraphQL;
    const error = await fetchPullRequest(graphql, REPO, 7).then(() => assert.fail("expected a rejection"), (reason: unknown) => reason);
    assert.equal(errorText(error, "pt-BR"), "O GitHub parou de devolver os PRs do commit de cabeça do PR #7.");
    assert.equal(errorText(error, "en"), "GitHub stopped returning the PRs on the head commit of PR #7.");
  });
});

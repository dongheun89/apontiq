import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { runReply, type ReplyOptions } from "../src/commands/reply.ts";
import { closureOf } from "../src/domain/closure.ts";
import { findingShortId } from "../src/domain/finding.ts";
import { findThread, matchPrCommit, replyBody } from "../src/domain/reply.ts";
import type { GraphQL } from "../src/github/graphql.ts";
import { main } from "../src/main.ts";
import { comment, thread, fakeContext } from "./fixtures.ts";
import { prNode, threadNode } from "./fixtures.ts";

const REPO = { owner: "acme", name: "api" };
const SHA = "a1b2c3d4e5f60718293a4b5c6d7e8f9012345678";
const REPLY_URL = "https://github.com/acme/api/pull/7#discussion_r99";

interface Call {
  query: string;
  variables: Record<string, unknown>;
}

function fakeGraphQL(calls: Call[]): GraphQL {
  const node = prNode(7, "2026-12-01T00:00:00Z", [
    threadNode("T_ONE", [["coderabbitai", "**N+1**", "Bot"]]),
    threadNode("T_TWO", [["bruno", "nome ruim"]]),
  ]);
  return (async (query: string, variables: Record<string, unknown>) => {
    calls.push({ query, variables });
    if (query.includes("addPullRequestReviewThreadReply")) {
      return { addPullRequestReviewThreadReply: { comment: { url: REPLY_URL } } };
    }
    return { repository: { pullRequest: { ...node, state: "OPEN", mergedAt: null } } };
  }) as GraphQL;
}

const base: ReplyOptions = {
  repo: REPO,
  number: 7,
  id: findingShortId("T_ONE"),
  decision: { kind: "fixed", sha: SHA.slice(0, 7) },
  dryRun: false,
};

const mutations = (calls: Call[]) => calls.filter((call) => call.query.includes("addPullRequestReviewThreadReply"));

describe("runReply", () => {
  it("posts the SHA reply on the thread resolved from the short id", async () => {
    const calls: Call[] = [];
    const result = await runReply(base, { graphql: fakeGraphQL(calls), log: () => {} });
    assert.equal(result.url, REPLY_URL);
    assert.equal(mutations(calls).length, 1);
    assert.deepEqual(mutations(calls)[0]!.variables, { threadId: "T_ONE", body: `Corrigido em ${SHA.slice(0, 7)}.` });
    assert.doesNotMatch(mutations(calls)[0]!.query, /resolveReviewThread/);
  });

  it("accepts the full thread id and appends --message", async () => {
    const calls: Call[] = [];
    await runReply({ ...base, id: "T_TWO", message: "ver também o teste" }, { graphql: fakeGraphQL(calls), log: () => {} });
    assert.deepEqual(mutations(calls)[0]!.variables, {
      threadId: "T_TWO",
      body: `Corrigido em ${SHA.slice(0, 7)}.\n\nver também o teste`,
    });
  });

  it("posts a refusal without any SHA", async () => {
    const calls: Call[] = [];
    await runReply({ ...base, decision: { kind: "refused", reason: "fora do escopo deste PR" } }, { graphql: fakeGraphQL(calls), log: () => {} });
    assert.equal(mutations(calls)[0]!.variables.body, "Não vou aplicar: fora do escopo deste PR");
  });

  it("rejects a SHA that is not a commit of the PR and suggests git push", async () => {
    const calls: Call[] = [];
    await assert.rejects(
      runReply({ ...base, decision: { kind: "fixed", sha: "deadbee" } }, { graphql: fakeGraphQL(calls), log: () => {} }),
      /deadbee não está no PR #7.*git push/,
    );
    assert.equal(mutations(calls).length, 0);
  });

  it("rejects an unknown id pointing at apontiq status", async () => {
    await assert.rejects(runReply({ ...base, id: "0000000" }, { graphql: fakeGraphQL([]), log: () => {} }), /Nenhum achado "0000000".*apontiq status/);
  });

  it("dry-run returns the body and target without posting", async () => {
    const calls: Call[] = [];
    const logs: string[] = [];
    const result = await runReply({ ...base, dryRun: true }, { graphql: fakeGraphQL(calls), log: (line) => logs.push(line) });
    assert.equal(result.url, null);
    assert.equal(result.threadId, "T_ONE");
    assert.equal(mutations(calls).length, 0);
    assert.match(logs.join("\n"), /dry-run/);
  });
});

describe("findThread", () => {
  const threads = [thread([comment("a", "x")], { id: "T_A" }), thread([comment("a", "y")], { id: "T_B" })];

  it("finds by short id and by full id", () => {
    assert.deepEqual(findThread(threads, findingShortId("T_B")), { kind: "found", thread: threads[1] });
    assert.deepEqual(findThread(threads, "T_A"), { kind: "found", thread: threads[0] });
  });

  it("reports ambiguity when two threads share a short id", () => {
    const twin = [threads[0]!, { ...threads[0]!, id: "T_A" }];
    const lookup = findThread(twin, findingShortId("T_A"));
    assert.equal(lookup.kind, "ambiguous");
  });

  it("does not match prefixes shorter than the short id", () => {
    assert.equal(findThread(threads, findingShortId("T_A").slice(0, 4)).kind, "unknown");
  });
});

describe("matchPrCommit and replyBody", () => {
  it("matches by prefix of 7 to 40 hex chars, case-insensitively", () => {
    assert.equal(matchPrCommit(SHA.slice(0, 7).toUpperCase(), [SHA]), SHA);
    assert.equal(matchPrCommit(SHA, [SHA]), SHA);
    assert.equal(matchPrCommit(SHA.slice(0, 6), [SHA]), null);
    assert.equal(matchPrCommit("zzzzzzz", [SHA]), null);
  });

  it("produces bodies the ADR-0005 closure recognises", () => {
    const fixed = replyBody({ kind: "fixed", sha: SHA.slice(0, 7) });
    const refused = replyBody({ kind: "refused", reason: "não vale a pena" });
    const open = comment("bot", "achado");
    assert.equal(closureOf(thread([open, comment("ana", fixed)]), [SHA]), "corrigido");
    assert.equal(closureOf(thread([open, comment("ana", refused)]), [SHA], "recusa"), "recusado");
  });
});

describe("apontiq reply (CLI)", () => {
  function context(graphql: GraphQL) {
    return fakeContext({ graphql: async () => graphql });
  }

  it("prints the reply URL after posting", async () => {
    const ctx = context(fakeGraphQL([]));
    const id = findingShortId("T_ONE");
    assert.equal(await main(["reply", id, "--sha", SHA.slice(0, 7), "--pr", "7", "--repo", "acme/api"], ctx), 0, ctx.logs.join("\n"));
    assert.equal(ctx.out.join(""), `${REPLY_URL}\n`);
  });

  it("prints the body on --dry-run", async () => {
    const calls: Call[] = [];
    const ctx = context(fakeGraphQL(calls));
    assert.equal(await main(["reply", "T_TWO", "--refuse", "não cabe", "--pr", "7", "--repo", "acme/api", "--dry-run"], ctx), 0);
    assert.equal(ctx.out.join(""), "Não vou aplicar: não cabe\n");
    assert.equal(mutations(calls).length, 0);
  });

  it("asks for --pr when the current branch has no open PR", async () => {
    const none = (async () => ({ repository: { pullRequests: { nodes: [] } } })) as GraphQL;
    const ctx = fakeContext({ git: async () => "feat-y", graphql: async () => none });
    assert.equal(await main(["reply", "T_ONE", "--sha", SHA.slice(0, 7), "--repo", "acme/api"], ctx), 1);
    assert.match(ctx.logs.join("\n"), /Passe --pr <número>/);
  });

  it("requires exactly one of --sha and --refuse", async () => {
    const ctx = context(fakeGraphQL([]));
    assert.equal(await main(["reply", "T_ONE", "--pr", "7", "--repo", "acme/api"], ctx), 1);
    assert.match(ctx.logs.join("\n"), /exatamente um entre --sha/);
    assert.equal(await main(["reply", "T_ONE", "--sha", "abcdef1", "--refuse", "x", "--pr", "7", "--repo", "acme/api"], ctx), 1);
  });
});

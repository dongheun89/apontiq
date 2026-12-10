import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { runReply, type ReplyOptions } from "../src/commands/reply.ts";
import { closureOf } from "../src/domain/closure.ts";
import { findingShortId } from "../src/domain/finding.ts";
import { findThread, matchPrCommit, replyBody, type Decision } from "../src/domain/reply.ts";
import type { GraphQL } from "../src/github/graphql.ts";
import { main } from "../src/main.ts";
import { TAXONOMY_VERSION } from "../src/domain/taxonomy.ts";
import { createCache } from "../src/store/cache.ts";
import { comment, fakeContext, prNode, thread, threadNode } from "./fixtures.ts";

const REPO = { owner: "acme", name: "api" };
const SHA = "a1b2c3d4e5f60718293a4b5c6d7e8f9012345678";
const REPLY_URL = "https://github.com/acme/api/pull/7#discussion_r99";

interface Call {
  query: string;
  variables: Record<string, unknown>;
}

/** PR #7 by ana, with one commit by ana; `viewer` is the account the token belongs to. */
function fakeGraphQL(calls: Call[], viewer = "ana"): GraphQL {
  const node = prNode(7, "2026-12-01T00:00:00Z", [
    threadNode("T_ONE", [["coderabbitai", "**N+1**", "Bot"]]),
    threadNode("T_TWO", [["bruno", "nome ruim"]]),
  ]);
  return (async (query: string, variables: Record<string, unknown>) => {
    calls.push({ query, variables });
    if (query.includes("addPullRequestReviewThreadReply")) {
      return { addPullRequestReviewThreadReply: { comment: { url: REPLY_URL } } };
    }
    if (query.includes("viewer")) return { viewer: { login: viewer } };
    return { repository: { pullRequest: { ...node, state: "OPEN", mergedAt: null } } };
  }) as GraphQL;
}

const base: ReplyOptions = {
  repo: REPO,
  number: 7,
  id: findingShortId("T_ONE"),
  decision: { kind: "fixed", sha: SHA.slice(0, 7) },
  dryRun: false,
  language: "pt-BR",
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

describe("runReply --sha from an account that cannot close by SHA", () => {
  const commitBy = (author: string | null): GraphQL => {
    const node = prNode(7, "2026-12-01T00:00:00Z", [threadNode("T_ONE", [["coderabbitai", "**N+1**", "Bot"]])]);
    node.commits.nodes = [{ commit: { oid: SHA, author: { user: author === null ? null : { login: author } } } }];
    return (async (query: string) => {
      if (query.includes("addPullRequestReviewThreadReply")) return { addPullRequestReviewThreadReply: { comment: { url: REPLY_URL } } };
      return { repository: { pullRequest: { ...node, state: "OPEN", mergedAt: null } } };
    }) as GraphQL;
  };
  const SHA_WARNING = /não fecha o achado pelo SHA/;

  it("says nothing when the account is the PR author or the author of the commit", async () => {
    for (const viewer of ["ana", "carla", "Carla"]) {
      const logs: string[] = [];
      await runReply(base, { graphql: commitBy("carla"), log: (line) => logs.push(line), viewerLogin: async () => viewer });
      assert.doesNotMatch(logs.join("\n"), SHA_WARNING, viewer);
    }
  });

  it("warns before posting that the reply will depend on the classifier, and names who should reply", async () => {
    const logs: string[] = [];
    const result = await runReply(base, { graphql: commitBy("carla"), log: (line) => logs.push(line), viewerLogin: async () => "zeca" });
    assert.equal(result.url, REPLY_URL, "the warning does not stop the reply");
    const text = logs.join("\n");
    assert.match(text, SHA_WARNING);
    assert.match(text, /zeca/);
    assert.match(text, /classificador/);
    assert.match(text, /ana ou carla/);
  });

  it("names only the PR author when the commit has no linked GitHub account", async () => {
    const logs: string[] = [];
    await runReply({ ...base, dryRun: true }, { graphql: commitBy(null), log: (line) => logs.push(line), viewerLogin: async () => "zeca" });
    const text = logs.join("\n");
    assert.match(text, SHA_WARNING);
    assert.match(text, /sem conta do GitHub/);
    assert.doesNotMatch(text, / ou /);
  });

  it("warns when the account is a bot, even one that authored the commit", async () => {
    const logs: string[] = [];
    await runReply({ ...base, dryRun: true }, { graphql: commitBy("github-actions[bot]"), log: (line) => logs.push(line), viewerLogin: async () => "github-actions[bot]" });
    assert.match(logs.join("\n"), SHA_WARNING);
  });

  it("does not ask who the account is for a refusal", async () => {
    let asked = false;
    await runReply({ ...base, decision: { kind: "refused", reason: "não cabe" } }, { graphql: commitBy("carla"), log: () => {}, viewerLogin: async () => { asked = true; return "zeca"; } });
    assert.equal(asked, false);
  });
});

describe("findThread", () => {
  const threads = [thread([comment("a", "x")], { id: "T_A" }), thread([comment("a", "y")], { id: "T_B" })];

  it("finds by short id and by full id", () => {
    assert.deepEqual(findThread(threads, findingShortId("T_B")), { kind: "found", thread: threads[1] });
    assert.deepEqual(findThread(threads, "T_A"), { kind: "found", thread: threads[0] });
  });

  it("accepts the short id with or without the a- prefix, in any case", () => {
    const id = findingShortId("T_B");
    assert.match(id, /^a-[0-9a-f]{7}$/);
    assert.deepEqual(findThread(threads, id.slice(2)), { kind: "found", thread: threads[1] }, "the id of older versions");
    assert.deepEqual(findThread(threads, id.toUpperCase()), { kind: "found", thread: threads[1] });
    assert.equal(findThread(threads, `b-${id.slice(2)}`).kind, "unknown");
  });

  it("reports ambiguity when two threads share a short id", () => {
    const twin = [threads[0]!, { ...threads[0]!, id: "T_A" }];
    const lookup = findThread(twin, findingShortId("T_A"));
    assert.equal(lookup.kind, "ambiguous");
  });

  it("does not match prefixes shorter than the short id", () => {
    assert.equal(findThread(threads, findingShortId("T_A").slice(0, 6)).kind, "unknown");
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
    const fixed = replyBody({ kind: "fixed", sha: SHA.slice(0, 7) }, "pt-BR");
    const refused = replyBody({ kind: "refused", reason: "não vale a pena" }, "pt-BR");
    const open = comment("bot", "achado");
    assert.equal(closureOf(thread([open, comment("ana", fixed)]), { author: "ana", commitShas: [SHA] }), "corrigido");
    assert.equal(closureOf(thread([open, comment("ana", refused)]), { author: "ana", commitShas: [SHA] }, "recusa"), "recusado");
  });
});

describe("apontiq reply (CLI)", () => {
  function context(graphql: GraphQL) {
    return fakeContext({ graphql: async () => graphql, env: { APONTIQ_CACHE_DIR: join(tmpdir(), "apontiq-reply-none") } });
  }

  it("prints the reply URL after posting", async () => {
    const ctx = context(fakeGraphQL([]));
    const id = findingShortId("T_ONE");
    assert.equal(await main(["reply", id, "--sha", SHA.slice(0, 7), "--pr", "7", "--repo", "acme/api"], ctx), 0, ctx.logs.join("\n"));
    assert.equal(ctx.out.join(""), `${REPLY_URL}\n`);
  });

  it("warns on the command line when the token's account is neither the PR author nor the commit author", async () => {
    const ctx = context(fakeGraphQL([], "zeca"));
    assert.equal(await main(["reply", "T_TWO", "--sha", SHA.slice(0, 7), "--pr", "7", "--repo", "acme/api"], ctx), 0, ctx.logs.join("\n"));
    assert.match(ctx.logs.join("\n"), /zeca.*não fecha o achado pelo SHA/s);
    const quiet = context(fakeGraphQL([], "ana"));
    assert.equal(await main(["reply", "T_TWO", "--sha", SHA.slice(0, 7), "--pr", "7", "--repo", "acme/api"], quiet), 0);
    assert.doesNotMatch(quiet.logs.join("\n"), /não fecha o achado pelo SHA/);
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

describe("runReply on a thread that needs no reply", () => {
  /** PR #8, open: a thread fixed by a cited SHA, a resolved one, an outdated one, a pending one, and a duplicate pair. */
  function guardedGraphQL(calls: Call[]): GraphQL {
    const placed = (id: string, bodies: Array<[string, string, string?]>, line: number, createdAt: string, flags: Record<string, unknown> = {}) => {
      const node = threadNode(id, bodies);
      return {
        ...node,
        path: "app/billing.rb",
        line,
        originalLine: line,
        ...flags,
        comments: { ...node.comments, nodes: node.comments.nodes.map((c, i) => ({ ...c, createdAt: i === 0 ? createdAt : c.createdAt })) },
      };
    };
    const node = prNode(8, "2026-12-01T00:00:00Z", [
      placed("T_FIXED", [["coderabbitai", "**N+1**", "Bot"], ["ana", `Corrigido em ${SHA.slice(0, 7)}.`]], 100, "2026-12-01T01:00:00Z"),
      placed("T_RESOLVED", [["bruno", "log faltando"]], 200, "2026-12-01T01:00:00Z", { isResolved: true }),
      placed("T_OUTDATED", [["bruno", "falta o índice"]], 250, "2026-12-01T01:00:00Z", { isOutdated: true }),
      placed("T_OPEN", [["bruno", "sem limite"]], 300, "2026-12-01T01:00:00Z"),
      placed("T_LEAD", [["bruno", "vaza tenant"]], 400, "2026-12-01T01:00:00Z"),
      placed("T_DUP", [["coderabbitai", "**Escopo de tenant**", "Bot"]], 404, "2026-12-01T02:00:00Z"),
    ]);
    return (async (query: string, variables: Record<string, unknown>) => {
      calls.push({ query, variables });
      if (query.includes("addPullRequestReviewThreadReply")) return { addPullRequestReviewThreadReply: { comment: { url: REPLY_URL } } };
      if (query.includes("viewer")) return { viewer: { login: "ana" } };
      return { repository: { pullRequest: { ...node, state: "OPEN", mergedAt: null } } };
    }) as GraphQL;
  }

  async function withThemes(fn: (cache: ReturnType<typeof createCache>) => Promise<void>): Promise<void> {
    const dir = await mkdtemp(join(tmpdir(), "apontiq-reply-"));
    try {
      const cache = createCache(dir);
      const cached = { theme: "autorizacao-tenant", newLabel: null, verdict: "sem_resposta" as const, classifier: "fake", taxonomyVersion: TAXONOMY_VERSION, classifiedAt: "2026-12-01T00:00:00Z" };
      await cache.saveClassifications({ T_LEAD: cached, T_DUP: cached });
      await fn(cache);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }

  const guarded = (id: string, extra: Partial<ReplyOptions> = {}): ReplyOptions => ({ ...base, number: 8, id: findingShortId(id), ...extra });

  it("refuses a thread that already has a recorded decision, saying why, and posts nothing", async () => {
    const calls: Call[] = [];
    await assert.rejects(runReply(guarded("T_FIXED"), { graphql: guardedGraphQL(calls), log: () => {} }), /Esta thread já está corrigida\..*--force/);
    assert.equal(mutations(calls).length, 0);
  });

  it("lets a thread resolved or changed without a record through: the reply is the record it lacks", async () => {
    for (const id of ["T_RESOLVED", "T_OUTDATED"]) {
      const calls: Call[] = [];
      const result = await runReply(guarded(id), { graphql: guardedGraphQL(calls), log: () => {} });
      assert.equal(result.url, REPLY_URL, id);
      assert.deepEqual(result.warnings, [], id);
      assert.equal(mutations(calls).length, 1, id);
    }
  });

  it("lets every thread of a duplicate group through: each one needs its reply for the group to close", async () => {
    await withThemes(async (cache) => {
      for (const id of ["T_LEAD", "T_DUP"]) {
        const result = await runReply(guarded(id), { graphql: guardedGraphQL([]), log: () => {}, cache });
        assert.equal(result.url, REPLY_URL);
        assert.deepEqual(result.warnings, []);
      }
    });
  });

  it("posts with --force, after the warning", async () => {
    const calls: Call[] = [];
    const logs: string[] = [];
    const result = await runReply(guarded("T_FIXED", { force: true }), { graphql: guardedGraphQL(calls), log: (line) => logs.push(line) });
    assert.equal(result.url, REPLY_URL);
    assert.match(logs.join("\n"), /Esta thread já está corrigida\./);
  });

  it("shows the warning on --dry-run too, without failing", async () => {
    const calls: Call[] = [];
    const logs: string[] = [];
    const result = await runReply(guarded("T_FIXED", { dryRun: true }), { graphql: guardedGraphQL(calls), log: (line) => logs.push(line) });
    assert.equal(result.url, null);
    assert.deepEqual(result.warnings, ["Esta thread já está corrigida."]);
    assert.match(logs.join("\n"), /Esta thread já está corrigida\. Sem --force, o reply não seria publicado\./);
  });

  it("lets a pending thread through without --force", async () => {
    const result = await runReply(guarded("T_OPEN"), { graphql: guardedGraphQL([]), log: () => {} });
    assert.equal(result.url, REPLY_URL);
    assert.deepEqual(result.warnings, []);
  });

  it("takes --force on the command line", async () => {
    const calls: Call[] = [];
    const ctx = fakeContext({ graphql: async () => guardedGraphQL(calls), env: { APONTIQ_CACHE_DIR: join(tmpdir(), "apontiq-reply-none") } });
    const args = ["reply", findingShortId("T_FIXED"), "--sha", SHA.slice(0, 7), "--pr", "8", "--repo", "acme/api"];
    assert.equal(await main(args, ctx), 1);
    assert.match(ctx.logs.join("\n"), /já está corrigida/);
    assert.equal(await main([...args, "--force"], ctx), 0, ctx.logs.join("\n"));
    assert.equal(mutations(calls).length, 1);
  });
});

describe("reply in the chosen language", () => {
  const short = SHA.slice(0, 7);
  const english: ReplyOptions = { ...base, language: "en" };

  it("writes the body in English or pt-BR, with and without --message", () => {
    const fixed: Decision = { kind: "fixed", sha: short };
    assert.equal(replyBody(fixed, "en"), `Fixed in ${short}.`);
    assert.equal(replyBody(fixed, "en", "see the test too"), `Fixed in ${short}.\n\nsee the test too`);
    assert.equal(replyBody({ kind: "refused", reason: "out of scope" }, "en"), "Won't apply: out of scope");
    assert.equal(replyBody({ kind: "refused", reason: "out of scope" }, "en", "  next PR  "), "Won't apply: out of scope\n\nnext PR");
    assert.equal(replyBody(fixed, "pt-BR"), `Corrigido em ${short}.`);
    assert.equal(replyBody(fixed, "pt-BR", "ver também o teste"), `Corrigido em ${short}.\n\nver também o teste`);
    assert.equal(replyBody({ kind: "refused", reason: "fora do escopo" }, "pt-BR"), "Não vou aplicar: fora do escopo");
    assert.equal(replyBody({ kind: "refused", reason: "fora do escopo" }, "pt-BR", "no próximo PR"), "Não vou aplicar: fora do escopo\n\nno próximo PR");
  });

  it("closes as fixed a `Fixed in <sha>.` from the PR author, as it does a `Corrigido em <sha>.`", () => {
    const open = comment("coderabbitai", "**N+1**", { authorIsBot: true });
    const pr = { author: "ana", commitShas: [SHA] };
    for (const [language, body] of [["en", `Fixed in ${short}.`], ["pt-BR", `Corrigido em ${short}.`]] as const) {
      const reply = replyBody({ kind: "fixed", sha: short }, language);
      assert.equal(reply, body);
      assert.equal(closureOf(thread([open, comment("ana", reply)]), pr), "corrigido", language);
    }
  });

  it("posts the English reply on the thread", async () => {
    const calls: Call[] = [];
    await runReply(english, { graphql: fakeGraphQL(calls), log: () => {} });
    await runReply({ ...english, id: "T_TWO", decision: { kind: "refused", reason: "out of scope" }, message: "next PR" }, { graphql: fakeGraphQL(calls), log: () => {} });
    assert.deepEqual(
      mutations(calls).map((call) => call.variables.body),
      [`Fixed in ${short}.`, "Won't apply: out of scope\n\nnext PR"],
    );
  });

  it("says in English that the id is unknown or ambiguous, or that the commit is not in the PR", async () => {
    await assert.rejects(
      runReply({ ...english, id: "0000000" }, { graphql: fakeGraphQL([]), log: () => {} }),
      { message: 'No finding "0000000" on PR #7. See the ids with `apontiq status`.' },
    );
    const twins = prNode(7, "2026-12-01T00:00:00Z", [threadNode("T_TWIN", [["bruno", "a"]]), threadNode("T_TWIN", [["bruno", "b"]])]);
    const ambiguous = (async () => ({ repository: { pullRequest: { ...twins, state: "OPEN", mergedAt: null } } })) as GraphQL;
    const id = findingShortId("T_TWIN");
    await assert.rejects(
      runReply({ ...english, id }, { graphql: ambiguous, log: () => {} }),
      { message: `The id "${id}" is ambiguous on PR #7: ${id} (T_TWIN), ${id} (T_TWIN). Use the full thread id.` },
    );
    await assert.rejects(
      runReply({ ...english, decision: { kind: "fixed", sha: "deadbee" } }, { graphql: fakeGraphQL([]), log: () => {} }),
      { message: "Commit deadbee is not in PR #7. If you have not pushed it yet, run `git push` and try again." },
    );
  });

  it("says that GitHub returned no comment, in each language", async () => {
    const empty = (async (query: string) => {
      if (query.includes("addPullRequestReviewThreadReply")) return { addPullRequestReviewThreadReply: { comment: null } };
      return fakeGraphQL([])(query, {});
    }) as GraphQL;
    await assert.rejects(runReply(english, { graphql: empty, log: () => {} }), { message: "GitHub did not return the created comment." });
    await assert.rejects(runReply(base, { graphql: empty, log: () => {} }), { message: "O GitHub não devolveu o comentário criado." });
  });
});

describe("runReply --sha warning in English", () => {
  const english: ReplyOptions = { ...base, language: "en", dryRun: true };
  const pr = (author: { login: string; __typename: string }, commitAuthor: string | null): GraphQL => {
    const node = prNode(7, "2026-12-01T00:00:00Z", [threadNode("T_ONE", [["coderabbitai", "**N+1**", "Bot"]])]);
    node.author = author;
    node.commits.nodes = [{ commit: { oid: SHA, author: { user: commitAuthor === null ? null : { login: commitAuthor } } } }];
    return (async () => ({ repository: { pullRequest: { ...node, state: "OPEN", mergedAt: null } } })) as GraphQL;
  };
  const ana = { login: "ana", __typename: "User" };

  it("names the account, the classifier and who should reply", async () => {
    const logs: string[] = [];
    await runReply(english, { graphql: pr(ana, "carla"), log: (line) => logs.push(line), viewerLogin: async () => "zeca" });
    assert.ok(
      logs.includes(
        "The reply goes out as zeca, which does not close the finding by SHA: only the PR author (ana) and the author of commit a1b2c3d (carla) do. " +
          "The state will depend on the classifier reading the reply as accepting the finding. To close it by SHA, ask ana or carla to reply.",
      ),
      logs.join("\n"),
    );
  });

  it("says when the commit has no GitHub account, and when no account on the PR closes by that SHA", async () => {
    const logs: string[] = [];
    await runReply(english, { graphql: pr(ana, null), log: (line) => logs.push(line), viewerLogin: async () => "zeca" });
    assert.match(logs.join("\n"), /author of commit a1b2c3d \(no GitHub account linked to the commit's email\) do\..*ask ana to reply\./);
    const bot = { login: "dependabot[bot]", __typename: "Bot" };
    for (const [language, sentence] of [["en", "On this PR, no account closes the finding by this SHA."], ["pt-BR", "Neste PR, nenhuma conta fecha o achado por esse SHA."]] as const) {
      const lines: string[] = [];
      await runReply({ ...english, language }, { graphql: pr(bot, null), log: (line) => lines.push(line), viewerLogin: async () => "zeca" });
      assert.ok(lines.some((line) => line.endsWith(sentence)), `${language}: ${lines.join("\n")}`);
    }
  });
});

describe("runReply on a thread with a decision recorded in either language", () => {
  const short = SHA.slice(0, 7);
  const REPLIED_AT = "2026-11-01T00:00:00Z";
  const DECIDED: Array<[string, string, string]> = [
    ["T_FIXED_PT", "app/a.rb", `Corrigido em ${short}.`],
    ["T_FIXED_EN", "app/b.rb", `Fixed in ${short}.`],
    ["T_REFUSED_PT", "app/c.rb", "Não vou aplicar: o limite vem do gateway."],
    ["T_REFUSED_EN", "app/d.rb", "Won't apply: the gateway sets the limit."],
  ];

  function decidedGraphQL(calls: Call[]): GraphQL {
    const node = prNode(9, "2026-12-01T00:00:00Z", DECIDED.map(([id, path, reply]) => ({ ...threadNode(id, [["bruno", "achado"], ["ana", reply]]), path })));
    return (async (query: string, variables: Record<string, unknown>) => {
      calls.push({ query, variables });
      if (query.includes("addPullRequestReviewThreadReply")) return { addPullRequestReviewThreadReply: { comment: { url: REPLY_URL } } };
      return { repository: { pullRequest: { ...node, state: "OPEN", mergedAt: null } } };
    }) as GraphQL;
  }

  /** The verdict the classifier gave the refusals, in the cache as `status` left it. */
  async function withRefusals(fn: (cache: ReturnType<typeof createCache>) => Promise<void>): Promise<void> {
    const dir = await mkdtemp(join(tmpdir(), "apontiq-reply-"));
    try {
      const cache = createCache(dir);
      const refusal = { theme: "outro", newLabel: null, verdict: "recusa" as const, classifier: "fake", taxonomyVersion: TAXONOMY_VERSION, classifiedAt: "2026-12-01T00:00:00Z", replies: `1:${REPLIED_AT}` };
      await cache.saveClassifications({ T_REFUSED_PT: refusal, T_REFUSED_EN: refusal });
      await fn(cache);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }

  const expected = {
    en: { fixed: "This thread is already fixed.", refused: "This thread is already refused.", stop: "To reply anyway, use --force." },
    "pt-BR": { fixed: "Esta thread já está corrigida.", refused: "Esta thread já está recusada.", stop: "Para responder mesmo assim, use --force." },
  } as const;

  it("stops whichever language the reply and the runner speak, and posts nothing", async () => {
    await withRefusals(async (cache) => {
      for (const language of ["en", "pt-BR"] as const) {
        for (const [id] of DECIDED) {
          const calls: Call[] = [];
          const warning = id.startsWith("T_FIXED") ? expected[language].fixed : expected[language].refused;
          await assert.rejects(
            runReply({ ...base, number: 9, id: findingShortId(id), language }, { graphql: decidedGraphQL(calls), log: () => {}, cache }),
            { message: `${warning} ${expected[language].stop}` },
            `${language} ${id}`,
          );
          assert.equal(mutations(calls).length, 0, `${language} ${id}`);
        }
      }
    });
  });

  it("warns in English on --dry-run and on --force", async () => {
    const options = { ...base, number: 9, id: findingShortId("T_FIXED_PT"), language: "en" } as const;
    const dry: string[] = [];
    const result = await runReply({ ...options, dryRun: true }, { graphql: decidedGraphQL([]), log: (line) => dry.push(line) });
    assert.deepEqual(result.warnings, ["This thread is already fixed."]);
    assert.deepEqual(dry, [
      "Fetching PR #9 of acme/api…",
      "This thread is already fixed. Without --force, the reply would not be posted.",
      `[dry-run] Would reply to finding ${findingShortId("T_FIXED_PT")} (app/a.rb) on PR #9:`,
    ]);
    const forced: string[] = [];
    const calls: Call[] = [];
    await runReply({ ...options, force: true }, { graphql: decidedGraphQL(calls), log: (line) => forced.push(line) });
    assert.ok(forced.includes("This thread is already fixed. Replying anyway (--force)."), forced.join("\n"));
    assert.equal(mutations(calls).length, 1);
  });
});

describe("apontiq reply (CLI) in English", () => {
  function english(graphql: GraphQL = fakeGraphQL([])) {
    return fakeContext({ language: "en", graphql: async () => graphql, env: { APONTIQ_CACHE_DIR: join(tmpdir(), "apontiq-reply-none") } });
  }

  it("posts the English reply and prints the body on --dry-run", async () => {
    const calls: Call[] = [];
    const ctx = english(fakeGraphQL(calls));
    assert.equal(await main(["reply", "T_TWO", "--sha", SHA.slice(0, 7), "--pr", "7", "--repo", "acme/api"], ctx), 0, ctx.logs.join("\n"));
    assert.equal(mutations(calls)[0]!.variables.body, `Fixed in ${SHA.slice(0, 7)}.`);
    const dry = english();
    assert.equal(await main(["reply", "T_TWO", "--refuse", "out of scope", "--pr", "7", "--repo", "acme/api", "--dry-run"], dry), 0);
    assert.equal(dry.out.join(""), "Won't apply: out of scope\n");
  });

  it("explains a wrong call in English", async () => {
    const cases: Array<[string[], string]> = [
      [["reply", "--sha", "abcdef1", "--pr", "7", "--repo", "acme/api"], "apontiq: Pass the finding id. See the ids with `apontiq status`."],
      [["reply", "T_ONE", "--pr", "7", "--repo", "acme/api"], "apontiq: Pass exactly one of --sha <sha> and --refuse <reason>."],
      [["reply", "T_ONE", "--refuse", " ", "--pr", "7", "--repo", "acme/api"], "apontiq: --refuse needs a reason."],
    ];
    for (const [args, message] of cases) {
      const ctx = english();
      assert.equal(await main(args, ctx), 1);
      assert.deepEqual(ctx.logs, [message]);
    }
    const none = (async () => ({ repository: { pullRequests: { nodes: [] } } })) as GraphQL;
    const ctx = fakeContext({ language: "en", git: async () => "feat-y", graphql: async () => none });
    assert.equal(await main(["reply", "T_ONE", "--sha", SHA.slice(0, 7), "--repo", "acme/api"], ctx), 1);
    assert.match(ctx.logs.join("\n"), /Pass --pr <number>\.$/);
  });
});

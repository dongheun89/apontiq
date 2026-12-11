import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { createGraphQL } from "../src/github/graphql.ts";
import type { PullRequestNode } from "../src/github/pull-requests.ts";
import { main } from "../src/main.ts";
import { createCache } from "../src/store/cache.ts";
import { fakeContext, prNode, pullRequest } from "./fixtures.ts";

type Variables = Record<string, unknown>;

/** GitHub's GraphQL endpoint behind the real client: `serve` answers each request from its variables. */
function fakeGitHub(serve: (variables: Variables) => Response) {
  const calls: Variables[] = [];
  const fetch = (async (_url: string, init: RequestInit) => {
    const { variables } = JSON.parse(String(init.body)) as { variables: Variables };
    calls.push(variables);
    return serve(variables);
  }) as unknown as typeof globalThis.fetch;
  return { graphql: createGraphQL("tok", { fetch, sleep: async () => {} }), calls };
}

function page(nodes: PullRequestNode[], endCursor: string | null): Response {
  return Response.json({ data: { repository: { pullRequests: { pageInfo: { hasNextPage: endCursor !== null, endCursor }, nodes } } } });
}

const RESET_AT = new Date("2026-12-07T00:42:00Z");

function rateLimited(): Response {
  return Response.json(
    { errors: [{ type: "RATE_LIMITED", message: "API rate limit exceeded for user ID 1." }] },
    { headers: { "x-ratelimit-remaining": "0", "x-ratelimit-reset": String(RESET_AT.getTime() / 1000) } },
  );
}

const pr = (number: number, createdAt: string, updatedAt = createdAt): PullRequestNode => ({ ...prNode(number, createdAt), updatedAt });

/** Merged history by creation date, newest first, three pages; PR 1 is older than the window. */
const HISTORY: Record<string, [PullRequestNode[], string | null]> = {
  start: [[pr(6, "2026-11-30T00:00:00Z"), pr(5, "2026-11-25T00:00:00Z")], "c1"],
  c1: [[pr(4, "2026-11-20T00:00:00Z"), pr(3, "2026-11-15T00:00:00Z")], "c2"],
  c2: [[pr(2, "2026-11-10T00:00:00Z"), pr(1, "2026-03-01T00:00:00Z")], null],
};

/** The order a request asked for; a client that sends none walks by creation date. */
const orderOf = (variables: Variables) => variables.orderField ?? "CREATED_AT";

function history(variables: Variables, updated: PullRequestNode[] = []): Response {
  if (orderOf(variables) === "UPDATED_AT") return page(updated, null);
  const [nodes, next] = HISTORY[String(variables.cursor ?? "start")]!;
  return page(nodes, next);
}

const SCAN = ["scan", "--repo", "acme/api", "--no-classify", "--since", "2026-06-01", "--json"];

describe("scan PR cache", () => {
  let base: string;
  beforeEach(async () => {
    base = await mkdtemp(join(tmpdir(), "apontiq-scan-cache-"));
  });
  afterEach(async () => {
    await rm(base, { recursive: true, force: true });
  });

  async function scan(serve: (variables: Variables) => Response, extra: string[] = []) {
    const github = fakeGitHub(serve);
    const context = fakeContext({ graphql: async () => github.graphql, env: { APONTIQ_CACHE_DIR: base } });
    const code = await main([...SCAN, ...extra], context);
    const report = code === 0 ? (JSON.parse(context.out.join("")) as { pullRequests: number }) : undefined;
    return { code, report, calls: github.calls, logs: context.logs };
  }

  const cachedNumbers = async () => ((await createCache(join(base, "acme", "api")).loadPullRequests()) ?? []).map((entry) => entry.number).sort((a, b) => a - b);

  it("logs the oldest PR inside the window and writes the JSON with the rounded percentages", async () => {
    const { code, report, logs } = await scan((variables) => history(variables));

    assert.equal(code, 0);
    // The last page also brings PR 1, from 2026-03-01, before the window.
    assert.deepEqual(logs.filter((line) => /PRs lidos/.test(line)), [
      "  2 PRs lidos (mais antigo: 2026-11-25)",
      "  4 PRs lidos (mais antigo: 2026-11-15)",
      "  6 PRs lidos (mais antigo: 2026-11-10)",
    ]);
    assert.equal(report!.pullRequests, 5);
    assert.deepEqual((report as unknown as { closurePercentages: Record<string, number | null> }).closurePercentages.ignorado, null);
  });

  it("stops on a rate limit with the reset time, keeping the pages read in the cache", async () => {
    const { code, logs } = await scan((variables) => (variables.cursor === "c2" ? rateLimited() : history(variables)));

    assert.equal(code, 1);
    const message = logs.at(-1)!;
    assert.match(message, /^apontiq: .*limite da API/);
    assert.match(message, /4 PRs de acme\/api já estão no cache/);
    assert.ok(message.includes(RESET_AT.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })), message);
    assert.match(message, /rode o mesmo comando de novo/);
    assert.deepEqual(await cachedNumbers(), [3, 4, 5, 6]);
  });

  it("stops on a secondary limit told only by GitHub's message, with the cached count and the resume hint", async () => {
    const secondary = () =>
      Response.json({ message: "You have exceeded a secondary rate limit. Please wait a few minutes before you try again." }, { status: 403, headers: { "x-ratelimit-remaining": "4000" } });

    const { code, logs } = await scan((variables) => (variables.cursor === "c2" ? secondary() : history(variables)));

    assert.equal(code, 1);
    assert.match(logs.at(-1)!, /^apontiq: .*limite da API/);
    assert.match(logs.at(-1)!, /4 PRs de acme\/api já estão no cache/);
    assert.match(logs.at(-1)!, /rode o mesmo comando de novo: o scan continua de onde parou/);
  });

  it("resumes where the rate limit stopped it", async () => {
    await scan((variables) => (variables.cursor === "c2" ? rateLimited() : history(variables)));

    const { code, report, calls } = await scan((variables) => history(variables));

    assert.equal(code, 0);
    assert.equal(report!.pullRequests, 5);
    assert.deepEqual(calls.filter((variables) => orderOf(variables) === "CREATED_AT").map((variables) => variables.cursor), ["c2"]);
  });

  it("asks GitHub only for what is newer than the cache on the second scan", async () => {
    await scan((variables) => history(variables));

    const fresh = pr(7, "2026-12-05T00:00:00Z");
    const { code, report, calls } = await scan((variables) => history(variables, [fresh, pr(6, "2026-11-30T00:00:00Z")]));

    assert.equal(code, 0);
    assert.deepEqual(calls.map((variables) => [orderOf(variables), variables.cursor]), [["UPDATED_AT", null]]);
    assert.equal(report!.pullRequests, 6);
    assert.deepEqual(await cachedNumbers(), [1, 2, 3, 4, 5, 6, 7]);
  });

  it("picks up a PR created before the newest cached one but merged after the last scan", async () => {
    await scan((variables) => history(variables));

    const lateMerge = pr(8, "2026-11-12T00:00:00Z", "2026-12-03T00:00:00Z");
    const { report } = await scan((variables) => history(variables, [lateMerge, pr(6, "2026-11-30T00:00:00Z")]));

    assert.equal(report!.pullRequests, 6);
    assert.deepEqual(await cachedNumbers(), [1, 2, 3, 4, 5, 6, 8]);
  });

  it("keeps a PR of the window merged after the last scan even when it is older than the whole cached history", async () => {
    const short = (variables: Variables, updated: PullRequestNode[] = []) =>
      orderOf(variables) === "UPDATED_AT" ? page(updated, null) : page([pr(6, "2026-11-30T00:00:00Z"), pr(5, "2026-11-25T00:00:00Z")], null);
    await scan((variables) => short(variables));

    const julyMergedLate = pr(9, "2026-07-01T00:00:00Z", "2026-12-05T00:00:00Z");
    const { code, report, calls } = await scan((variables) => short(variables, [julyMergedLate, pr(6, "2026-11-30T00:00:00Z")]));

    assert.equal(code, 0);
    assert.deepEqual(calls.map(orderOf), ["UPDATED_AT"]);
    assert.equal(report!.pullRequests, 3);
    assert.deepEqual(await cachedNumbers(), [5, 6, 9]);
  });

  it("resumes a walk by update date the rate limit cut, towards the mark it had when it started", async () => {
    await scan((variables) => history(variables));

    const top = [pr(9, "2026-11-28T00:00:00Z", "2026-12-06T00:00:00Z"), pr(8, "2026-11-27T00:00:00Z", "2026-12-05T00:00:00Z")];
    const rest = [pr(7, "2026-11-26T00:00:00Z", "2026-12-04T00:00:00Z"), pr(6, "2026-11-30T00:00:00Z")];
    const cut = await scan((variables) => {
      if (orderOf(variables) !== "UPDATED_AT") return history(variables);
      return variables.cursor === "u1" ? rateLimited() : page(top, "u1");
    });
    assert.equal(cut.code, 1);

    const meanwhile = pr(10, "2026-12-07T00:00:00Z");
    const { code, report, calls } = await scan((variables) => {
      if (orderOf(variables) !== "UPDATED_AT") return history(variables);
      if (variables.cursor === "u1") return page(rest, null);
      if (variables.cursor === null) return page([meanwhile, ...top], "past-the-mark");
      return page([], null);
    });

    assert.equal(code, 0);
    assert.deepEqual(calls.map((variables) => [orderOf(variables), variables.cursor]), [
      ["UPDATED_AT", "u1"],
      ["UPDATED_AT", null],
    ]);
    assert.deepEqual(await cachedNumbers(), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    assert.equal(report!.pullRequests, 9);
  });

  it("keeps the newest snapshot of each PR and never moves the update mark back", async () => {
    await scan((variables) => history(variables));
    const cache = createCache(join(base, "acme", "api"));
    const before = await cache.loadPullRequestHistory();

    // What a slower scan running at the same time read before this one.
    const stale = pullRequest(6, [], { title: "stale", updatedAt: "2026-11-29T00:00:00Z" });
    await cache.savePullRequests([stale], { ...before.progress!, updatedThrough: "2026-11-29T00:00:00Z" });
    await cache.savePullRequests([pullRequest(5, [], { title: "re-read", updatedAt: "2026-11-25T00:00:00Z" })]);

    const after = await cache.loadPullRequestHistory();
    assert.equal(after.pullRequests.get(6)?.title, "PR 6");
    assert.equal(after.pullRequests.get(5)?.title, "re-read", "a snapshot of the same update replaces the cached one, as --refresh needs");
    assert.equal(after.progress?.updatedThrough, "2026-11-30T00:00:00Z");
  });

  it("reads everything again with --refresh", async () => {
    await scan((variables) => history(variables));

    const { code, report, calls } = await scan((variables) => history(variables), ["--refresh"]);

    assert.equal(code, 0);
    assert.deepEqual(calls.map((variables) => [orderOf(variables), variables.cursor ?? null]), [
      ["CREATED_AT", null],
      ["CREATED_AT", "c1"],
      ["CREATED_AT", "c2"],
    ]);
    assert.equal(report!.pullRequests, 5);
  });

  it("tells a rate-limited --refresh to resume without the flag", async () => {
    await scan((variables) => history(variables));

    const { code, logs } = await scan((variables) => (variables.cursor === "c1" ? rateLimited() : history(variables)), ["--refresh"]);

    assert.equal(code, 1);
    assert.match(logs.at(-1)!, /2 PRs de acme\/api já estão no cache/);
    assert.match(logs.at(-1)!, /sem `--refresh`/);
  });

  it("keeps --refresh in the hint when the rate limit stops it before the first page is saved", async () => {
    await scan((variables) => history(variables));

    const { code, logs } = await scan(() => rateLimited(), ["--refresh"]);

    assert.equal(code, 1);
    assert.match(logs.at(-1)!, /não chegou a salvar nenhuma página/);
    assert.match(logs.at(-1)!, /rode o mesmo comando de novo, com o `--refresh`/);
    assert.doesNotMatch(logs.at(-1)!, /sem `--refresh`/);
  });

  it("uses only the newest cached PRs under --max-prs, without walking further back", async () => {
    await scan((variables) => history(variables));

    const { report, calls } = await scan((variables) => history(variables), ["--max-prs", "2"]);

    assert.equal(report!.pullRequests, 2);
    assert.deepEqual(calls.map(orderOf), ["UPDATED_AT"]);
  });

  it("reads the whole window again over a cache written before the PR cache had progress", async () => {
    const dir = join(base, "acme", "api");
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, "pull-requests.json"), JSON.stringify([pullRequest(6, [])]));

    const { code, report, calls } = await scan((variables) => history(variables));

    assert.equal(code, 0);
    assert.deepEqual(calls.map((variables) => variables.cursor ?? null), [null, "c1", "c2"]);
    assert.equal(report!.pullRequests, 5);
    assert.equal(existsSync(join(dir, "pull-requests.json")), false, "the legacy file goes once the PRs have their own files");
  });

  it("walks from the top when the progress file comes from another format version", async () => {
    await scan((variables) => history(variables));
    await writeFile(join(base, "acme", "api", "pull-requests", "progress.json"), JSON.stringify({ version: 99, whatever: true }));

    const { code, calls } = await scan((variables) => history(variables));

    assert.equal(code, 0);
    assert.deepEqual(calls.map((variables) => [orderOf(variables), variables.cursor ?? null]), [
      ["CREATED_AT", null],
      ["CREATED_AT", "c1"],
      ["CREATED_AT", "c2"],
    ]);
  });
});

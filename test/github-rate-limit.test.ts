import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createGraphQL } from "../src/github/graphql.ts";
import { createRest } from "../src/github/rest.ts";

const RESET_EPOCH = 1_796_602_920;
const LIMIT_HEADERS = { "x-ratelimit-remaining": "0", "x-ratelimit-reset": String(RESET_EPOCH) };
const WINDOW_LEFT = { "x-ratelimit-remaining": "4000", "x-ratelimit-reset": String(RESET_EPOCH) };
const SECONDARY_MESSAGE = "You have exceeded a secondary rate limit. Please wait a few minutes before you try again.";

function serving(...responses: Response[]) {
  let calls = 0;
  const fetch = (async () => {
    calls += 1;
    return responses.shift()!;
  }) as unknown as typeof globalThis.fetch;
  return { fetch, sleep: async () => {}, calls: () => calls };
}

type LimitError = Error & { resetAt?: Date; status?: number };

async function rejection(promise: Promise<unknown>): Promise<LimitError> {
  try {
    await promise;
  } catch (error) {
    return error as LimitError;
  }
  assert.fail("expected a rejection");
}

describe("GitHub rate limit", () => {
  it("recognizes GraphQL's RATE_LIMITED error and reads the reset header", async () => {
    const github = serving(Response.json({ errors: [{ type: "RATE_LIMITED", message: "API rate limit exceeded for user ID 1." }] }, { headers: LIMIT_HEADERS }));
    const error = await rejection(createGraphQL("tok", github)("query{}", {}));
    assert.equal(error.name, "GitHubRateLimitError");
    assert.equal(error.resetAt?.getTime(), RESET_EPOCH * 1000);
    assert.match(error.message, /limite da API/);
    assert.equal(github.calls(), 1);
  });

  it("recognizes a 403 with no requests left on GraphQL without retrying", async () => {
    const github = serving(new Response("{}", { status: 403, headers: LIMIT_HEADERS }));
    const error = await rejection(createGraphQL("tok", github)("query{}", {}));
    assert.equal(error.name, "GitHubRateLimitError");
    assert.equal(error.resetAt?.getTime(), RESET_EPOCH * 1000);
    assert.equal(github.calls(), 1);
  });

  it("recognizes a REST 403 or 429 with no requests left", async () => {
    for (const status of [403, 429]) {
      const error = await rejection(createRest("tok", serving(new Response("{}", { status, headers: LIMIT_HEADERS })))("GET", "/x"));
      assert.equal(error.name, "GitHubRateLimitError");
      assert.equal(error.status, status);
      assert.equal(error.resetAt?.getTime(), RESET_EPOCH * 1000);
    }
  });

  it("leaves a REST 403 that is not a rate limit as it was", async () => {
    const error = await rejection(createRest("tok", serving(new Response("Resource not accessible by integration", { status: 403 })))("POST", "/x", {}));
    assert.equal(error.name, "GitHubError");
    assert.equal(error.status, 403);
  });

  it("recognizes a secondary limit by its message when there is no retry-after and requests are left", async () => {
    const secondary = (status: number) => new Response(JSON.stringify({ message: SECONDARY_MESSAGE }), { status, headers: WINDOW_LEFT });

    const github = serving(secondary(403));
    const viaGraphQL = await rejection(createGraphQL("tok", github)("query{}", {}));
    assert.equal(viaGraphQL.name, "GitHubRateLimitError");
    assert.equal(viaGraphQL.resetAt, undefined, "x-ratelimit-reset belongs to the primary window");
    assert.equal(github.calls(), 1);

    for (const status of [403, 429]) {
      const viaRest = await rejection(createRest("tok", serving(secondary(status)))("GET", "/x"));
      assert.equal(viaRest.name, "GitHubRateLimitError");
      assert.equal(viaRest.status, status);
    }
  });

  it("takes a secondary limit's reset from retry-after, not from the primary window", async () => {
    const before = Date.now();
    const response = new Response("{}", { status: 403, headers: { ...WINDOW_LEFT, "retry-after": "120" } });
    const error = await rejection(createRest("tok", serving(response))("GET", "/x"));
    const after = Date.now();
    assert.equal(error.name, "GitHubRateLimitError");
    const resetAt = error.resetAt?.getTime() ?? 0;
    assert.ok(resetAt >= before + 120_000 && resetAt <= after + 120_000, `resetAt ${error.resetAt?.toISOString()} is not 120s from now`);
  });

  it("recognizes a GraphQL error that only says the rate limit was exceeded, with requests left", async () => {
    const github = serving(Response.json({ errors: [{ message: "API rate limit already exceeded for user ID 1." }] }, { headers: WINDOW_LEFT }));
    const error = await rejection(createGraphQL("tok", github)("query{}", {}));
    assert.equal(error.name, "GitHubRateLimitError");
    assert.equal(error.resetAt, undefined, "with requests left, x-ratelimit-reset is not this limit's");
    assert.equal(github.calls(), 1);
  });

  it("takes the reset time when that GraphQL error comes with no requests left", async () => {
    const github = serving(Response.json({ errors: [{ message: "API rate limit exceeded for user ID 1." }] }, { headers: LIMIT_HEADERS }));
    const error = await rejection(createGraphQL("tok", github)("query{}", {}));
    assert.equal(error.name, "GitHubRateLimitError");
    assert.equal(error.resetAt?.getTime(), RESET_EPOCH * 1000);
  });

  it("recognizes a REST 403 that says the rate limit was exceeded, with requests left", async () => {
    const body = JSON.stringify({ message: "API rate limit already exceeded for user ID 1." });
    const error = await rejection(createRest("tok", serving(new Response(body, { status: 403, headers: WINDOW_LEFT })))("GET", "/x"));
    assert.equal(error.name, "GitHubRateLimitError");
    assert.equal(error.status, 403);
  });

  it("leaves a GraphQL 403 that is not a rate limit as it was", async () => {
    const error = await rejection(createGraphQL("tok", serving(new Response("Resource not accessible by integration", { status: 403, headers: WINDOW_LEFT })))("query{}", {}));
    assert.equal(error.name, "GitHubError");
    assert.match(error.message, /Resource not accessible by integration/);
  });
});

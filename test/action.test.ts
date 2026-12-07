import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { runAction, type ActionDeps } from "../src/action/run.ts";

const SAME_REPO_EVENT = { pull_request: { number: 7, head: { repo: { full_name: "acme/api" } } } };
const FORK_EVENT = { pull_request: { number: 7, head: { repo: { full_name: "someone/api" } } } };

function harness(event: unknown = SAME_REPO_EVENT) {
  const calls: string[][] = [];
  const logs: string[] = [];
  const deps: ActionDeps = {
    run: async (argv) => {
      calls.push(argv);
      return 0;
    },
    readEvent: async () => event,
    log: (line) => logs.push(line),
  };
  return { calls, logs, deps };
}

const BASE_ENV = { GITHUB_REPOSITORY: "acme/api", GITHUB_EVENT_PATH: "/event.json", INPUT_MODEL: "haiku", INPUT_PULL_REQUEST: "7" };

describe("runAction", () => {
  it("classifies with the subscription token and posts the status", async () => {
    const { calls, deps } = harness();
    const code = await runAction({ ...BASE_ENV, CLAUDE_CODE_OAUTH_TOKEN: "sk-ant-oat01-x" }, deps);
    assert.equal(code, 0);
    assert.deepEqual(calls, [["status", "7", "--repo", "acme/api", "--post", "--classifier", "claude", "--model", "haiku"]]);
  });

  it("falls back to --no-classify and says graves are not detected when the token is absent or blank", async () => {
    for (const token of [undefined, "", "  "]) {
      const { calls, logs, deps } = harness();
      await runAction({ ...BASE_ENV, CLAUDE_CODE_OAUTH_TOKEN: token }, deps);
      assert.deepEqual(calls, [["status", "7", "--repo", "acme/api", "--post", "--no-classify"]]);
      assert.match(logs.join("\n"), /graves não são detectados sem classificação/);
    }
  });

  it("does not require ANTHROPIC_API_KEY", async () => {
    const { calls, deps } = harness();
    assert.equal(await runAction({ ...BASE_ENV }, deps), 0);
    assert.equal(calls.length, 1);
  });

  it("takes the PR number from the event when the input is empty", async () => {
    const { calls, deps } = harness();
    await runAction({ ...BASE_ENV, INPUT_PULL_REQUEST: "", CLAUDE_CODE_OAUTH_TOKEN: "t" }, deps);
    assert.equal(calls[0]![1], "7");
  });

  it("fails with a pt-BR message when there is no PR number anywhere", async () => {
    const { calls, logs, deps } = harness({});
    const code = await runAction({ ...BASE_ENV, INPUT_PULL_REQUEST: "" }, deps);
    assert.equal(code, 1);
    assert.equal(calls.length, 0);
    assert.match(logs.join("\n"), /número do PR/);
  });

  it("fails when the repository is missing", async () => {
    const { deps, logs } = harness();
    assert.equal(await runAction({ ...BASE_ENV, GITHUB_REPOSITORY: undefined }, deps), 1);
    assert.match(logs.join("\n"), /GITHUB_REPOSITORY/);
  });

  it("for a PR from a fork never classifies and does not post: the token is read-only there", async () => {
    const { calls, logs, deps } = harness(FORK_EVENT);
    const code = await runAction({ ...BASE_ENV, CLAUDE_CODE_OAUTH_TOKEN: "sk-ant-oat01-x" }, deps);
    assert.equal(code, 0);
    assert.deepEqual(calls, [["status", "7", "--repo", "acme/api", "--no-classify"]]);
    assert.match(logs.join("\n"), /fork/);
  });

  it("treats a deleted fork (no head repo) as a fork", async () => {
    const { calls, deps } = harness({ pull_request: { number: 7, head: { repo: null } } });
    await runAction({ ...BASE_ENV, CLAUDE_CODE_OAUTH_TOKEN: "t" }, deps);
    assert.ok(!calls[0]!.includes("--post"));
  });

  it("works without an event file (manual call) as long as the PR input is given", async () => {
    const { calls, deps } = harness();
    deps.readEvent = async () => {
      throw new Error("ENOENT");
    };
    await runAction({ ...BASE_ENV, GITHUB_EVENT_PATH: undefined, CLAUDE_CODE_OAUTH_TOKEN: "t" }, deps);
    assert.deepEqual(calls[0], ["status", "7", "--repo", "acme/api", "--post", "--classifier", "claude", "--model", "haiku"]);
  });

  it("propagates the exit code of the status command", async () => {
    const { deps } = harness();
    deps.run = async () => 1;
    assert.equal(await runAction({ ...BASE_ENV }, deps), 1);
  });
});

// Demo harness for the README GIF (.github/assets/demo.tape): the real CLI from
// src/, run in the repo built by setup.ts. Only the GitHub transport is fake,
// an in-process GraphQL that answers with the invented PR #42 of data.ts; the
// cache is the one setup.ts seeded, and the clock is fixed. Nothing reaches the
// network, a GitHub token or a model. Run: node .github/assets/demo/apontiq.ts <comando> [opções]
import { defaultContext } from "../../../src/commands/command.ts";
import { git } from "../../../src/git.ts";
import type { GraphQL } from "../../../src/github/graphql.ts";
import { PULL_REQUEST_FOR_BRANCH_QUERY, PULL_REQUEST_QUERY } from "../../../src/github/pull-requests.ts";
import { VIEWER_QUERY } from "../../../src/github/reply.ts";
import type { Rest } from "../../../src/github/rest.ts";
import { main } from "../../../src/main.ts";
import { BRANCH, CACHE_DIR, NOW, PR_NUMBER, pullRequestNode, STUB_BIN } from "./data.ts";

const cwd = process.cwd();

// The seeded cache instead of ~/.cache/apontiq. PATH holds only the stubs of setup.ts and the
// system dirs (for git): a cache miss fails instead of running `claude -p` or `codex exec`, even
// if another recording removed the stubs, since no real claude or codex is reachable.
process.env.APONTIQ_CACHE_DIR = CACHE_DIR;
process.env.PATH = `${STUB_BIN}:/usr/bin:/bin`;
for (const name of ["GH_TOKEN", "GITHUB_TOKEN", "ANTHROPIC_API_KEY", "OPENAI_API_KEY"]) delete process.env[name];

/** The PR's commits are the branch's real ones, so `reply --sha` checks against what `git log` shows. */
async function branchCommits(): Promise<string[]> {
  return (await git(["rev-list", "--reverse", "origin/main..HEAD"], cwd)).split("\n");
}

const graphql = (async (query: string, variables: Record<string, unknown>) => {
  if (query === PULL_REQUEST_FOR_BRANCH_QUERY) {
    return { repository: { pullRequests: { nodes: variables.branch === BRANCH ? [{ number: PR_NUMBER }] : [] } } };
  }
  if (query === PULL_REQUEST_QUERY) {
    return { repository: { pullRequest: variables.number === PR_NUMBER ? pullRequestNode(await branchCommits()) : null } };
  }
  if (query === VIEWER_QUERY) return { viewer: { login: "ana" } };
  throw new Error("demo: o GitHub falso só responde às consultas do roteiro (PR, branch e viewer); nada é publicado.");
}) as GraphQL;

const rest: Rest = async () => {
  throw new Error("demo: o GitHub falso não publica nada.");
};

process.exitCode = await main(process.argv.slice(2), {
  ...defaultContext(),
  cwd,
  now: () => NOW,
  graphql: async () => graphql,
  rest: async () => rest,
});

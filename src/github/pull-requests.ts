import type { PullRequest, PullRequestState, RepoRef, ReviewThread, ThreadComment } from "../domain/types.ts";
import type { GraphQL } from "./graphql.ts";

/** Same shape for merged history (scan) and a single open PR (status, resolve). */
const PULL_REQUEST_FIELDS = `
  number title url state createdAt mergedAt headRefName headRefOid baseRefName
  author { login __typename }
  commits(last: 100) { nodes { commit { oid } } }
  reviewThreads(first: 100) {
    nodes {
      id isResolved isOutdated path line originalLine
      comments(first: 20) {
        nodes { url body createdAt author { login __typename } }
      }
    }
  }`;

export const MERGED_PRS_QUERY = `
query($owner: String!, $name: String!, $cursor: String, $pageSize: Int!) {
  repository(owner: $owner, name: $name) {
    pullRequests(first: $pageSize, after: $cursor, states: MERGED, orderBy: {field: CREATED_AT, direction: DESC}) {
      pageInfo { hasNextPage endCursor }
      nodes { ${PULL_REQUEST_FIELDS} }
    }
  }
}`;

export const PULL_REQUEST_QUERY = `
query($owner: String!, $name: String!, $number: Int!) {
  repository(owner: $owner, name: $name) {
    pullRequest(number: $number) { ${PULL_REQUEST_FIELDS} }
  }
}`;

export const PULL_REQUEST_FOR_BRANCH_QUERY = `
query($owner: String!, $name: String!, $branch: String!) {
  repository(owner: $owner, name: $name) {
    pullRequests(headRefName: $branch, states: OPEN, first: 1, orderBy: {field: CREATED_AT, direction: DESC}) {
      nodes { number }
    }
  }
}`;

interface Actor {
  login: string;
  __typename: string;
}

interface CommentNode {
  url: string;
  body: string;
  createdAt: string;
  author: Actor | null;
}

interface ThreadNode {
  id: string;
  isResolved: boolean;
  isOutdated: boolean;
  path: string;
  line: number | null;
  originalLine: number | null;
  comments: { nodes: CommentNode[] };
}

export interface PullRequestNode {
  number: number;
  title: string;
  url: string;
  state: PullRequestState;
  createdAt: string;
  mergedAt: string | null;
  headRefName: string;
  headRefOid: string;
  baseRefName: string;
  author: Actor | null;
  commits: { nodes: Array<{ commit: { oid: string } }> };
  reviewThreads: { nodes: ThreadNode[] };
}

interface MergedPrsPage {
  repository: {
    pullRequests: {
      pageInfo: { hasNextPage: boolean; endCursor: string | null };
      nodes: PullRequestNode[];
    };
  } | null;
}

const GHOST = "ghost";

function toComment(node: CommentNode): ThreadComment {
  return {
    author: node.author?.login ?? GHOST,
    authorIsBot: node.author?.__typename === "Bot",
    body: node.body,
    createdAt: node.createdAt,
    url: node.url,
  };
}

export function toPullRequest(node: PullRequestNode): PullRequest {
  const threads: ReviewThread[] = node.reviewThreads.nodes
    .filter((thread) => thread.comments.nodes.length > 0)
    .map((thread) => ({
      id: thread.id,
      path: thread.path,
      line: thread.line,
      originalLine: thread.originalLine,
      isResolved: thread.isResolved,
      isOutdated: thread.isOutdated,
      comments: thread.comments.nodes.map(toComment),
    }));
  return {
    number: node.number,
    title: node.title,
    url: node.url,
    author: node.author?.login ?? GHOST,
    state: node.state,
    createdAt: node.createdAt,
    mergedAt: node.mergedAt,
    headRefName: node.headRefName,
    headSha: node.headRefOid.toLowerCase(),
    baseRefName: node.baseRefName,
    commitShas: node.commits.nodes.map((entry) => entry.commit.oid.toLowerCase()),
    threads,
  };
}

function notFound(repo: RepoRef): Error {
  return new Error(`Repositório não encontrado ou sem acesso: ${repo.owner}/${repo.name}`);
}

const NOT_RESOLVED = /Could not resolve to a (PullRequest|Repository)\b/;

/** GitHub's English "Could not resolve to a …" as the pt-BR message for the repository or PR asked for; other errors pass through. */
function translateNotFound(error: unknown, repo: RepoRef, number?: number): unknown {
  const kind = error instanceof Error ? NOT_RESOLVED.exec(error.message)?.[1] : undefined;
  if (kind === "PullRequest") return new Error(`PR #${number ?? "?"} não encontrado em ${repo.owner}/${repo.name}.`);
  if (kind === "Repository") return notFound(repo);
  return error;
}

export interface FetchOptions {
  since: Date;
  maxPrs?: number;
  pageSize?: number;
  onPage?: (fetched: number, oldestCreatedAt: string) => void;
}

/** Merged PRs created since `since`, newest first. */
export async function fetchMergedPullRequests(graphql: GraphQL, repo: RepoRef, options: FetchOptions): Promise<PullRequest[]> {
  const sinceIso = options.since.toISOString();
  const result: PullRequest[] = [];
  let cursor: string | null = null;

  while (true) {
    const page: MergedPrsPage = await graphql<MergedPrsPage>(MERGED_PRS_QUERY, {
      owner: repo.owner,
      name: repo.name,
      cursor,
      pageSize: options.pageSize ?? 20,
    }).catch((error: unknown) => {
      throw translateNotFound(error, repo);
    });
    if (!page.repository) throw notFound(repo);

    const { nodes, pageInfo } = page.repository.pullRequests;
    let reachedWindowStart = false;
    for (const node of nodes) {
      if (node.createdAt < sinceIso) {
        reachedWindowStart = true;
        break;
      }
      result.push(toPullRequest(node));
      if (options.maxPrs !== undefined && result.length >= options.maxPrs) {
        options.onPage?.(result.length, node.createdAt);
        return result;
      }
    }
    const oldest = nodes.at(-1)?.createdAt;
    if (oldest) options.onPage?.(result.length, oldest);
    if (reachedWindowStart || !pageInfo.hasNextPage) return result;
    cursor = pageInfo.endCursor;
  }
}

/** One PR, in any state, with its threads and commits. */
export async function fetchPullRequest(graphql: GraphQL, repo: RepoRef, number: number): Promise<PullRequest> {
  const data = await graphql<{ repository: { pullRequest: PullRequestNode | null } | null }>(PULL_REQUEST_QUERY, {
    owner: repo.owner,
    name: repo.name,
    number,
  }).catch((error: unknown) => {
    throw translateNotFound(error, repo, number);
  });
  if (!data.repository) throw notFound(repo);
  if (!data.repository.pullRequest) throw new Error(`PR #${number} não encontrado em ${repo.owner}/${repo.name}.`);
  return toPullRequest(data.repository.pullRequest);
}

/** Number of the newest open PR whose head is `branch`, or null. */
export async function findOpenPullRequestForBranch(graphql: GraphQL, repo: RepoRef, branch: string): Promise<number | null> {
  const data = await graphql<{ repository: { pullRequests: { nodes: Array<{ number: number }> } } | null }>(
    PULL_REQUEST_FOR_BRANCH_QUERY,
    { owner: repo.owner, name: repo.name, branch },
  ).catch((error: unknown) => {
    throw translateNotFound(error, repo);
  });
  if (!data.repository) throw notFound(repo);
  return data.repository.pullRequests.nodes[0]?.number ?? null;
}

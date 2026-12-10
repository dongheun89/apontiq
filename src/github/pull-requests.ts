import type { PullRequest, PullRequestState, RepoRef, ReviewThread, ThreadComment } from "../domain/types.ts";
import { LocalizedError } from "../i18n/localized-error.ts";
import type { GraphQL, GraphQLErrorItem, QueryOptions } from "./graphql.ts";
import { formatRepo } from "./repo.ts";

const COMMENT_FIELDS = "url body createdAt author { login __typename }";

/**
 * What each commit node carries; the commits pages ask for the same fields.
 * `author.user` is the GitHub account linked to the commit email (null when
 * none is): the closure needs it to tell who may close a finding by SHA.
 */
const COMMIT_FIELDS = "commit { oid author { user { login } } }";

const COMMIT_USER_PATH = ["commit", "author", "user"];

/**
 * A commit email linked to an account GitHub can no longer return (suspended or deleted):
 * `author.user` comes back null with a NOT_FOUND error at its path, and the rest of the
 * page is right. That author is unknown, as with an email linked to no account (ADR-0008).
 */
function isMissingCommitAuthor(error: GraphQLErrorItem): boolean {
  const tail = error.path?.slice(-COMMIT_USER_PATH.length) ?? [];
  return error.type === "NOT_FOUND" && tail.length === COMMIT_USER_PATH.length && tail.every((key, index) => key === COMMIT_USER_PATH[index]);
}

/** For the queries that carry COMMIT_FIELDS. */
const COMMIT_QUERY_OPTIONS: QueryOptions = { tolerate: isMissingCommitAuthor };

const THREAD_FIELDS = `
  id isResolved isOutdated path line originalLine
  comments(first: 20) {
    pageInfo { hasNextPage endCursor }
    nodes { ${COMMENT_FIELDS} }
  }`;

/**
 * Same shape for merged history (scan) and a single PR (status, resolve,
 * reply). The `pageInfo`s tell whether GitHub had more than these first pages:
 * `fetchPullRequest` reads the rest, the scan only counts the cut.
 */
const PULL_REQUEST_FIELDS = `
  number title url state createdAt updatedAt mergedAt headRefName headRefOid baseRefName
  author { login __typename }
  commits(last: 100) {
    pageInfo { hasPreviousPage startCursor }
    nodes { ${COMMIT_FIELDS} }
  }
  reviewThreads(first: 100) {
    pageInfo { hasNextPage endCursor }
    nodes { ${THREAD_FIELDS} }
  }`;

export const MERGED_PRS_QUERY = `
query($owner: String!, $name: String!, $cursor: String, $pageSize: Int!, $orderField: IssueOrderField!) {
  repository(owner: $owner, name: $name) {
    pullRequests(first: $pageSize, after: $cursor, states: MERGED, orderBy: {field: $orderField, direction: DESC}) {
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

export const PULL_REQUEST_THREADS_QUERY = `
query($owner: String!, $name: String!, $number: Int!, $cursor: String!) {
  repository(owner: $owner, name: $name) {
    pullRequest(number: $number) {
      reviewThreads(first: 100, after: $cursor) {
        pageInfo { hasNextPage endCursor }
        nodes { ${THREAD_FIELDS} }
      }
    }
  }
}`;

export const THREAD_COMMENTS_QUERY = `
query($id: ID!, $cursor: String!) {
  node(id: $id) {
    ... on PullRequestReviewThread {
      comments(first: 100, after: $cursor) {
        pageInfo { hasNextPage endCursor }
        nodes { ${COMMENT_FIELDS} }
      }
    }
  }
}`;

/** Commits are read backwards from the newest, like the first page (`last: 100`). */
export const PULL_REQUEST_COMMITS_QUERY = `
query($owner: String!, $name: String!, $number: Int!, $cursor: String!) {
  repository(owner: $owner, name: $name) {
    pullRequest(number: $number) {
      commits(last: 100, before: $cursor) {
        pageInfo { hasPreviousPage startCursor }
        nodes { ${COMMIT_FIELDS} }
      }
    }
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

interface ForwardPage {
  hasNextPage: boolean;
  endCursor: string | null;
}

interface BackwardPage {
  hasPreviousPage: boolean;
  startCursor: string | null;
}

interface CommitNode {
  commit: { oid: string; author: { user: { login: string } | null } | null };
}

interface ThreadNode {
  id: string;
  isResolved: boolean;
  isOutdated: boolean;
  path: string;
  line: number | null;
  originalLine: number | null;
  comments: { pageInfo: ForwardPage; nodes: CommentNode[] };
}

export interface PullRequestNode {
  number: number;
  title: string;
  url: string;
  state: PullRequestState;
  createdAt: string;
  updatedAt: string;
  mergedAt: string | null;
  headRefName: string;
  headRefOid: string;
  baseRefName: string;
  author: Actor | null;
  commits: { pageInfo: BackwardPage; nodes: CommitNode[] };
  reviewThreads: { pageInfo: ForwardPage; nodes: ThreadNode[] };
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

/** True when GitHub has threads, comments or commits beyond what `node` carries. */
export function isTruncated(node: PullRequestNode): boolean {
  return (
    node.reviewThreads.pageInfo.hasNextPage ||
    node.commits.pageInfo.hasPreviousPage ||
    node.reviewThreads.nodes.some((thread) => thread.comments.pageInfo.hasNextPage)
  );
}

/** Login of each commit's GitHub author, by lowercase SHA; commits with no linked account stay out. */
function commitAuthorsOf(nodes: readonly CommitNode[]): Record<string, string> {
  const authors: Record<string, string> = {};
  for (const { commit } of nodes) {
    const login = commit.author?.user?.login;
    if (login) authors[commit.oid.toLowerCase()] = login;
  }
  return authors;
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
    updatedAt: node.updatedAt,
    mergedAt: node.mergedAt,
    headRefName: node.headRefName,
    headSha: node.headRefOid.toLowerCase(),
    baseRefName: node.baseRefName,
    commitShas: node.commits.nodes.map((entry) => entry.commit.oid.toLowerCase()),
    commitAuthors: commitAuthorsOf(node.commits.nodes),
    threads,
    ...(isTruncated(node) ? { truncated: true } : {}),
  };
}

function notFound(repo: RepoRef): Error {
  return new LocalizedError((messages) => messages.github.repoNotFound(formatRepo(repo)));
}

const NOT_RESOLVED = /Could not resolve to a (PullRequest|Repository)\b/;

/** GitHub's English "Could not resolve to a …" as the CLI's own error for the repository or PR asked for; other errors pass through. */
function translateNotFound(error: unknown, repo: RepoRef, number?: number): unknown {
  const kind = error instanceof Error ? NOT_RESOLVED.exec(error.message)?.[1] : undefined;
  if (kind === "PullRequest") return new LocalizedError((messages) => messages.github.pullRequestNotFound(number ?? "?", formatRepo(repo)));
  if (kind === "Repository") return notFound(repo);
  return error;
}

/** Newest first by creation date (the history walk) or by last update (what changed since the last scan). */
export type MergedOrder = "CREATED_AT" | "UPDATED_AT";

export interface MergedPage {
  /** In the order asked for, newest first. */
  pullRequests: Array<{ pullRequest: PullRequest; updatedAt: string }>;
  /** Cursor of the next page; null on the last one. */
  next: string | null;
}

/** One page of merged PRs, each with the first pages of its threads, comments and commits. */
export async function fetchMergedPage(
  graphql: GraphQL,
  repo: RepoRef,
  page: { order: MergedOrder; cursor: string | null; pageSize: number },
): Promise<MergedPage> {
  const data = await graphql<MergedPrsPage>(
    MERGED_PRS_QUERY,
    { owner: repo.owner, name: repo.name, cursor: page.cursor, pageSize: page.pageSize, orderField: page.order },
    COMMIT_QUERY_OPTIONS,
  ).catch((error: unknown) => {
    throw translateNotFound(error, repo);
  });
  if (!data.repository) throw notFound(repo);
  const { nodes, pageInfo } = data.repository.pullRequests;
  return {
    // The scan keeps the first pages of each PR; `truncated` puts the cut in the report.
    pullRequests: nodes.map((node) => ({ pullRequest: toPullRequest(node), updatedAt: node.updatedAt })),
    next: pageInfo.hasNextPage ? pageInfo.endCursor : null,
  };
}

type PullRequestPage<T> = { repository: { pullRequest: T | null } | null };

/** Reads the pages the first query left out: threads, then comments of each thread, then older commits. */
async function completePullRequest(graphql: GraphQL, repo: RepoRef, node: PullRequestNode): Promise<PullRequestNode> {
  const vars = { owner: repo.owner, name: repo.name, number: node.number };
  const threads = [...node.reviewThreads.nodes];
  let threadPage = node.reviewThreads.pageInfo;
  while (threadPage.hasNextPage) {
    const data = await graphql<PullRequestPage<Pick<PullRequestNode, "reviewThreads">>>(PULL_REQUEST_THREADS_QUERY, { ...vars, cursor: threadPage.endCursor });
    const next = data.repository?.pullRequest?.reviewThreads;
    if (!next) throw new LocalizedError((messages) => messages.github.threadsStopped(node.number));
    threads.push(...next.nodes);
    threadPage = next.pageInfo;
  }

  const fullThreads: ThreadNode[] = [];
  for (const thread of threads) {
    const comments = [...thread.comments.nodes];
    let commentPage = thread.comments.pageInfo;
    while (commentPage.hasNextPage) {
      const data = await graphql<{ node: { comments: ThreadNode["comments"] } | null }>(THREAD_COMMENTS_QUERY, { id: thread.id, cursor: commentPage.endCursor });
      if (!data.node) throw new LocalizedError((messages) => messages.github.commentsStopped(thread.id));
      comments.push(...data.node.comments.nodes);
      commentPage = data.node.comments.pageInfo;
    }
    fullThreads.push({ ...thread, comments: { pageInfo: commentPage, nodes: comments } });
  }

  let commits = [...node.commits.nodes];
  let commitPage = node.commits.pageInfo;
  while (commitPage.hasPreviousPage) {
    const data = await graphql<PullRequestPage<Pick<PullRequestNode, "commits">>>(
      PULL_REQUEST_COMMITS_QUERY,
      { ...vars, cursor: commitPage.startCursor },
      COMMIT_QUERY_OPTIONS,
    );
    const previous = data.repository?.pullRequest?.commits;
    if (!previous) throw new LocalizedError((messages) => messages.github.commitsStopped(node.number));
    commits = [...previous.nodes, ...commits];
    commitPage = previous.pageInfo;
  }

  return {
    ...node,
    commits: { pageInfo: commitPage, nodes: commits },
    reviewThreads: { pageInfo: threadPage, nodes: fullThreads },
  };
}

/** One PR, in any state, with every thread, comment and commit (all pages). */
export async function fetchPullRequest(graphql: GraphQL, repo: RepoRef, number: number): Promise<PullRequest> {
  const data = await graphql<{ repository: { pullRequest: PullRequestNode | null } | null }>(
    PULL_REQUEST_QUERY,
    { owner: repo.owner, name: repo.name, number },
    COMMIT_QUERY_OPTIONS,
  ).catch((error: unknown) => {
    throw translateNotFound(error, repo, number);
  });
  if (!data.repository) throw notFound(repo);
  if (!data.repository.pullRequest) throw new LocalizedError((messages) => messages.github.pullRequestNotFound(number, formatRepo(repo)));
  const node = await completePullRequest(graphql, repo, data.repository.pullRequest).catch((error: unknown) => {
    throw translateNotFound(error, repo, number);
  });
  return toPullRequest(node);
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

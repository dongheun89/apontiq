import type { GraphQL } from "./graphql.ts";

export const REPLY_MUTATION = `
mutation($threadId: ID!, $body: String!) {
  addPullRequestReviewThreadReply(input: { pullRequestReviewThreadId: $threadId, body: $body }) {
    comment { url }
  }
}`;

export const VIEWER_QUERY = `query { viewer { login } }`;

/** Login of the account the token belongs to: the one `replyToThread` posts as. */
export async function fetchViewerLogin(graphql: GraphQL): Promise<string> {
  const data = await graphql<{ viewer: { login: string } }>(VIEWER_QUERY, {});
  return data.viewer.login;
}

/** Posts a reply on a review thread, as the authenticated account. Never resolves the thread. */
export async function replyToThread(graphql: GraphQL, threadId: string, body: string): Promise<string> {
  const data = await graphql<{ addPullRequestReviewThreadReply: { comment: { url: string } | null } | null }>(REPLY_MUTATION, {
    threadId,
    body,
  });
  const url = data.addPullRequestReviewThreadReply?.comment?.url;
  if (!url) throw new Error("O GitHub não devolveu o comentário criado.");
  return url;
}

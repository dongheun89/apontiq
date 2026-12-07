import type { Closure, ReplyVerdict, ReviewThread, ReviewerKind, ThreadComment } from "./types.ts";

const SHA_LIKE = /\b[0-9a-f]{7,40}\b/g;

export function reviewerKind(comment: ThreadComment, prAuthor: string): ReviewerKind {
  if (comment.authorIsBot || comment.author.endsWith("[bot]")) return "bot";
  if (comment.author === prAuthor) return "self";
  return "peer";
}

/** True when the text names a commit of the PR, by full SHA, short SHA or commit URL. */
export function citesPrCommit(text: string, commitShas: readonly string[]): boolean {
  const candidates = text.toLowerCase().match(SHA_LIKE) ?? [];
  return candidates.some((candidate) => commitShas.some((sha) => sha.startsWith(candidate)));
}

export function hasReplies(thread: ReviewThread): boolean {
  return thread.comments.length > 1;
}

/**
 * State of a finding at merge time. Mechanical signals win: a reply citing a PR
 * commit means fixed. The classifier verdict only decides replies without a SHA.
 */
export function closureOf(thread: ReviewThread, commitShas: readonly string[], verdict?: ReplyVerdict): Closure {
  const replies = thread.comments.slice(1);
  if (replies.some((reply) => citesPrCommit(reply.body, commitShas))) return "corrigido";
  if (replies.length > 0 && verdict === "aceite") return "corrigido";
  if (replies.length > 0 && verdict === "recusa") return "recusado";
  if (thread.isResolved) return "resolvido_sem_registro";
  if (thread.isOutdated) return "alterado_sem_registro";
  return "ignorado";
}

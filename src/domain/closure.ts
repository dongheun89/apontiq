import type { Closure, PullRequest, ReplyVerdict, ReviewThread, ReviewerKind, ThreadComment } from "./types.ts";

const SHA_LIKE = /\b[0-9a-f]{7,40}\b/g;

export function reviewerKind(comment: ThreadComment, prAuthor: string): ReviewerKind {
  if (comment.authorIsBot || comment.author.endsWith("[bot]")) return "bot";
  if (comment.author === prAuthor) return "self";
  return "peer";
}

/** Full SHAs of the PR commits the text names, by full SHA, short SHA or commit URL. */
export function citedPrCommits(text: string, commitShas: readonly string[]): string[] {
  const candidates = text.toLowerCase().match(SHA_LIKE) ?? [];
  return commitShas.filter((sha) => candidates.some((candidate) => sha.startsWith(candidate)));
}

/** True when the text names a commit of the PR, by full SHA, short SHA or commit URL. */
export function citesPrCommit(text: string, commitShas: readonly string[]): boolean {
  return citedPrCommits(text, commitShas).length > 0;
}

/** What the closure reads of a PR: its author and its commits with their authors. */
export type ClosureEvidence = Pick<PullRequest, "author" | "commitShas" | "commitAuthors">;

/** The login GitHub gives every deleted account: two "ghost" comments may be two different people. */
const GHOST = "ghost";

function sameLogin(a: string | undefined, b: string): boolean {
  return a !== undefined && a.toLowerCase() === b.toLowerCase() && b.toLowerCase() !== GHOST;
}

/** True when `login` may close a finding by citing one of `cited`: the PR author, or the GitHub author of one of them. */
export function mayCloseBySha(login: string, pr: ClosureEvidence, cited: readonly string[]): boolean {
  if (sameLogin(pr.author, login)) return true;
  return cited.some((sha) => sameLogin(pr.commitAuthors?.[sha], login));
}

/**
 * True when the reply closes the finding by SHA (ADR-0008): it cites a PR
 * commit and comes from the PR author or from the GitHub author of a cited
 * commit. Bots never do, not even a bot that opened the PR.
 */
export function closesBySha(reply: ThreadComment, pr: ClosureEvidence): boolean {
  if (reviewerKind(reply, pr.author) === "bot") return false;
  const cited = citedPrCommits(reply.body, pr.commitShas);
  return cited.length > 0 && mayCloseBySha(reply.author, pr, cited);
}

export function hasReplies(thread: ReviewThread): boolean {
  return thread.comments.length > 1;
}

/** True when a person replied: a bot reply, from the reviewer itself or another bot, answers nothing. */
export function hasPersonReplies(thread: ReviewThread, prAuthor: string): boolean {
  return thread.comments.slice(1).some((reply) => reviewerKind(reply, prAuthor) !== "bot");
}

/** True when bots and people both replied: the only threads where a verdict over people's replies alone can differ from the full one. */
export function hasBotAndPersonReplies(thread: ReviewThread, prAuthor: string): boolean {
  const fromBot = thread.comments.slice(1).map((reply) => reviewerKind(reply, prAuthor) === "bot");
  return fromBot.includes(true) && fromBot.includes(false);
}

/** The thread with only the replies people wrote: a bot reply, from the reviewer itself or another bot, answers nothing. */
export function withoutBotReplies(thread: ReviewThread, prAuthor: string): ReviewThread {
  const [opening, ...replies] = thread.comments;
  if (!opening) return thread;
  return { ...thread, comments: [opening, ...replies.filter((reply) => reviewerKind(reply, prAuthor) !== "bot")] };
}

/**
 * State of a finding at merge time. Mechanical signals win: a reply by the PR
 * author or by the commit author citing a PR commit means fixed (`closesBySha`).
 * The classifier verdict decides every other reply, with or without a SHA.
 */
export function closureOf(thread: ReviewThread, pr: ClosureEvidence, verdict?: ReplyVerdict): Closure {
  const replies = thread.comments.slice(1);
  if (replies.some((reply) => closesBySha(reply, pr))) return "corrigido";
  if (replies.length > 0 && verdict === "aceite") return "corrigido";
  if (replies.length > 0 && verdict === "recusa") return "recusado";
  if (thread.isResolved) return "resolvido_sem_registro";
  if (thread.isOutdated) return "alterado_sem_registro";
  return "ignorado";
}

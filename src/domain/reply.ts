import { messagesFor, type Language } from "../i18n/language.ts";
import { mayCloseBySha, type ClosureEvidence } from "./closure.ts";
import { findingShortId, SHORT_ID_PREFIX, type FindingState } from "./finding.ts";
import type { ReviewThread } from "./types.ts";

const HEX = /^[0-9a-f]{7,40}$/;

export type ThreadLookup =
  | { kind: "found"; thread: ReviewThread }
  | { kind: "unknown" }
  | { kind: "ambiguous"; threads: ReviewThread[] };

const SHORT_ID = new RegExp(`^(?:${SHORT_ID_PREFIX})?([0-9a-f]{7})$`);

/** A thread by the short id `status` prints (`a-f750f21`, or `f750f21` as older versions printed it) or by its full node id. */
export function findThread(threads: readonly ReviewThread[], id: string): ThreadLookup {
  const exact = threads.find((thread) => thread.id === id);
  if (exact) return { kind: "found", thread: exact };
  const hex = SHORT_ID.exec(id.toLowerCase())?.[1];
  if (!hex) return { kind: "unknown" };
  const wanted = SHORT_ID_PREFIX + hex;
  const matches = threads.filter((thread) => findingShortId(thread.id) === wanted);
  if (matches.length === 0) return { kind: "unknown" };
  return matches.length === 1 ? { kind: "found", thread: matches[0]! } : { kind: "ambiguous", threads: matches };
}

/** The commit of the PR that `sha` (7 to 40 hex chars) names, or null when it names none. */
export function matchPrCommit(sha: string, commitShas: readonly string[]): string | null {
  const wanted = sha.toLowerCase();
  if (!HEX.test(wanted)) return null;
  return commitShas.find((candidate) => candidate.startsWith(wanted)) ?? null;
}

const isBot = (login: string): boolean => login.endsWith("[bot]");

/**
 * Why a `--sha` reply posted by `login` will not close the finding mechanically
 * (ADR-0008): the account is neither the PR author nor the GitHub author of
 * `commit`, or it is a bot. null when the reply closes by SHA.
 */
export function shaReplyWarning(login: string, pr: ClosureEvidence, commit: string, language: Language): string | null {
  if (!isBot(login) && mayCloseBySha(login, pr, [commit])) return null;
  const commitAuthor = pr.commitAuthors?.[commit];
  const closers = [...new Set([pr.author, commitAuthor].filter((name): name is string => !!name && !isBot(name) && name !== "ghost"))];
  return messagesFor(language).commands.reply.shaDoesNotClose({
    login,
    prAuthor: pr.author,
    commit: commit.slice(0, 7),
    commitAuthor: commitAuthor ?? null,
    closers,
  });
}

export type Decision = { kind: "fixed"; sha: string } | { kind: "refused"; reason: string };

/**
 * Body of the reply, in the language of whoever runs the command. The fixed
 * form carries the SHA verbatim so the mechanical closure of ADR-0005
 * recognises it; the closure reads the SHA and never the sentence, so a reply
 * in either language closes alike. The refusal carries no SHA on purpose.
 */
export function replyBody(decision: Decision, language: Language, message?: string): string {
  const messages = messagesFor(language).commands.reply;
  const head = decision.kind === "fixed" ? messages.fixedBody(decision.sha) : messages.refusedBody(decision.reason);
  const extra = message?.trim();
  return extra ? `${head}\n\n${extra}` : head;
}

/**
 * Why a reply on this thread is probably a mistake: it already has a recorded
 * decision. Resolved or changed without a record pass, because the reply is
 * the missing record: pushing the fix outdates the thread before `reply --sha`
 * runs. A duplicate gets no warning: each thread of a group needs its own reply for the group to close.
 */
export function replyWarnings(thread: { state: FindingState }, language: Language): string[] {
  const messages = messagesFor(language).commands.reply;
  const recorded: Partial<Record<FindingState, string>> = { corrigido: messages.alreadyFixed, recusado: messages.alreadyRefused };
  const warning = recorded[thread.state];
  return warning ? [warning] : [];
}

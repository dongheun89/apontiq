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
export function shaReplyWarning(login: string, pr: ClosureEvidence, commit: string): string | null {
  if (!isBot(login) && mayCloseBySha(login, pr, [commit])) return null;
  const short = commit.slice(0, 7);
  const commitAuthor = pr.commitAuthors?.[commit];
  const closers = [...new Set([pr.author, commitAuthor].filter((name): name is string => !!name && !isBot(name) && name !== "ghost"))];
  const who = closers.length > 0 ? `Para fechar pelo SHA, peça para ${closers.join(" ou ")} responder.` : "Neste PR, nenhuma conta fecha o achado por esse SHA.";
  return (
    `A resposta sai pela conta ${login}, que não fecha o achado pelo SHA: só o autor do PR (${pr.author}) e o autor do commit ${short} ` +
    `(${commitAuthor ?? "sem conta do GitHub ligada ao e-mail do commit"}) fecham. ` +
    `O estado vai depender do classificador ler a resposta como aceite. ${who}`
  );
}

export type Decision = { kind: "fixed"; sha: string } | { kind: "refused"; reason: string };

/**
 * Body of the reply. The fixed form carries the SHA verbatim so the mechanical
 * closure of ADR-0005 recognises it; the refusal carries no SHA on purpose.
 */
export function replyBody(decision: Decision, message?: string): string {
  const head = decision.kind === "fixed" ? `Corrigido em ${decision.sha}.` : `Não vou aplicar: ${decision.reason}`;
  const extra = message?.trim();
  return extra ? `${head}\n\n${extra}` : head;
}

/** States whose thread already carries a decision reply. */
const RECORDED_STATE_LABEL: Partial<Record<FindingState, string>> = {
  corrigido: "corrigida",
  recusado: "recusada",
};

/**
 * Why a reply on this thread is probably a mistake: it already has a recorded
 * decision. Resolved or changed without a record pass, because the reply is
 * the missing record: pushing the fix outdates the thread before `reply --sha`
 * runs. A duplicate gets no warning: each thread of a group needs its own reply for the group to close.
 */
export function replyWarnings(thread: { state: FindingState }): string[] {
  const label = RECORDED_STATE_LABEL[thread.state];
  return label ? [`Esta thread já está ${label}.`] : [];
}

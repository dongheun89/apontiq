import { findingShortId } from "./finding.ts";
import type { ReviewThread } from "./types.ts";

const HEX = /^[0-9a-f]{7,40}$/;

export type ThreadLookup =
  | { kind: "found"; thread: ReviewThread }
  | { kind: "unknown" }
  | { kind: "ambiguous"; threads: ReviewThread[] };

/** A thread by the short id `status` prints or by its full node id. */
export function findThread(threads: readonly ReviewThread[], id: string): ThreadLookup {
  const exact = threads.find((thread) => thread.id === id);
  if (exact) return { kind: "found", thread: exact };
  const wanted = id.toLowerCase();
  if (!/^[0-9a-f]{7}$/.test(wanted)) return { kind: "unknown" };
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

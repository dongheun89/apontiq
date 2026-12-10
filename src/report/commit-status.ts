import type { FindingCounts } from "../domain/finding.ts";
import { messagesFor, type Language } from "../i18n/language.ts";

/** The same in every language: branch protection names it as a required check (ADR-0011). */
export const STATUS_CONTEXT = "apontiq/fechamento";
const MAX_DESCRIPTION = 140;

export interface CommitStatusPayload {
  state: "failure" | "success";
  description: string;
}

/**
 * Same counts as the `status` header (`countFindings`): a duplicate group is one finding.
 * `unthemed` threads (the classifier ran but left them without a theme) fail
 * the status: their graves are unknown. They lead the description so the
 * 140-char cut never drops the reason.
 */
export function commitStatusPayload(
  counts: Pick<FindingCounts, "gravePending" | "pending" | "decided">,
  language: Language,
  options: { unthemed?: number } = {},
): CommitStatusPayload {
  const t = messagesFor(language).status.commitStatus;
  const unthemed = options.unthemed ?? 0;
  const parts: string[] = [];
  if (unthemed > 0) parts.push(t.unthemed(unthemed));
  if (counts.gravePending > 0) parts.push(t.gravePending(counts.gravePending));
  parts.push(t.pending(counts.pending));
  parts.push(t.decided(counts.decided));
  return {
    state: counts.gravePending > 0 || unthemed > 0 ? "failure" : "success",
    description: parts.join(" · ").slice(0, MAX_DESCRIPTION),
  };
}

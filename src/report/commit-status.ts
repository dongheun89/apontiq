import type { FindingCounts } from "../domain/finding.ts";
import { messagesFor, type Language } from "../i18n/language.ts";

/** The same in every language: branch protection names it as a required check (ADR-0011). */
export const STATUS_CONTEXT = "apontiq/fechamento";
const MAX_DESCRIPTION = 140;
const SEPARATOR = " · ";

export interface CommitStatusPayload {
  state: "failure" | "success";
  description: string;
}

/**
 * Same counts as the `status` header (`countFindings`): a duplicate group is one finding.
 * Three causes fail the status whatever the counts, and lead the description
 * so the 140-char cut never drops them: the other PRs on the head commit could
 * not be read (`sameHeadUnchecked`); another open PR has that commit
 * (`sameHead`), and its run would publish over this one; `unthemed` threads
 * (the classifier ran but left them without a theme), whose graves are unknown.
 * The other PRs' numbers come after both causes and take only the room the
 * counts leave: whole numbers, then how many did not fit.
 */
export function commitStatusPayload(
  counts: Pick<FindingCounts, "gravePending" | "pending" | "decided">,
  language: Language,
  options: { unthemed?: number; sameHead?: readonly number[]; sameHeadUnchecked?: boolean } = {},
): CommitStatusPayload {
  const t = messagesFor(language).status.commitStatus;
  const unthemed = options.unthemed ?? 0;
  const sameHead = options.sameHead ?? [];
  const causes: string[] = [];
  if (options.sameHeadUnchecked) causes.push(t.sameHeadUnchecked);
  if (sameHead.length > 0) causes.push(t.sameHead(sameHead.length));
  if (unthemed > 0) causes.push(t.unthemed(unthemed));
  const tally: string[] = [];
  if (counts.gravePending > 0) tally.push(t.gravePending(counts.gravePending));
  tally.push(t.pending(counts.pending));
  tally.push(t.decided(counts.decided));
  const room = MAX_DESCRIPTION - [...causes, ...tally].join(SEPARATOR).length - SEPARATOR.length;
  const list = fitPullRequests(sameHead, room, t.sameHeadList);
  return {
    state: counts.gravePending > 0 || unthemed > 0 || sameHead.length > 0 || options.sameHeadUnchecked ? "failure" : "success",
    description: [...causes, ...(list === null ? [] : [list]), ...tally].join(SEPARATOR).slice(0, MAX_DESCRIPTION),
  };
}

/** The most leading PR numbers that fit in `room`, with how many were left out; null when not even one fits. */
function fitPullRequests(prs: readonly number[], room: number, format: (shown: readonly number[], hidden: number) => string): string | null {
  for (let shown = prs.length; shown > 0; shown--) {
    const text = format(prs.slice(0, shown), prs.length - shown);
    if (text.length <= room) return text;
  }
  return null;
}

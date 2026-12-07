import type { FindingCounts } from "../domain/finding.ts";

export const STATUS_CONTEXT = "apontiq/fechamento";
const MAX_DESCRIPTION = 140;

export interface CommitStatusPayload {
  state: "failure" | "success";
  description: string;
}

/** Same counts as the `status` header (`countFindings`): a duplicate group is one finding. */
export function commitStatusPayload(counts: Pick<FindingCounts, "gravePending" | "pending" | "decided">): CommitStatusPayload {
  const parts: string[] = [];
  if (counts.gravePending > 0) parts.push(`${counts.gravePending} ${counts.gravePending === 1 ? "grave pendente" : "graves pendentes"}`);
  parts.push(`${counts.pending} ${counts.pending === 1 ? "pendente" : "pendentes"}`);
  parts.push(`${counts.decided} ${counts.decided === 1 ? "decidido" : "decididos"}`);
  return {
    state: counts.gravePending > 0 ? "failure" : "success",
    description: parts.join(" · ").slice(0, MAX_DESCRIPTION),
  };
}

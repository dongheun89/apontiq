import { needsDecision } from "../domain/finding.ts";
import type { StatusReport } from "./status.ts";

export const STATUS_CONTEXT = "apontiq/fechamento";
const MAX_DESCRIPTION = 140;

/** Counts of decision groups: a duplicate group counts once, however many threads it has. */
export interface ClosureCounts {
  gravePending: number;
  pending: number;
  decided: number;
}

export interface CommitStatusPayload {
  state: "failure" | "success";
  description: string;
}

/** A group needs a decision while any of its findings does. Members follow their leader in `findings`. */
export function closureCounts(report: StatusReport): ClosureCounts {
  const groups = new Map<string, StatusReport["findings"]>();
  for (const finding of report.findings) {
    const key = finding.duplicateOf ?? finding.id;
    groups.set(key, [...(groups.get(key) ?? []), finding]);
  }
  const counts: ClosureCounts = { gravePending: 0, pending: 0, decided: 0 };
  for (const group of groups.values()) {
    const open = group.filter((finding) => needsDecision(finding.state));
    if (open.length === 0) counts.decided += 1;
    else {
      counts.pending += 1;
      if (open.some((finding) => finding.grave)) counts.gravePending += 1;
    }
  }
  return counts;
}

export function commitStatusPayload(counts: ClosureCounts): CommitStatusPayload {
  const parts: string[] = [];
  if (counts.gravePending > 0) parts.push(`${counts.gravePending} ${counts.gravePending === 1 ? "grave pendente" : "graves pendentes"}`);
  parts.push(`${counts.pending} ${counts.pending === 1 ? "pendente" : "pendentes"}`);
  parts.push(`${counts.decided} ${counts.decided === 1 ? "decidido" : "decididos"}`);
  return {
    state: counts.gravePending > 0 ? "failure" : "success",
    description: parts.join(" · ").slice(0, MAX_DESCRIPTION),
  };
}

import { highestSeverity } from "../domain/bot-severity.ts";
import { FINDING_STATES, needsDecision, type FindingState } from "../domain/finding.ts";
import type { PullRequestState, ReviewerKind } from "../domain/types.ts";
import type { StatusFinding, StatusReport } from "./status.ts";

const STATE_LABEL: Record<FindingState, [string, string]> = {
  pendente: ["pendente", "pendentes"],
  ignorado: ["ignorado", "ignorados"],
  corrigido: ["corrigido", "corrigidos"],
  recusado: ["recusado", "recusados"],
  resolvido_sem_registro: ["resolvido sem registro", "resolvidos sem registro"],
  alterado_sem_registro: ["alterado sem registro", "alterados sem registro"],
};

const KIND_LABEL: Record<ReviewerKind, string> = { bot: "bot", peer: "colega", self: "autor do PR" };

const PR_STATE_LABEL: Record<PullRequestState, string> = { OPEN: "aberto", CLOSED: "fechado sem merge", MERGED: "mergeado" };

function count(n: number, [one, many]: [string, string]): string {
  return `${n} ${n === 1 ? one : many}`;
}

function stateLabel(state: FindingState): string {
  return STATE_LABEL[state][0];
}

function where(finding: StatusFinding): string {
  if (finding.line !== null) return `\`${finding.path}:${finding.line}\``;
  if (finding.originalLine !== null) return `\`${finding.path}:${finding.originalLine}\` (desatualizada)`;
  return `\`${finding.path}\``;
}

function who(finding: StatusFinding): string {
  return `${finding.reviewer} (${KIND_LABEL[finding.reviewerKind]})`;
}

/** The highest severity a bot wrote in the group, as a head part. */
function severityOf(group: readonly StatusFinding[]): string[] {
  const severity = highestSeverity(group.map((finding) => finding.severity));
  return severity ? [`severidade ${severity.label}`] : [];
}

function link(finding: StatusFinding): string {
  return `[${finding.id}](${finding.url})`;
}

function theme(finding: StatusFinding): string {
  return finding.theme === null ? "_sem tema_" : `\`${finding.theme}\``;
}

/** Findings (a duplicate group counts once) by group state: pending first, then the decided ones broken down. */
function summaryLine(report: StatusReport): string {
  const { summary } = report;
  const parts: string[] = [];
  const pendingState = report.pullRequest.state === "MERGED" ? "ignorado" : "pendente";
  if (summary.pending > 0) {
    const graves = summary.gravePending > 0 ? ` (${count(summary.gravePending, ["grave", "graves"])})` : "";
    parts.push(`${count(summary.pending, STATE_LABEL[pendingState])}${graves}`);
  }
  if (summary.decided > 0) {
    const breakdown = FINDING_STATES.filter((state) => !needsDecision(state) && summary.byState[state] > 0)
      .map((state) => count(summary.byState[state], STATE_LABEL[state]))
      .join(", ");
    parts.push(`${count(summary.decided, ["decidido", "decididos"])} (${breakdown})`);
  }
  if (summary.duplicateGroups > 0) parts.push(count(summary.duplicateGroups, ["grupo de duplicatas", "grupos de duplicatas"]));
  return `${count(summary.findings, ["achado", "achados"])} em ${count(summary.threads, ["thread", "threads"])}: ${parts.join(" · ")}`;
}

/** Findings regrouped under the leader of each duplicate group, in report order. */
function groups(findings: readonly StatusFinding[]): StatusFinding[][] {
  const byLeader = new Map<string, StatusFinding[]>();
  for (const finding of findings) {
    const key = finding.duplicateOf ?? finding.id;
    byLeader.set(key, [...(byLeader.get(key) ?? []), finding]);
  }
  return [...byLeader.values()];
}

function duplicateLines(group: readonly StatusFinding[]): string[] {
  return group.slice(1).map((finding) => `  - duplicata: ${where(finding)} · ${who(finding)} · ${stateLabel(finding.state)} · ${link(finding)}`);
}

/** Group line: the group's state up front; the leader's own state, when it differs, sits before its link as on a member line. */
function groupHead(group: readonly StatusFinding[], showGrave: boolean): string[] {
  const leader = group[0]!;
  const state = leader.groupState;
  return [
    ...(showGrave && group.some((finding) => finding.grave) ? ["**GRAVE**"] : []),
    ...(needsDecision(state) ? [] : [stateLabel(state)]),
    theme(leader),
    ...severityOf(group),
    where(leader),
    who(leader),
    ...(leader.state === state ? [] : [stateLabel(leader.state)]),
    link(leader),
  ];
}

function pendingItem(group: readonly StatusFinding[]): string[] {
  const leader = group[0]!;
  const lines = [`- ${groupHead(group, true).join(" · ")}`];
  if (leader.summary) lines.push(`  ${leader.summary}`);
  return [...lines, ...duplicateLines(group)];
}

function decidedItem(group: readonly StatusFinding[]): string[] {
  return [`- ${groupHead(group, false).join(" · ")}`, ...duplicateLines(group)];
}

export function renderStatusMarkdown(report: StatusReport): string {
  const { pullRequest: pr, summary } = report;
  const out: string[] = [`# Achados do PR #${pr.number}: ${pr.title}`, ""];
  out.push(`${pr.url} · ${PR_STATE_LABEL[pr.state]} · de ${pr.author}`, "");
  if (summary.findings === 0) {
    out.push("Nenhum achado neste PR.", "");
    return out.join("\n");
  }
  out.push(summaryLine(report), "");
  if (report.classifiers.length > 0) out.push(`Temas por ${report.classifiers.join(", ")}.`, "");
  if (summary.classified < summary.threads) {
    out.push(`_${summary.threads - summary.classified} thread(s) sem tema: sem classificação não há marca de grave nem duplicata._`, "");
  }

  // One item per finding, so each section's count is the header's.
  const all = groups(report.findings);
  const open = all.filter((group) => needsDecision(group[0]!.groupState));
  const decided = all.filter((group) => !needsDecision(group[0]!.groupState));

  if (open.length > 0) {
    out.push(`## ${pr.state === "MERGED" ? "Ignorados no merge" : "Pendentes"} (${summary.pending})`, "");
    for (const group of open) out.push(...pendingItem(group));
    out.push("");
  }
  if (decided.length > 0) {
    out.push(`## Decididos (${summary.decided})`, "");
    for (const group of decided) out.push(...decidedItem(group));
    out.push("");
  }
  return out.join("\n");
}

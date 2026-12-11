import { highestSeverity } from "../domain/bot-severity.ts";
import { FINDING_STATES, needsDecision } from "../domain/finding.ts";
import type { Messages } from "../i18n/en.ts";
import { messagesFor, type Language } from "../i18n/language.ts";
import { STATUS_CONTEXT } from "./commit-status.ts";
import type { StatusFinding, StatusReport } from "./status.ts";

type Text = Messages["status"]["report"];

function where(finding: StatusFinding, t: Text): string {
  if (finding.line !== null) return `\`${finding.path}:${finding.line}\``;
  if (finding.originalLine !== null) return `\`${finding.path}:${finding.originalLine}\` ${t.outdated}`;
  return `\`${finding.path}\``;
}

function who(finding: StatusFinding, t: Text): string {
  return `${finding.reviewer} (${t.kind[finding.reviewerKind]})`;
}

/** The highest severity a bot wrote in the group, as a head part. */
function severityOf(group: readonly StatusFinding[], t: Text): string[] {
  const severity = highestSeverity(group.map((finding) => finding.severity));
  return severity ? [t.severity(severity)] : [];
}

function link(finding: StatusFinding): string {
  return `[${finding.id}](${finding.url})`;
}

function theme(finding: StatusFinding, t: Text): string {
  return finding.theme === null ? t.noTheme : `\`${finding.theme}\``;
}

/** Findings (a duplicate group counts once) by group state: pending first, then the decided ones broken down. */
function summaryLine(report: StatusReport, t: Text): string {
  const { summary } = report;
  const parts: string[] = [];
  const pendingState = report.pullRequest.state === "MERGED" ? "ignorado" : "pendente";
  if (summary.pending > 0) {
    const graves = summary.gravePending > 0 ? ` (${t.graves(summary.gravePending)})` : "";
    parts.push(`${t.stateCount(summary.pending, pendingState)}${graves}`);
  }
  if (summary.decided > 0) {
    const breakdown = FINDING_STATES.filter((state) => !needsDecision(state) && summary.byState[state] > 0)
      .map((state) => t.stateCount(summary.byState[state], state))
      .join(", ");
    parts.push(t.decided(summary.decided, breakdown));
  }
  if (summary.duplicateGroups > 0) parts.push(t.duplicateGroups(summary.duplicateGroups));
  return t.counts(summary.findings, summary.threads, parts.join(" · "));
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

function duplicateLines(group: readonly StatusFinding[], t: Text): string[] {
  return group.slice(1).map((finding) => `  - ${t.duplicate}: ${where(finding, t)} · ${who(finding, t)} · ${t.state[finding.state]} · ${link(finding)}`);
}

/** Group line: the group's state up front; the leader's own state, when it differs, sits before its link as on a member line. */
function groupHead(group: readonly StatusFinding[], showGrave: boolean, t: Text): string[] {
  const leader = group[0]!;
  const state = leader.groupState;
  return [
    ...(showGrave && group.some((finding) => finding.grave) ? [t.grave] : []),
    ...(needsDecision(state) ? [] : [t.state[state]]),
    theme(leader, t),
    ...severityOf(group, t),
    where(leader, t),
    who(leader, t),
    ...(leader.state === state ? [] : [t.state[leader.state]]),
    link(leader),
  ];
}

function pendingItem(group: readonly StatusFinding[], t: Text): string[] {
  const leader = group[0]!;
  const lines = [`- ${groupHead(group, true, t).join(" · ")}`];
  if (leader.summary) lines.push(`  ${leader.summary}`);
  return [...lines, ...duplicateLines(group, t)];
}

function decidedItem(group: readonly StatusFinding[], t: Text): string[] {
  return [`- ${groupHead(group, false, t).join(" · ")}`, ...duplicateLines(group, t)];
}

export function renderStatusMarkdown(report: StatusReport, language: Language): string {
  const t = messagesFor(language).status.report;
  const { pullRequest: pr, summary } = report;
  const out: string[] = [t.title(pr.number, pr.title), ""];
  out.push(t.byline(pr.url, pr.state, pr.author), "");
  if (pr.state === "OPEN" && pr.sameHeadPullRequests.length > 0) out.push(t.sameHead(pr.sameHeadPullRequests, STATUS_CONTEXT), "");
  if (summary.findings === 0) {
    out.push(t.noFindings, "");
    return out.join("\n");
  }
  out.push(summaryLine(report, t), "");
  if (report.classifiers.length > 0) out.push(t.classifiers(report.classifiers.join(", ")), "");
  if (summary.classified < summary.threads) out.push(t.unthemed(summary.threads - summary.classified), "");

  // One item per finding, so each section's count is the header's.
  const all = groups(report.findings);
  const open = all.filter((group) => needsDecision(group[0]!.groupState));
  const decided = all.filter((group) => !needsDecision(group[0]!.groupState));

  if (open.length > 0) {
    out.push(pr.state === "MERGED" ? t.ignoredAtMergeHeading(summary.pending) : t.pendingHeading(summary.pending), "");
    for (const group of open) out.push(...pendingItem(group, t));
    out.push("");
  }
  if (decided.length > 0) {
    out.push(t.decidedHeading(summary.decided), "");
    for (const group of decided) out.push(...decidedItem(group, t));
    out.push("");
  }
  return out.join("\n");
}

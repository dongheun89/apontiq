import { CLOSURES } from "../domain/types.ts";
import type { Messages } from "../i18n/en.ts";
import { formatDay, formatNumber } from "../i18n/format.ts";
import { messagesFor, type Language } from "../i18n/language.ts";
import type { ClosureCounts, ScanReport } from "./aggregate.ts";
import { roundedPercent } from "./percent.ts";
import { renderPreflight } from "./preflight-markdown.ts";
import type { TeamRulesSection } from "./team-rules.ts";

const MAX_THEMES = 20;
const MAX_PRIORS = 25;
const MAX_PR_LINKS = 15;
const MAX_RULES = 20;
const MAX_RULE_CHARS = 140;

export function percent(part: number, total: number, language: Language): string {
  const value = roundedPercent(part, total);
  return value === null ? "—" : `${formatNumber(value, language, 1)}%`;
}

/** What every section needs to write in one language. */
interface Writer {
  language: Language;
  t: Messages["report"];
  /** Some thread has no verdict: Ignored splits into no reply and replied, no verdict. */
  splitIgnored: boolean;
}

/** The Ignored header, as one column or as no reply and replied, no verdict. */
function ignoredHeaders({ t, splitIgnored }: Writer): string[] {
  return splitIgnored ? [t.closure.noReply, t.closure.repliedWithoutVerdict] : [t.closureLabel.ignorado];
}

/** The Ignored count, as one cell or as no reply and replied, no verdict. */
function ignoredCounts(counts: ClosureCounts, { splitIgnored }: Writer): number[] {
  return splitIgnored ? [counts.ignorado - counts.repliedWithoutVerdict, counts.repliedWithoutVerdict] : [counts.ignorado];
}

function closureRow(label: string, counts: ClosureCounts, writer: Writer): string {
  const shares = CLOSURES.flatMap((closure) => (closure === "ignorado" ? ignoredCounts(counts, writer) : [counts[closure]]));
  const cells = shares.map((count) => percent(count, counts.total, writer.language));
  return `| ${label} | ${counts.total} | ${cells.join(" | ")} |`;
}

/** `[#7](url), [#8](url)`, cut at `MAX_PR_LINKS` with how many were left out. */
export function prLinks(prs: ReadonlyArray<{ number: number; url: string }>, t: Messages["report"]): string {
  const links = prs.slice(0, MAX_PR_LINKS).map((pr) => `[#${pr.number}](${pr.url})`).join(", ");
  return prs.length > MAX_PR_LINKS ? `${links}${t.andMore(prs.length - MAX_PR_LINKS)}` : links;
}

function scorecardLines(report: ScanReport, closureWriter: Writer): string[] {
  // The scorecard reads the people-only verdict, which an old cache entry lacks
  // even when the closure table has every verdict it reads.
  const splitIgnored = closureWriter.splitIgnored || report.reviewerScorecard.some((score) => score.closure.repliedWithoutVerdict > 0);
  const writer: Writer = { ...closureWriter, splitIgnored };
  const { t, language } = writer;
  const { scorecard, label, closureLabel } = t;
  const withThemes = report.classified > 0;
  const out = [`## ${scorecard.heading}`, ""];
  out.push(scorecard.intro, "");
  const legend = [scorecard.legend];
  if (splitIgnored) legend.push(scorecard.legendWithoutVerdict);
  if (withThemes) legend.push(scorecard.legendGrave, scorecard.legendRepetition);
  out.push(legend.join(" "), "");
  const headers = [
    label.reviewer,
    label.findings,
    label.prs,
    closureLabel.corrigido,
    closureLabel.recusado,
    scorecard.resolvedChangedLine,
    scorecard.resolvedUnchanged,
    closureLabel.alterado_sem_registro,
    ...ignoredHeaders(writer),
    scorecard.changedCode,
  ];
  if (withThemes) headers.push(scorecard.graveTheme, scorecard.graveIgnored, scorecard.repeats, scorecard.unique);
  out.push(`| ${headers.join(" | ")} |`, `|${headers.map(() => "---").join("|")}|`);
  for (const score of report.reviewerScorecard) {
    const { closure, findings } = score;
    const shares = [
      closure.corrigido,
      closure.recusado,
      score.resolvedChangedLine,
      score.resolvedUnchanged,
      closure.alterado_sem_registro,
      ...ignoredCounts(closure, writer),
      score.changedCode,
    ];
    const cells = [
      score.reviewer === null ? scorecard.groupLabel[score.kind] : `\`${score.reviewer}\``,
      String(findings),
      String(score.prs),
      ...shares.map((count) => percent(count, findings, language)),
    ];
    if (withThemes) {
      cells.push(
        percent(score.grave, score.classified, language),
        percent(score.graveIgnored, score.grave, language),
        percent(score.repeats, score.classified, language),
        percent(score.unique, score.classified, language),
      );
    }
    out.push(`| ${cells.join(" | ")} |`);
  }
  out.push("");
  if (!withThemes) out.push(`_${scorecard.classifierNote}_`, "");
  return out;
}

function scanSections(report: ScanReport, writer: Writer): string[] {
  const { t, language } = writer;
  const { label } = t;
  const out: string[] = [];
  out.push(`# ${t.summary.title(report.repo)}`, "");
  out.push(t.summary.window(formatDay(report.since, language), formatDay(report.until, language)), "");
  out.push("| | |", "|---|---|");
  out.push(`| ${label.prs} | ${t.summary.prs(report.pullRequests, report.pullRequestsWithThreads)} |`);
  out.push(`| ${label.threads} | ${report.threads} |`);
  out.push(`| ${label.classified} | ${t.summary.classified(report.classified, report.classifiers)} |`, "");
  if (writer.splitIgnored) out.push(t.summary.withoutClassifier(report.withoutVerdict, report.threads), "");
  if (report.truncatedPullRequests > 0) out.push(`_${t.summary.truncated(report.truncatedPullRequests)}_`, "");

  out.push(`## ${t.closure.heading}`, "");
  out.push(writer.splitIgnored ? t.closure.introWithoutVerdict : t.closure.intro, "");
  const headers = CLOSURES.flatMap((closure) => (closure === "ignorado" ? ignoredHeaders(writer) : [t.closureLabel[closure]]));
  out.push(`| ${label.reviewer} | ${label.threads} | ${headers.join(" | ")} |`);
  out.push(`|---|---|${headers.map(() => "---").join("|")}|`);
  for (const kind of ["bot", "peer", "self"] as const) {
    if (report.closureByKind[kind].total > 0) out.push(closureRow(t.kindLabel[kind], report.closureByKind[kind], writer));
  }
  out.push(closureRow(`**${label.total}**`, report.closure, writer), "");

  if (report.threads === 0) {
    out.push(`_${t.closure.noThreads}_`, "");
    return out;
  }

  const { graveIgnored } = report;
  if (graveIgnored.graveThreads > 0) {
    const summary = t.graveIgnored.summary(graveIgnored.threads, graveIgnored.graveThreads, percent(graveIgnored.threads, graveIgnored.graveThreads, language));
    out.push(summary + (graveIgnored.prs.length > 0 ? t.graveIgnored.inPrs(graveIgnored.prs.length, prLinks(graveIgnored.prs, t)) : "."), "");
  }

  out.push(...scorecardLines(report, writer));

  if (report.classified === 0) {
    out.push(`_${t.themes.noClassification}_`, "");
    return out;
  }

  out.push(`## ${t.themes.heading}`, "");
  out.push(`| ${label.theme} | ${label.threads} | % | ${label.ignoredThreads} | ${label.prs} |`, "|---|---|---|---|---|");
  for (const theme of report.themes.slice(0, MAX_THEMES)) {
    const name = theme.grave ? t.themes.grave(theme.theme) : theme.theme;
    out.push(`| ${name} | ${theme.threads} | ${percent(theme.share, 1, language)} | ${theme.ignored} | ${theme.prs} |`);
  }
  out.push("");
  if (report.newLabels.length > 0) {
    out.push(t.themes.newLabels(report.newLabels.slice(0, 15).map((entry) => `\`${entry.label}\` (${entry.threads})`).join(", ")), "");
  }

  out.push(`## ${t.priors.heading}`, "");
  if (report.pathPriors.length === 0) {
    out.push(`_${t.priors.none}_`, "");
    return out;
  }
  out.push(t.priors.intro, "");
  out.push(`| ${label.path} | ${label.pathThreads} | ${label.theme} | ${label.pathShare} | ${label.lift} |`, "|---|---|---|---|---|");
  for (const prior of report.pathPriors.slice(0, MAX_PRIORS)) {
    const lift = formatNumber(prior.lift, language, 1);
    out.push(`| \`${prior.prefix}\` | ${prior.prefixThreads} | ${prior.theme} | ${percent(prior.share, 1, language)} | ${lift}× |`);
  }
  out.push("");
  return out;
}

function quoteRule(text: string): string {
  return text.length > MAX_RULE_CHARS ? `${text.slice(0, MAX_RULE_CHARS).trimEnd()}…` : text;
}

function teamRulesLines(section: TeamRulesSection, { t: { teamRules: t }, language }: Writer): string[] {
  const out = [`## ${t.heading}`, ""];
  if (!section.available) {
    const reason = section.reason === "no-local-clone" ? t.noLocalClone(section.repo) : t.historyUnreadable(section.root, section.error);
    out.push(`_${reason}_`, "");
    return out;
  }
  const { rules } = section;
  if (rules.length === 0) {
    out.push(`_${t.none}_`, "");
    return out;
  }

  const removed = rules.filter((rule) => rule.removedAt !== null).length;
  const measurable = rules.filter((rule) => rule.effect !== null);
  out.push(t.summary(rules.length, removed, measurable.length, section.unclassifiedInWindow), "");
  if (section.deletedFiles.length > 0) {
    for (const deleted of section.deletedFiles) out.push(`- ${t.deletedFile(deleted.file, formatDay(deleted.removedAt, language), deleted.rules)}`);
    out.push("");
  }
  out.push(t.method(section.windowDays, section.minThreads), "");

  const shown = measurable.filter((rule) => rule.effect!.enoughData);
  if (shown.length === 0) {
    out.push(`_${t.notEnoughData(section.minThreads)}_`, "");
    return out;
  }
  for (const rule of shown.slice(0, MAX_RULES)) {
    const { before, after, windowDays } = rule.effect!;
    const line = t.effect({
      text: quoteRule(rule.text),
      addedOn: formatDay(rule.addedAt, language),
      removedOn: rule.removedAt ? formatDay(rule.removedAt, language) : null,
      file: rule.file,
      sha: rule.sha,
      theme: rule.theme!,
      windowDays,
      before: { share: percent(before.themeThreads, before.threads, language), themeThreads: before.themeThreads, threads: before.threads },
      after: { share: percent(after.themeThreads, after.threads, language), themeThreads: after.themeThreads, threads: after.threads },
    });
    out.push(`- ${line}`);
  }
  if (shown.length > MAX_RULES) out.push(`- ${t.more(shown.length - MAX_RULES)}`);
  out.push("");
  const left = measurable.length - shown.length;
  if (left > 0) out.push(`_${t.leftOut(left)}_`, "");
  return out;
}

export function renderMarkdown(report: ScanReport, language: Language): string {
  const writer: Writer = { language, t: messagesFor(language).report, splitIgnored: report.withoutVerdict > 0 };
  const out = scanSections(report, writer);
  if (report.teamRules) out.push(...teamRulesLines(report.teamRules, writer));
  out.push(renderPreflight(report.preflight, report, language));
  return out.join("\n");
}

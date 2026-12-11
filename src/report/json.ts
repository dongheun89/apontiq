import { CLOSURES } from "../domain/types.ts";
import type { ClosureCounts, ScanReport } from "./aggregate.ts";
import { roundedPercent } from "./percent.ts";

function closurePercentages(counts: ClosureCounts) {
  return {
    ...Object.fromEntries(CLOSURES.map((closure) => [closure, roundedPercent(counts[closure], counts.total)])),
    noReply: roundedPercent(counts.ignorado - counts.repliedWithoutVerdict, counts.total),
    repliedWithoutVerdict: roundedPercent(counts.repliedWithoutVerdict, counts.total),
  };
}

/** Keep exact counts and shares; add the numeric equivalents of Markdown percentages. */
export function renderScanJson(report: ScanReport): string {
  const { graveIgnored, preflight, teamRules } = report;
  return `${JSON.stringify({
    ...report,
    closurePercentages: closurePercentages(report.closure),
    closureByKindPercentages: {
      bot: closurePercentages(report.closureByKind.bot),
      peer: closurePercentages(report.closureByKind.peer),
      self: closurePercentages(report.closureByKind.self),
    },
    reviewerScorecard: report.reviewerScorecard.map((score) => ({
      ...score,
      percentages: {
        corrigido: roundedPercent(score.closure.corrigido, score.findings),
        recusado: roundedPercent(score.closure.recusado, score.findings),
        resolvedChangedLine: roundedPercent(score.resolvedChangedLine, score.findings),
        resolvedUnchanged: roundedPercent(score.resolvedUnchanged, score.findings),
        alterado_sem_registro: roundedPercent(score.closure.alterado_sem_registro, score.findings),
        ignorado: roundedPercent(score.closure.ignorado, score.findings),
        noReply: roundedPercent(score.closure.ignorado - score.closure.repliedWithoutVerdict, score.findings),
        repliedWithoutVerdict: roundedPercent(score.closure.repliedWithoutVerdict, score.findings),
        changedCode: roundedPercent(score.changedCode, score.findings),
        grave: roundedPercent(score.grave, score.classified),
        graveIgnored: roundedPercent(score.graveIgnored, score.grave),
        repeats: roundedPercent(score.repeats, score.classified),
        unique: roundedPercent(score.unique, score.classified),
      },
    })),
    graveIgnored: { ...graveIgnored, percent: roundedPercent(graveIgnored.threads, graveIgnored.graveThreads) },
    themes: report.themes.map((theme) => ({ ...theme, percent: roundedPercent(theme.share, 1) })),
    pathPriors: report.pathPriors.map((prior) => ({ ...prior, percent: roundedPercent(prior.share, 1) })),
    preflight: {
      ...preflight,
      percent: roundedPercent(preflight.hits, preflight.predicted),
      themes: preflight.themes.map((theme) => ({
        ...theme,
        withPreflight: { ...theme.withPreflight, percent: roundedPercent(theme.withPreflight.appeared, theme.withPreflight.prs) },
        baseline: { ...theme.baseline, percent: roundedPercent(theme.baseline.appeared, theme.baseline.prs) },
      })),
    },
    ...(teamRules?.available && { teamRules: {
      ...teamRules,
      rules: teamRules.rules.map((rule) => {
        if (!rule.effect) return rule;
        const { before, after } = rule.effect;
        return {
          ...rule,
          effect: {
            ...rule.effect,
            before: { ...before, percent: roundedPercent(before.themeThreads, before.threads) },
            after: { ...after, percent: roundedPercent(after.themeThreads, after.threads) },
          },
        };
      }),
    } }),
  }, null, 2)}\n`;
}

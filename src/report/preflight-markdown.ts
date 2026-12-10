import type { PreflightMeasure, ThemeSample } from "../domain/preflight-measure.ts";
import { messagesFor, type Language } from "../i18n/language.ts";
import { percent, prLinks } from "./markdown.ts";

/** The "Preflight" section of the diagnóstico; a single line while the repository has no run. */
export function renderPreflight(measure: PreflightMeasure, counts: { threads: number; classified: number }, language: Language): string {
  const report = messagesFor(language).report;
  const { preflight: t } = report;
  const sample = (value: ThemeSample) => t.sample(value.appeared, value.prs, percent(value.appeared, value.prs, language));
  if (measure.runs === 0) return `_${t.noRuns}_\n`;

  const out: string[] = ["## Preflight", ""];
  const { withPreflight } = measure;
  if (withPreflight.length === 0) {
    out.push(t.noMatch(measure.runs), "");
    return out.join("\n");
  }

  out.push(t.matched(withPreflight.length, measure.pullRequests, prLinks(withPreflight, report)), "");

  if (counts.threads > 0 && counts.classified === 0) {
    out.push(`_${t.noClassification}_`, "");
    return out.join("\n");
  }

  out.push(t.hits(measure.hits, measure.predicted, percent(measure.hits, measure.predicted, language)), "");

  if (measure.themes.length > 0) {
    out.push(t.perTheme, "");
    out.push(`| ${report.label.theme} | ${report.label.paths} | ${t.withPreflight} | ${t.baseline} | |`, "|---|---|---|---|---|");
    for (const theme of measure.themes) {
      const prefixes = theme.prefixes.map((prefix) => `\`${prefix}\``).join(", ");
      const note = theme.enoughData ? "" : t.notEnoughData;
      out.push(`| ${theme.theme} | ${prefixes} | ${sample(theme.withPreflight)} | ${sample(theme.baseline)} | ${note} |`);
    }
    out.push("");
    out.push(`_${t.baselineNote(measure.minSample)}_`, "");
  }

  if (withPreflight.length < measure.minSample) {
    out.push(`_${t.fewMatched(withPreflight.length)}_`, "");
  }
  return out.join("\n");
}

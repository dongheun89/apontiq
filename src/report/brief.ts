import { LINE_BREAKS } from "../domain/comment-text.ts";
import type { PathRule, PredictedTheme, PreflightBrief } from "../domain/preflight.ts";
import type { Messages } from "../i18n/en.ts";
import { formatDay, formatNumber } from "../i18n/format.ts";
import { messagesFor, type Language } from "../i18n/language.ts";
import { percent } from "./markdown.ts";

/** What every block of the brief needs to write in one language. */
interface Writer {
  language: Language;
  t: Messages["preflight"]["brief"];
}

function times(lift: number, language: Language): string {
  return `${formatNumber(lift, language, 1)}×`;
}

function code(values: readonly string[]): string {
  return values.map((value) => `\`${value}\``).join(", ");
}

/** Comment text goes in as the reviewer wrote it, in any language: only quoted, line by line. */
function quote(text: string): string[] {
  return text.split(LINE_BREAKS).map((line) => (line ? `  > ${line}` : "  >"));
}

function prediction(item: PredictedTheme, index: number, { language, t }: Writer): string[] {
  const out = [t.prediction(index + 1, item.theme, item.prefix, item.grave), ""];
  out.push(
    t.probability(percent(item.threads, item.prefixThreads, language), item.prefix, item.threads, item.prefixThreads, times(item.lift, language)),
    t.whatToCheck(item.theme, item.description),
    t.diffFiles(code(item.files)),
  );
  if (item.rules.length > 0) {
    out.push(t.themeRules, ...item.rules.map((rule) => t.themeRule(rule.text, rule.file, formatDay(rule.since, language))));
  }
  if (item.examples.length > 0) {
    out.push(t.pastComments, ...item.examples.flatMap((example) => ["", ...quote(example)]));
  }
  out.push("");
  return out;
}

function nothingPredicted(brief: PreflightBrief, { t }: Writer): string {
  if (brief.files.length === 0) return t.emptyDiff(brief.base);
  if (brief.history.classified === 0) return t.noClassifiedHistory;
  return t.belowCut(brief.cut.minLift, brief.cut.minSupport);
}

function unclassifiedRulesNote(brief: PreflightBrief, { t }: Writer): string[] {
  if (brief.teamRules.total === 0 || brief.teamRules.classified > 0) return [];
  return [t.unclassifiedRules(brief.teamRules.total), ""];
}

function pathRulesBlock(brief: PreflightBrief, { language, t }: Writer): string[] {
  const { rules, omitted } = brief.pathRules;
  if (rules.length === 0) return [];
  const out = [
    t.pathRulesHeading,
    "",
    t.pathRulesIntro,
    "",
    ...rules.map((rule: PathRule) => t.pathRule(rule.text, rule.file, formatDay(rule.since, language), code(rule.paths))),
  ];
  if (omitted > 0) out.push(t.pathRulesOmitted(omitted, rules.length));
  out.push("");
  return out;
}

function otherRulesLine(brief: PreflightBrief, { t }: Writer): string[] {
  return brief.otherRules === 0 ? [] : [t.otherRules(brief.otherRules), ""];
}

/** The Brief in markdown, written to the dev's agent (Claude Code, Codex) before it opens the PR. */
export function renderBrief(brief: PreflightBrief, language: Language): string {
  const writer: Writer = { language, t: messagesFor(language).preflight.brief };
  const { t } = writer;
  const out: string[] = [];
  const branch = brief.branch ?? brief.headSha.slice(0, 7);
  out.push(t.title(branch), "");
  out.push(t.intro(branch, brief.repo, brief.base, brief.files.length), "");
  out.push(t.history(brief.history.pullRequests, formatDay(brief.since, language), brief.history.classified), "");

  const rulesBlocks = [...pathRulesBlock(brief, writer), ...otherRulesLine(brief, writer), ...unclassifiedRulesNote(brief, writer)];
  if (brief.predictions.length === 0) {
    out.push(nothingPredicted(brief, writer), "", ...rulesBlocks);
    return out.join("\n");
  }

  out.push(t.whatToDo, "", t.commentsAreData, "");
  brief.predictions.forEach((item, index) => out.push(...prediction(item, index, writer)));
  out.push(...rulesBlocks);
  return out.join("\n");
}

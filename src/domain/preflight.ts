import type { ClassifiedTeamRule } from "./team-rules.ts";
import { rulesForTheme } from "./team-rules.ts";
import { pathPrefix, pathPriors, type PriorOptions, type ThemedPath } from "./priors.ts";
import { isGrave, THEMES } from "./taxonomy.ts";

/** The opening comment of a past thread, with the theme the scan gave it. */
export interface PreflightThread extends ThemedPath {
  body: string;
  createdAt: string;
}

/** A theme the history expects on one touched prefix. */
export interface PredictedTheme {
  theme: string;
  /** What to check, straight from the taxonomy. */
  description: string;
  grave: boolean;
  prefix: string;
  /** Files of the diff under `prefix`. */
  files: string[];
  /** Fraction of the prefix's classified threads that had this theme. */
  share: number;
  lift: number;
  threads: number;
  prefixThreads: number;
  /** Up to two cleaned openings from past threads on this prefix and theme. */
  examples: string[];
  /** Regras do time still in force that the scan linked to the theme, oldest first. */
  rules: PredictedRule[];
}

export interface PredictedRule {
  /** Whitespace-collapsed and truncated to `RULE_LENGTH`. */
  text: string;
  /** Rules file, relative to the repository root. */
  file: string;
  /** When the commit that added the rule landed. */
  since: string;
}

/** The Brief, also the `--json` output: keep the shape stable, agents parse it. */
export interface PreflightBrief {
  repo: string;
  branch: string | null;
  headSha: string;
  base: string;
  mergeBase: string;
  since: string;
  until: string;
  history: { pullRequests: number; threads: number; classified: number };
  cut: { minLift: number; minSupport: number; minPrefixThreads: number };
  files: string[];
  /** Regras do time in force in the git history, and how many of them the scan has already linked to a theme. */
  teamRules: { total: number; classified: number };
  predictions: PredictedTheme[];
}

export const MAX_EXAMPLES = 2;
export const EXAMPLE_LENGTH = 240;
export const RULE_LENGTH = 300;

const DESCRIPTIONS = new Map(THEMES.map((theme) => [theme.slug, theme.description]));

/** Priors of the touched prefixes that pass the lift and support cut, highest share first. */
export function predictReview(
  threads: readonly PreflightThread[],
  touchedFiles: readonly string[],
  options: PriorOptions,
  extraGraveThemes: readonly string[] = [],
  teamRules: readonly ClassifiedTeamRule[] = [],
): PredictedTheme[] {
  const filesByPrefix = new Map<string, string[]>();
  for (const file of touchedFiles) {
    const prefix = pathPrefix(file, options.depth);
    filesByPrefix.set(prefix, [...(filesByPrefix.get(prefix) ?? []), file]);
  }
  const extraGrave = new Set(extraGraveThemes);

  return pathPriors(threads, options)
    .filter((prior) => filesByPrefix.has(prior.prefix))
    .map((prior) => ({
      theme: prior.theme,
      description: DESCRIPTIONS.get(prior.theme) ?? "",
      grave: isGrave(prior.theme) || extraGrave.has(prior.theme),
      prefix: prior.prefix,
      files: filesByPrefix.get(prior.prefix)!,
      share: prior.share,
      lift: prior.lift,
      threads: prior.threads,
      prefixThreads: prior.prefixThreads,
      examples: examplesFor(threads, prior.prefix, prior.theme, options.depth),
      rules: rulesForTheme(teamRules, prior.theme).map((rule) => ({ text: truncate(rule.text, RULE_LENGTH), file: rule.file, since: rule.addedAt })),
    }))
    .sort((a, b) => b.share - a.share || b.lift - a.lift || a.theme.localeCompare(b.theme));
}

function examplesFor(threads: readonly PreflightThread[], prefix: string, theme: string, depth: number): string[] {
  const newestFirst = threads
    .filter((thread) => thread.theme === theme && pathPrefix(thread.path, depth) === prefix)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const examples: string[] = [];
  for (const thread of newestFirst) {
    const cleaned = cleanComment(thread.body);
    if (cleaned && !examples.includes(cleaned)) examples.push(cleaned);
    if (examples.length === MAX_EXAMPLES) break;
  }
  return examples;
}

/** Plain one-line prose from a review comment: no HTML, collapsed sections, code blocks, links or handles. */
export function cleanComment(body: string, max: number = EXAMPLE_LENGTH): string {
  let text = body.replace(/<!--[\s\S]*?-->/g, "");
  let previous: string;
  do {
    previous = text;
    text = text.replace(/<details>(?:(?!<details>)[\s\S])*?<\/details>/gi, "");
  } while (text !== previous);
  text = text
    .replace(/```[\s\S]*?```/g, "")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/<[^>]+>/g, "")
    .replace(/\*\*|__/g, "")
    .replace(/(?<!\w)_|_(?!\w)/g, "")
    .replace(/(?<![\w.])@[A-Za-z0-9-]+/g, "@…")
    .replace(/\s+/g, " ")
    .trim();
  return truncate(text, max);
}

function truncate(text: string, max: number): string {
  const flat = text.replace(/\s+/g, " ").trim();
  if (flat.length <= max) return flat;
  const cut = flat.slice(0, max);
  const space = cut.lastIndexOf(" ");
  return `${(space > 0 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

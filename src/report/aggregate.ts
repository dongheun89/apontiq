import { closureOf, reviewerKind } from "../domain/closure.ts";
import { isGrave, OTHER_THEME } from "../domain/taxonomy.ts";
import { CLOSURES, type Classification, type Closure, type PullRequest, type ReviewerKind } from "../domain/types.ts";

export interface FindingRow {
  pr: number;
  prUrl: string;
  threadUrl: string;
  path: string;
  kind: ReviewerKind;
  closure: Closure;
  /** null while the thread has no classification. */
  theme: string | null;
  newLabel: string | null;
}

export function toRows(prs: readonly PullRequest[], classifications: ReadonlyMap<string, Classification>): FindingRow[] {
  const rows: FindingRow[] = [];
  for (const pr of prs) {
    for (const thread of pr.threads) {
      const opening = thread.comments[0];
      if (!opening) continue;
      const classification = classifications.get(thread.id);
      rows.push({
        pr: pr.number,
        prUrl: pr.url,
        threadUrl: opening.url,
        path: thread.path,
        kind: reviewerKind(opening, pr.author),
        closure: closureOf(thread, pr.commitShas, classification?.verdict),
        theme: classification?.theme ?? null,
        newLabel: classification?.newLabel ?? null,
      });
    }
  }
  return rows;
}

export type ClosureCounts = Record<Closure, number> & { total: number };

export interface ThemeStat {
  theme: string;
  grave: boolean;
  threads: number;
  share: number;
  ignored: number;
  prs: number;
}

export interface PathPrior {
  prefix: string;
  prefixThreads: number;
  theme: string;
  threads: number;
  share: number;
  lift: number;
}

export interface ScanReport {
  repo: string;
  since: string;
  until: string;
  classifiers: string[];
  pullRequests: number;
  pullRequestsWithThreads: number;
  threads: number;
  classified: number;
  closure: ClosureCounts;
  closureByKind: Record<ReviewerKind, ClosureCounts>;
  graveIgnored: { threads: number; graveThreads: number; prs: Array<{ number: number; url: string }> };
  themes: ThemeStat[];
  newLabels: Array<{ label: string; threads: number }>;
  pathPriors: PathPrior[];
}

export interface PriorOptions {
  depth: number;
  minPrefixThreads: number;
  minThemeThreads: number;
  minLift: number;
}

export const DEFAULT_PRIOR_OPTIONS: PriorOptions = { depth: 3, minPrefixThreads: 10, minThemeThreads: 3, minLift: 2 };

/** Directory of a file, cut to `depth` segments: `app/graphql/types/user.rb` → `app/graphql/types`. */
export function pathPrefix(path: string, depth: number): string {
  const dirs = path.split("/").slice(0, -1);
  return dirs.length > 0 ? dirs.slice(0, depth).join("/") : "(raiz)";
}

function countClosures(rows: readonly FindingRow[]): ClosureCounts {
  const counts = { total: rows.length } as ClosureCounts;
  for (const closure of CLOSURES) counts[closure] = 0;
  for (const row of rows) counts[row.closure] += 1;
  return counts;
}

function countBy<T>(items: readonly T[], key: (item: T) => string): Map<string, number> {
  const counts = new Map<string, number>();
  for (const item of items) counts.set(key(item), (counts.get(key(item)) ?? 0) + 1);
  return counts;
}

/** Themes that show up at least `minLift` times more often under a path than in the whole repo. */
export function pathPriors(rows: readonly FindingRow[], options: PriorOptions = DEFAULT_PRIOR_OPTIONS): PathPrior[] {
  const classified = rows.filter((row) => row.theme !== null);
  if (classified.length === 0) return [];
  const globalShare = new Map([...countBy(classified, (row) => row.theme!)].map(([theme, n]) => [theme, n / classified.length]));

  const byPrefix = new Map<string, FindingRow[]>();
  for (const row of classified) {
    const prefix = pathPrefix(row.path, options.depth);
    byPrefix.set(prefix, [...(byPrefix.get(prefix) ?? []), row]);
  }

  const priors: PathPrior[] = [];
  for (const [prefix, prefixRows] of byPrefix) {
    if (prefixRows.length < options.minPrefixThreads) continue;
    for (const [theme, threads] of countBy(prefixRows, (row) => row.theme!)) {
      if (theme === OTHER_THEME || threads < options.minThemeThreads) continue;
      const share = threads / prefixRows.length;
      const lift = share / globalShare.get(theme)!;
      if (lift >= options.minLift) priors.push({ prefix, prefixThreads: prefixRows.length, theme, threads, share, lift });
    }
  }
  return priors.sort((a, b) => b.prefixThreads - a.prefixThreads || b.lift - a.lift);
}

export function buildReport(input: {
  repo: string;
  since: Date;
  until: Date;
  prs: readonly PullRequest[];
  rows: readonly FindingRow[];
  classifiers: string[];
  /** Extra grave themes from `.apontiq.json`. */
  graveThemes?: readonly string[];
}): ScanReport {
  const { rows } = input;
  const extraGrave = new Set(input.graveThemes ?? []);
  const grave = (theme: string) => isGrave(theme) || extraGrave.has(theme);
  const classified = rows.filter((row) => row.theme !== null);

  const themes: ThemeStat[] = [];
  for (const [theme, threads] of countBy(classified, (row) => row.theme!)) {
    const themeRows = classified.filter((row) => row.theme === theme);
    themes.push({
      theme,
      grave: grave(theme),
      threads,
      share: threads / classified.length,
      ignored: themeRows.filter((row) => row.closure === "ignorado").length,
      prs: new Set(themeRows.map((row) => row.pr)).size,
    });
  }
  themes.sort((a, b) => b.threads - a.threads || a.theme.localeCompare(b.theme));

  const graveRows = classified.filter((row) => grave(row.theme!));
  const graveIgnoredRows = graveRows.filter((row) => row.closure === "ignorado");
  const gravePrs = new Map(graveIgnoredRows.map((row) => [row.pr, row.prUrl]));

  const newLabels = [...countBy(classified.filter((row) => row.newLabel), (row) => row.newLabel!)]
    .map(([label, threads]) => ({ label, threads }))
    .sort((a, b) => b.threads - a.threads || a.label.localeCompare(b.label));

  return {
    repo: input.repo,
    since: input.since.toISOString(),
    until: input.until.toISOString(),
    classifiers: input.classifiers,
    pullRequests: input.prs.length,
    pullRequestsWithThreads: input.prs.filter((pr) => pr.threads.length > 0).length,
    threads: rows.length,
    classified: classified.length,
    closure: countClosures(rows),
    closureByKind: {
      bot: countClosures(rows.filter((row) => row.kind === "bot")),
      peer: countClosures(rows.filter((row) => row.kind === "peer")),
      self: countClosures(rows.filter((row) => row.kind === "self")),
    },
    graveIgnored: {
      threads: graveIgnoredRows.length,
      graveThreads: graveRows.length,
      prs: [...gravePrs].map(([number, url]) => ({ number, url })).sort((a, b) => b.number - a.number),
    },
    themes,
    newLabels,
    pathPriors: pathPriors(rows),
  };
}

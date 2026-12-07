import { DEFAULT_PRIOR_OPTIONS, pathPrefix, type ThemedPath } from "./priors.ts";
import type { PullRequest } from "./types.ts";

/** A classified or unclassified thread, tied to its PR. */
export interface MeasuredThread extends ThemedPath {
  pr: number;
}

/** PRs with a given count of them where the theme showed up. */
export interface ThemeSample {
  prs: number;
  appeared: number;
}

export interface PreflightThemeComparison {
  theme: string;
  /** Prefixes the runs predicted the theme on. */
  prefixes: string[];
  /** PRs whose run predicted the theme, and how many still got it on a predicted prefix. */
  withPreflight: ThemeSample;
  /** PRs without preflight reviewed on those prefixes, and how many got the theme there. */
  baseline: ThemeSample;
  /** Both samples reach `minSample` PRs. */
  enoughData: boolean;
}

export interface PreflightPullRequest {
  number: number;
  url: string;
  runAt: string;
  predicted: string[];
  received: string[];
  /** Predicted themes that the review raised anyway. */
  hits: string[];
}

export interface PreflightMeasure {
  runs: number;
  /** Merged PRs considered. */
  pullRequests: number;
  withPreflight: PreflightPullRequest[];
  predicted: number;
  hits: number;
  themes: PreflightThemeComparison[];
  minSample: number;
}

export const MIN_PREFLIGHT_SAMPLE = 5;

/** What the measurement needs from a recorded `apontiq preflight` execution. */
export interface MeasuredRun {
  at: string;
  branch: string | null;
  headSha: string;
  themes: string[];
  predictions: Array<{ theme: string; prefix: string }>;
}

export type MeasuredPullRequest = Pick<PullRequest, "number" | "url" | "mergedAt" | "headRefName" | "headSha" | "commitShas">;

/**
 * Latest run recorded before the merge on the PR's head branch, or on one of its commits
 * (the SHA survives a branch rename; the branch name survives a rebase).
 */
export function matchPreflightRun<R extends MeasuredRun>(pr: MeasuredPullRequest, runs: readonly R[]): R | null {
  if (pr.mergedAt === null) return null;
  const mergedAt = Date.parse(pr.mergedAt);
  const shas = new Set([pr.headSha, ...pr.commitShas].map((sha) => sha.toLowerCase()));
  let match: R | null = null;
  for (const candidate of runs) {
    if (Date.parse(candidate.at) > mergedAt) continue;
    const sameBranch = candidate.branch !== null && candidate.branch === pr.headRefName;
    if (!sameBranch && !shas.has(candidate.headSha.toLowerCase())) continue;
    if (match === null || Date.parse(candidate.at) > Date.parse(match.at)) match = candidate;
  }
  return match;
}

/**
 * For merged PRs with a preflight run, predicted versus received themes; per predicted theme, how
 * often it still showed up against PRs without preflight reviewed on the same prefixes.
 * The baseline only sees PRs that got threads on the prefix: the scan does not read PR files.
 */
export function measurePreflight(
  prs: readonly MeasuredPullRequest[],
  threads: readonly MeasuredThread[],
  runs: readonly MeasuredRun[],
  depth: number = DEFAULT_PRIOR_OPTIONS.depth,
): PreflightMeasure {
  const merged = prs.filter((pr) => pr.mergedAt !== null);
  const classified = threads.filter((thread) => thread.theme !== null);
  const threadsOf = new Map<number, MeasuredThread[]>();
  for (const thread of classified) threadsOf.set(thread.pr, [...(threadsOf.get(thread.pr) ?? []), thread]);
  const got = (pr: number, theme: string | null, prefixes: ReadonlySet<string>) =>
    (threadsOf.get(pr) ?? []).some((thread) => (theme === null || thread.theme === theme) && prefixes.has(pathPrefix(thread.path, depth)));

  const matched = new Map<number, MeasuredRun>();
  for (const pr of merged) {
    const run = matchPreflightRun(pr, runs);
    if (run) matched.set(pr.number, run);
  }

  const withPreflight: PreflightPullRequest[] = [];
  for (const pr of merged) {
    const run = matched.get(pr.number);
    if (!run) continue;
    const predicted = [...new Set(run.themes)].sort();
    const received = [...new Set((threadsOf.get(pr.number) ?? []).map((thread) => thread.theme!))].sort();
    withPreflight.push({ number: pr.number, url: pr.url, runAt: run.at, predicted, received, hits: predicted.filter((theme) => received.includes(theme)) });
  }

  const predictedPrefixes = new Map<string, Set<string>>();
  for (const run of matched.values()) {
    for (const { theme, prefix } of run.predictions) predictedPrefixes.set(theme, (predictedPrefixes.get(theme) ?? new Set()).add(prefix));
  }

  const themes: PreflightThemeComparison[] = [];
  for (const [theme, prefixes] of predictedPrefixes) {
    const withSample: ThemeSample = { prs: 0, appeared: 0 };
    const baseline: ThemeSample = { prs: 0, appeared: 0 };
    for (const pr of merged) {
      const run = matched.get(pr.number);
      if (run) {
        const own = new Set(run.predictions.filter((prediction) => prediction.theme === theme).map((prediction) => prediction.prefix));
        if (own.size === 0) continue;
        withSample.prs += 1;
        if (got(pr.number, theme, own)) withSample.appeared += 1;
      } else if (got(pr.number, null, prefixes)) {
        baseline.prs += 1;
        if (got(pr.number, theme, prefixes)) baseline.appeared += 1;
      }
    }
    themes.push({
      theme,
      prefixes: [...prefixes].sort(),
      withPreflight: withSample,
      baseline,
      enoughData: withSample.prs >= MIN_PREFLIGHT_SAMPLE && baseline.prs >= MIN_PREFLIGHT_SAMPLE,
    });
  }
  themes.sort((a, b) => b.withPreflight.prs - a.withPreflight.prs || a.theme.localeCompare(b.theme));

  return {
    runs: runs.length,
    pullRequests: merged.length,
    withPreflight,
    predicted: withPreflight.reduce((sum, pr) => sum + pr.predicted.length, 0),
    hits: withPreflight.reduce((sum, pr) => sum + pr.hits.length, 0),
    themes,
    minSample: MIN_PREFLIGHT_SAMPLE,
  };
}

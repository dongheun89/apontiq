import { OTHER_THEME } from "./taxonomy.ts";

/** Anything with a file path and, once classified, a theme. */
export interface ThemedPath {
  path: string;
  /** null while the thread has no classification. */
  theme: string | null;
}

export interface PathPrior {
  prefix: string;
  prefixThreads: number;
  theme: string;
  threads: number;
  share: number;
  lift: number;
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

function countBy<T>(items: readonly T[], key: (item: T) => string): Map<string, number> {
  const counts = new Map<string, number>();
  for (const item of items) counts.set(key(item), (counts.get(key(item)) ?? 0) + 1);
  return counts;
}

/** Themes that show up at least `minLift` times more often under a path than in the whole repo. */
export function pathPriors(rows: readonly ThemedPath[], options: PriorOptions = DEFAULT_PRIOR_OPTIONS): PathPrior[] {
  const classified = rows.filter((row) => row.theme !== null);
  if (classified.length === 0) return [];
  const globalShare = new Map([...countBy(classified, (row) => row.theme!)].map(([theme, n]) => [theme, n / classified.length]));

  const byPrefix = new Map<string, ThemedPath[]>();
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

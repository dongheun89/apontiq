import type { PullRequest, RepoRef } from "../domain/types.ts";
import { newestFirst, type HistoryProgress, type PullRequestHistory } from "../store/cache.ts";
import type { GraphQL } from "./graphql.ts";
import { fetchMergedPage, type MergedOrder } from "./pull-requests.ts";

export interface SyncOptions {
  since: Date;
  maxPrs?: number;
  pageSize?: number;
  /** Persists a page as soon as it is read; `progress` comes only once the cache holds what it claims. */
  save: (prs: PullRequest[], progress?: HistoryProgress) => Promise<void>;
  /** After each page: the PRs read so far in this run and, by creation date, the oldest one read inside the window. */
  onPage?: (order: MergedOrder, read: number, oldestCreatedAt?: string) => void;
}

/**
 * Brings `history` up to date with GitHub's merged PRs, in place, saving page by page.
 * First the PRs merged or updated after the watermark, by update date: by creation
 * date, a PR merged after the last scan may be older than the newest one cached.
 * Then, by creation date from the saved cursor, the older PRs the window still lacks.
 * An error midway (the API rate limit) leaves `history` and the cache ready to resume.
 */
export async function syncMergedHistory(graphql: GraphQL, repo: RepoRef, history: PullRequestHistory, options: SyncOptions): Promise<void> {
  const pageSize = options.pageSize ?? 20;
  const sinceIso = options.since.toISOString();
  let read = 0;

  // A walk the rate limit cut goes on towards its old target; a fresh one then reads what changed meanwhile.
  if (history.progress?.updating) read = await walkUpdates(graphql, repo, history, history.progress, { ...options, pageSize }, read);
  if (history.progress) read = await walkUpdates(graphql, repo, history, history.progress, { ...options, pageSize }, read);

  while (needsOlder(history, sinceIso, options.maxPrs)) {
    const progress: HistoryProgress | null = history.progress;
    const page = await fetchMergedPage(graphql, repo, { order: "CREATED_AT", cursor: progress?.cursor ?? null, pageSize });
    const prs = page.pullRequests.map((entry) => entry.pullRequest);
    for (const pr of prs) history.pullRequests.set(pr.number, pr);
    read += prs.length;
    const oldest = prs.at(-1)?.createdAt;
    if (oldest === undefined) {
      if (progress) history.progress = { ...progress, cursor: null };
      await options.save([], history.progress ?? undefined);
      return;
    }
    history.progress = {
      oldest,
      cursor: page.next,
      // A PR merged after this first page was read has a later updatedAt, so the next scan sees it.
      updatedThrough: progress?.updatedThrough ?? latest(page.pullRequests.map((entry) => entry.updatedAt)),
    };
    await options.save(prs, history.progress);
    // The page that reaches the window start also brings PRs from before it: they are not the window's oldest.
    options.onPage?.("CREATED_AT", read, prs.findLast((pr) => pr.createdAt >= sinceIso)?.createdAt ?? oldestInWindow(history, sinceIso));
  }
}

/**
 * Walks the merged PRs by update date, newest first, down to the watermark, then moves the
 * watermark to where the walk started. Each page saves the cursor and that target, so a walk
 * the rate limit cut resumes there instead of reading the same pages again. Returns `read`
 * plus the PRs that changed.
 */
async function walkUpdates(
  graphql: GraphQL,
  repo: RepoRef,
  history: PullRequestHistory,
  start: HistoryProgress,
  options: SyncOptions & { pageSize: number },
  read: number,
): Promise<number> {
  let cursor = start.updating?.cursor ?? null;
  let newest = start.updating?.newest;
  for (;;) {
    const page = await fetchMergedPage(graphql, repo, { order: "UPDATED_AT", cursor, pageSize: options.pageSize });
    newest ??= page.pullRequests[0]?.updatedAt;
    // `>=`: a PR updated in the same second as the watermark may have been missed then.
    const recent = page.pullRequests.filter((entry) => entry.updatedAt >= start.updatedThrough);
    // Even the ones created before `oldest`: once the walk by creation date reached the
    // end of the history, nothing else brings back an old PR merged after it.
    const prs = recent.map((entry) => entry.pullRequest);
    for (const pr of prs) history.pullRequests.set(pr.number, pr);
    const next = recent.length < page.pullRequests.length ? null : page.next;
    const checkpoint = next !== null && newest !== undefined ? { ...start, updating: { cursor: next, newest } } : undefined;
    if (checkpoint) history.progress = checkpoint;
    await options.save(prs, checkpoint);
    const changed = recent.filter((entry) => entry.updatedAt > start.updatedThrough).length;
    read += changed;
    if (changed > 0) options.onPage?.("UPDATED_AT", read);
    if (next === null) break;
    cursor = next;
  }
  const updatedThrough = newest !== undefined && newest > start.updatedThrough ? newest : start.updatedThrough;
  history.progress = { oldest: start.oldest, cursor: start.cursor, updatedThrough };
  await options.save([], history.progress);
  return read;
}

function latest(dates: readonly string[]): string {
  return dates.reduce((max, date) => (date > max ? date : max));
}

/** True while the walk by creation date has not reached the window start, the end of the history or `maxPrs` PRs. */
function needsOlder(history: PullRequestHistory, sinceIso: string, maxPrs: number | undefined): boolean {
  const { progress } = history;
  if (!progress) return true;
  if (progress.cursor === null || progress.oldest < sinceIso) return false;
  if (maxPrs === undefined) return true;
  let covered = 0;
  for (const pr of history.pullRequests.values()) if (pr.createdAt >= progress.oldest) covered += 1;
  return covered < maxPrs;
}

function oldestInWindow(history: PullRequestHistory, sinceIso: string): string | undefined {
  let oldest: string | undefined;
  for (const pr of history.pullRequests.values()) {
    if (pr.createdAt >= sinceIso && (oldest === undefined || pr.createdAt < oldest)) oldest = pr.createdAt;
  }
  return oldest;
}

/** The PRs of the window, newest first, at most `maxPrs`. */
export function pullRequestsInWindow(history: PullRequestHistory, since: Date, maxPrs?: number): PullRequest[] {
  const sinceIso = since.toISOString();
  const prs = [...history.pullRequests.values()].filter((pr) => pr.createdAt >= sinceIso).sort(newestFirst);
  return maxPrs === undefined ? prs : prs.slice(0, maxPrs);
}

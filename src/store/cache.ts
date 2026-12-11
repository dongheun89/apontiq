import { randomUUID } from "node:crypto";
import { mkdir, open, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import type { Classification, PullRequest, RepoRef } from "../domain/types.ts";
import { LocalizedError } from "../i18n/localized-error.ts";

export interface CachedClassification extends Classification {
  classifier: string;
  taxonomyVersion: number;
  classifiedAt: string;
  /**
   * Fingerprint of the thread's replies when it was classified; a different one
   * means new replies the verdict never saw. Absent in entries written before it existed.
   */
  replies?: string;
  /** `REPLY_WINDOW_VERSION` of the replies the verdict was decided over. Absent in entries written before it existed. */
  replyWindow?: number;
}

export type ClassificationCache = Record<string, CachedClassification>;

/** One `apontiq preflight` execution, kept to measure later whether the predicted themes showed up. */
export interface PreflightRun {
  at: string;
  /** null on a detached HEAD. */
  branch: string | null;
  headSha: string;
  base: string;
  themes: string[];
  predictions: Array<{ theme: string; prefix: string }>;
}

export interface CachedRuleClassification {
  theme: string | null;
  newLabel: string | null;
  classifier: string;
  taxonomyVersion: number;
  classifiedAt: string;
}

/** Keyed by a hash of the rule text and the taxonomy version. */
export type RuleClassificationCache = Record<string, CachedRuleClassification>;

/** How far the scan read GitHub's merged PRs, so the next scan resumes instead of starting over. */
export interface HistoryProgress {
  /** createdAt of the oldest PR the walk by creation date reached. */
  oldest: string;
  /** GitHub cursor for the merged PRs older than `oldest`; null once there are none. */
  cursor: string | null;
  /**
   * GitHub `updatedAt` watermark: every merged PR created at or after `oldest` and
   * updated at or before it is in the cache. What changed later is read by update date.
   */
  updatedThrough: string;
  /**
   * A walk by update date the rate limit cut: the cursor of its next page, and the
   * `updatedThrough` it sets once it reaches the current one.
   */
  updating?: { cursor: string; newest: string };
}

export interface PullRequestHistory {
  pullRequests: Map<number, PullRequest>;
  /** null before the first page, or when the progress file is missing or from another version. */
  progress: HistoryProgress | null;
}

/** Version of `pull-requests/progress.json`. Any other one makes the next scan walk from the newest PR again. */
const PROGRESS_VERSION = 1;

function validProgress(stored: unknown): HistoryProgress | null {
  const value = stored as (Partial<HistoryProgress> & { version?: unknown }) | null;
  if (value?.version !== PROGRESS_VERSION) return null;
  if (typeof value.oldest !== "string" || typeof value.updatedThrough !== "string") return null;
  if (typeof value.cursor !== "string" && value.cursor !== null) return null;
  const progress: HistoryProgress = { oldest: value.oldest, cursor: value.cursor, updatedThrough: value.updatedThrough };
  const { updating } = value;
  // A malformed checkpoint only costs reading those pages again.
  if (typeof updating?.cursor === "string" && typeof updating.newest === "string") progress.updating = { cursor: updating.cursor, newest: updating.newest };
  return progress;
}

/** Bounded parallelism: a few thousand PR files at once would run out of file descriptors. */
async function inChunks<T, R>(items: readonly T[], fn: (item: T) => Promise<R>, size = 64): Promise<R[]> {
  const results: R[] = [];
  for (let start = 0; start < items.length; start += size) {
    results.push(...(await Promise.all(items.slice(start, start + size).map(fn))));
  }
  return results;
}

/** Creation date, then number, both descending: the order GitHub lists merged PRs in. */
export const newestFirst = (a: PullRequest, b: PullRequest) => b.createdAt.localeCompare(a.createdAt) || b.number - a.number;

/**
 * Per-repo cache outside the repository, so review data never lands in a commit.
 * `$XDG_CACHE_HOME/apontiq/<owner>/<name>`, defaulting to `~/.cache`.
 */
export function cacheDir(repo: RepoRef, env: NodeJS.ProcessEnv = process.env, home: string = homedir()): string {
  const base = env.APONTIQ_CACHE_DIR || join(env.XDG_CACHE_HOME || join(home, ".cache"), "apontiq");
  return join(base, repo.owner, repo.name);
}

async function readJson<T>(file: string, fallback: T): Promise<T> {
  try {
    return JSON.parse(await readFile(file, "utf8")) as T;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return fallback;
    throw error;
  }
}

async function writeJsonAtomic(file: string, value: unknown): Promise<void> {
  const tmp = `${file}.${randomUUID()}.tmp`;
  await writeFile(tmp, JSON.stringify(value), "utf8");
  await rename(tmp, file);
}

const LOCK_WAIT_MS = 10_000;
const LOCK_STALE_MS = 30_000;

/**
 * Cross-process lock next to `file`, so a read-merge-write is not interleaved
 * with another Apontiq run on the same repo. A lock older than LOCK_STALE_MS
 * belongs to a run that died mid-save and is taken over.
 */
async function withFileLock<T>(file: string, waitMs: number, fn: () => Promise<T>): Promise<T> {
  const lock = `${file}.lock`;
  const deadline = Date.now() + waitMs;
  for (;;) {
    try {
      await (await open(lock, "wx")).close();
      break;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      const age = await stat(lock).then((info) => Date.now() - info.mtimeMs, () => 0);
      if (age > LOCK_STALE_MS) await rm(lock, { force: true });
      else if (Date.now() >= deadline) throw new LocalizedError((messages) => messages.cache.locked(lock));
      else await new Promise((resolve) => setTimeout(resolve, 20 + Math.random() * 30));
    }
  }
  try {
    return await fn();
  } finally {
    await rm(lock, { force: true });
  }
}

/** Per id, the entry classified last wins, whichever process wrote it. */
export function mergeByClassifiedAt<T extends { classifiedAt: string }>(onDisk: Record<string, T>, ours: Record<string, T>): Record<string, T> {
  const merged = { ...onDisk };
  for (const [id, entry] of Object.entries(ours)) {
    const other = merged[id];
    if (!other || entry.classifiedAt >= other.classifiedAt) merged[id] = entry;
  }
  return merged;
}

/** Re-reads the file and merges before writing, so a concurrent run's entries survive. */
async function saveMerged<T extends { classifiedAt: string }>(dir: string, file: string, ours: Record<string, T>, lockWaitMs: number): Promise<void> {
  await mkdir(dir, { recursive: true });
  await withFileLock(file, lockWaitMs, async () => {
    const onDisk = await readJson<Record<string, T>>(file, {});
    await writeJsonAtomic(file, mergeByClassifiedAt(onDisk, ours));
  });
}

export function createCache(dir: string, options: { lockWaitMs?: number } = {}) {
  const lockWaitMs = options.lockWaitMs ?? LOCK_WAIT_MS;
  const classificationsFile = join(dir, "classifications.json");
  /** One file per PR, so a scan saves each page without rewriting the PRs it already saved. */
  const pullRequestsDir = join(dir, "pull-requests");
  const progressFile = join(pullRequestsDir, "progress.json");
  /** Every PR in one array, as versions before the resumable scan wrote it; read only while the directory is missing. */
  const legacyPullRequestsFile = join(dir, "pull-requests.json");
  const preflightRunsFile = join(dir, "preflight-runs.json");
  const ruleClassificationsFile = join(dir, "rule-classifications.json");

  /** Newest first; null when the directory does not exist. */
  async function readPullRequestFiles(): Promise<PullRequest[] | null> {
    let names: string[];
    try {
      names = await readdir(pullRequestsDir);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw error;
    }
    const files = names.filter((name) => /^\d+\.json$/.test(name));
    const prs = await inChunks(files, async (name) => JSON.parse(await readFile(join(pullRequestsDir, name), "utf8")) as PullRequest);
    return prs.sort(newestFirst);
  }

  return {
    dir,
    loadClassifications: () => readJson<ClassificationCache>(classificationsFile, {}),
    saveClassifications: (cache: ClassificationCache) => saveMerged(dir, classificationsFile, cache, lockWaitMs),
    loadRuleClassifications: () => readJson<RuleClassificationCache>(ruleClassificationsFile, {}),
    saveRuleClassifications: (cache: RuleClassificationCache) => saveMerged(dir, ruleClassificationsFile, cache, lockWaitMs),
    /**
     * Writes each PR to its own file, then `progress` when given, so the progress never
     * claims a PR that is not on disk. Every write is atomic, so concurrent scans never leave
     * a torn file. A PR is replaced only by a snapshot at least as recent (`updatedAt`), and
     * `updatedThrough` only moves forward: a slower concurrent scan cannot put an older PR
     * under a newer watermark.
     */
    async savePullRequests(prs: readonly PullRequest[], progress?: HistoryProgress) {
      await mkdir(pullRequestsDir, { recursive: true });
      await inChunks(prs, async (pr) => {
        const file = join(pullRequestsDir, `${pr.number}.json`);
        const stored = await readJson<PullRequest | null>(file, null);
        if ((stored?.updatedAt ?? "") > (pr.updatedAt ?? "")) return;
        await writeJsonAtomic(file, pr);
      });
      if (progress) {
        const stored = validProgress(await readJson<unknown>(progressFile, null));
        const updatedThrough = stored && stored.updatedThrough > progress.updatedThrough ? stored.updatedThrough : progress.updatedThrough;
        await writeJsonAtomic(progressFile, { version: PROGRESS_VERSION, ...progress, updatedThrough });
      }
      await rm(legacyPullRequestsFile, { force: true });
    },
    /** Newest first; null when no scan ever ran for this repository. */
    async loadPullRequests(): Promise<PullRequest[] | null> {
      return (await readPullRequestFiles()) ?? readJson<PullRequest[] | null>(legacyPullRequestsFile, null);
    },
    /** What the scan resumes from. The legacy single file has no progress, so its PRs are read again. */
    async loadPullRequestHistory(): Promise<PullRequestHistory> {
      const prs = (await readPullRequestFiles()) ?? [];
      return {
        pullRequests: new Map(prs.map((pr) => [pr.number, pr])),
        progress: validProgress(await readJson<unknown>(progressFile, null)),
      };
    },
    loadPreflightRuns: () => readJson<PreflightRun[]>(preflightRunsFile, []),
    async appendPreflightRun(run: PreflightRun) {
      const runs = await readJson<PreflightRun[]>(preflightRunsFile, []);
      await mkdir(dir, { recursive: true });
      await writeJsonAtomic(preflightRunsFile, [...runs, run]);
    },
  };
}

export type Cache = ReturnType<typeof createCache>;

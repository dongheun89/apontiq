import { randomUUID } from "node:crypto";
import { mkdir, open, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import type { Classification, PullRequest, RepoRef } from "../domain/types.ts";

export interface CachedClassification extends Classification {
  classifier: string;
  taxonomyVersion: number;
  classifiedAt: string;
  /**
   * Fingerprint of the thread's replies when it was classified; a different one
   * means new replies the verdict never saw. Absent in entries written before it existed.
   */
  replies?: string;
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
async function withFileLock<T>(file: string, fn: () => Promise<T>): Promise<T> {
  const lock = `${file}.lock`;
  const deadline = Date.now() + LOCK_WAIT_MS;
  for (;;) {
    try {
      await (await open(lock, "wx")).close();
      break;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      const age = await stat(lock).then((info) => Date.now() - info.mtimeMs, () => 0);
      if (age > LOCK_STALE_MS) await rm(lock, { force: true });
      else if (Date.now() > deadline) throw new Error(`o cache está travado por outra execução (${lock})`);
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
async function saveMerged<T extends { classifiedAt: string }>(dir: string, file: string, ours: Record<string, T>): Promise<void> {
  await mkdir(dir, { recursive: true });
  await withFileLock(file, async () => {
    const onDisk = await readJson<Record<string, T>>(file, {});
    await writeJsonAtomic(file, mergeByClassifiedAt(onDisk, ours));
  });
}

export function createCache(dir: string) {
  const classificationsFile = join(dir, "classifications.json");
  const pullRequestsFile = join(dir, "pull-requests.json");
  const preflightRunsFile = join(dir, "preflight-runs.json");
  const ruleClassificationsFile = join(dir, "rule-classifications.json");
  return {
    dir,
    loadClassifications: () => readJson<ClassificationCache>(classificationsFile, {}),
    saveClassifications: (cache: ClassificationCache) => saveMerged(dir, classificationsFile, cache),
    loadRuleClassifications: () => readJson<RuleClassificationCache>(ruleClassificationsFile, {}),
    saveRuleClassifications: (cache: RuleClassificationCache) => saveMerged(dir, ruleClassificationsFile, cache),
    async savePullRequests(prs: PullRequest[]) {
      await mkdir(dir, { recursive: true });
      await writeJsonAtomic(pullRequestsFile, prs);
    },
    /** null when no scan ever ran for this repository. */
    loadPullRequests: () => readJson<PullRequest[] | null>(pullRequestsFile, null),
    loadPreflightRuns: () => readJson<PreflightRun[]>(preflightRunsFile, []),
    async appendPreflightRun(run: PreflightRun) {
      const runs = await readJson<PreflightRun[]>(preflightRunsFile, []);
      await mkdir(dir, { recursive: true });
      await writeJsonAtomic(preflightRunsFile, [...runs, run]);
    },
  };
}

export type Cache = ReturnType<typeof createCache>;

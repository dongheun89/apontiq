import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import type { Classification, PullRequest, RepoRef } from "../domain/types.ts";

export interface CachedClassification extends Classification {
  classifier: string;
  taxonomyVersion: number;
  classifiedAt: string;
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

export function createCache(dir: string) {
  const classificationsFile = join(dir, "classifications.json");
  const pullRequestsFile = join(dir, "pull-requests.json");
  const preflightRunsFile = join(dir, "preflight-runs.json");
  const ruleClassificationsFile = join(dir, "rule-classifications.json");
  return {
    dir,
    loadClassifications: () => readJson<ClassificationCache>(classificationsFile, {}),
    async saveClassifications(cache: ClassificationCache) {
      await mkdir(dir, { recursive: true });
      await writeJsonAtomic(classificationsFile, cache);
    },
    loadRuleClassifications: () => readJson<RuleClassificationCache>(ruleClassificationsFile, {}),
    async saveRuleClassifications(cache: RuleClassificationCache) {
      await mkdir(dir, { recursive: true });
      await writeJsonAtomic(ruleClassificationsFile, cache);
    },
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

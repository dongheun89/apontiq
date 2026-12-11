import { hasBotAndPersonReplies } from "../domain/closure.ts";
import { TAXONOMY_VERSION } from "../domain/taxonomy.ts";
import type { Classification, PullRequest, ReviewThread } from "../domain/types.ts";
import { messagesFor, type Language } from "../i18n/language.ts";
import { errorText } from "../i18n/localized-error.ts";
import type { Cache, CachedClassification } from "../store/cache.ts";
import type { Classifier } from "./classifier.ts";
import type { ThreadToClassify } from "./prompt.ts";
import { runBatches } from "./run-batches.ts";

export interface CachedClassifyOptions {
  /** null only reads what the cache already has (`--no-classify`). */
  classifier: Classifier | null;
  cache: Cache;
  batchSize: number;
  concurrency: number;
  reclassify: boolean;
  /**
   * The caller reads `peopleVerdict` (the scan's Placar dos revisores). Only then
   * does an entry without it count as stale: `status` must not depend on a
   * classifier call for a field it never reads.
   */
  needsPeopleVerdict?: boolean;
  log: (line: string) => void;
  /** Of the progress lines and of the batch errors in them. */
  language: Language;
}

export interface CachedClassifyResult {
  classifications: Map<string, Classification>;
  /** Classifier names behind the returned classifications. */
  classifiers: string[];
}

/** Changes whenever a reply is added, edited away or removed: count plus the last reply's date. */
export function repliesFingerprint(thread: ReviewThread): string {
  const replies = thread.comments.slice(1);
  return `${replies.length}:${replies.at(-1)?.createdAt ?? ""}`;
}

/**
 * True when the cached verdict was decided over other replies than the thread has
 * now. An entry from before fingerprints existed is trusted only while the
 * thread still has no replies, so an old cache reclassifies just those once.
 */
function repliesChanged(cached: CachedClassification, thread: ReviewThread): boolean {
  if (cached.replies === undefined) return thread.comments.length > 1;
  return cached.replies !== repliesFingerprint(thread);
}

/**
 * True when the entry predates `peopleVerdict` on a thread that needs it. Only
 * where bots and people both replied can it differ from the full verdict, so an
 * old cache reclassifies just those once.
 */
function lacksPeopleVerdict(cached: CachedClassification, thread: ReviewThread, prAuthor: string): boolean {
  return cached.peopleVerdict === undefined && hasBotAndPersonReplies(thread, prAuthor);
}

/**
 * Classifies the threads of `prs` that the per-repo cache lacks, holds for an
 * older taxonomy, holds for older replies or, with `needsPeopleVerdict`, holds
 * without a people-only verdict they need, and returns every classification
 * available for them.
 */
export async function classifyWithCache(prs: readonly PullRequest[], options: CachedClassifyOptions): Promise<CachedClassifyResult> {
  const cache = await options.cache.loadClassifications();
  const pending: ThreadToClassify[] = [];
  for (const pr of prs) {
    for (const thread of pr.threads) {
      const cached = cache[thread.id];
      const stale =
        cached?.taxonomyVersion !== TAXONOMY_VERSION ||
        repliesChanged(cached, thread) ||
        (options.needsPeopleVerdict === true && lacksPeopleVerdict(cached, thread, pr.author));
      if (options.reclassify || stale) pending.push({ thread, prAuthor: pr.author });
    }
  }

  const fingerprints = new Map(prs.flatMap((pr) => pr.threads.map((thread) => [thread.id, repliesFingerprint(thread)] as const)));
  const { classifier } = options;
  if (classifier && pending.length > 0) {
    const { language } = options;
    const messages = messagesFor(language).classifier;
    const batches = Math.ceil(pending.length / options.batchSize);
    options.log(messages.classifying(pending.length, batches, classifier.name));
    // Saves run one at a time. Each save writes the whole map, so the one after
    // a failed save also writes what that one missed: the chain must outlive it.
    let saving = Promise.resolve();
    let saveFailed = false;
    const save = async () => {
      try {
        await options.cache.saveClassifications(cache);
      } catch (error) {
        if (!saveFailed) options.log(`  ${messages.cacheNotSaved(errorText(error, language))}`);
        saveFailed = true;
      }
    };
    const failed = await runBatches(classifier, pending, {
      batchSize: options.batchSize,
      concurrency: options.concurrency,
      onBatch: async (results, done, total) => {
        const classifiedAt = new Date().toISOString();
        for (const [id, classification] of results) {
          cache[id] = { ...classification, classifier: classifier.name, taxonomyVersion: TAXONOMY_VERSION, classifiedAt, replies: fingerprints.get(id) };
        }
        saving = saving.then(save);
        await saving;
        options.log(`  ${messages.processed(done, total)}`);
      },
      onBatchError: (error, index) => options.log(`  ${messages.batchFailed(index + 1, errorText(error, language))}`),
    });
    if (failed > 0) options.log(messages.batchesFailed(failed));
  }

  const classifications = new Map<string, Classification>();
  const classifiers = new Set<string>();
  for (const pr of prs) {
    for (const thread of pr.threads) {
      const cached = cache[thread.id];
      if (cached?.taxonomyVersion !== TAXONOMY_VERSION) continue;
      // Not reclassified this run (no classifier, failed batch): the theme still
      // holds, but a verdict over older replies could close what a new reply reopened.
      classifications.set(thread.id, repliesChanged(cached, thread) ? { ...cached, verdict: "ambigua", peopleVerdict: "ambigua", staleVerdict: true } : cached);
      classifiers.add(cached.classifier);
    }
  }
  return { classifications, classifiers: [...classifiers].sort() };
}

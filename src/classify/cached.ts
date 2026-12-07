import { TAXONOMY_VERSION } from "../domain/taxonomy.ts";
import type { Classification, PullRequest } from "../domain/types.ts";
import type { Cache } from "../store/cache.ts";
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
  log: (line: string) => void;
}

export interface CachedClassifyResult {
  classifications: Map<string, Classification>;
  /** Classifier names behind the returned classifications. */
  classifiers: string[];
}

/**
 * Classifies the threads of `prs` that the per-repo cache lacks (or holds for
 * an older taxonomy) and returns every classification available for them.
 */
export async function classifyWithCache(prs: readonly PullRequest[], options: CachedClassifyOptions): Promise<CachedClassifyResult> {
  const cache = await options.cache.loadClassifications();
  const pending: ThreadToClassify[] = [];
  for (const pr of prs) {
    for (const thread of pr.threads) {
      const stale = cache[thread.id]?.taxonomyVersion !== TAXONOMY_VERSION;
      if (options.reclassify || stale) pending.push({ thread, prAuthor: pr.author });
    }
  }

  const { classifier } = options;
  if (classifier && pending.length > 0) {
    const batches = Math.ceil(pending.length / options.batchSize);
    options.log(`Classificando ${pending.length} threads em ${batches} lote(s) com ${classifier.name}…`);
    // Saves run one at a time: parallel batches would otherwise race on the cache file.
    let saving = Promise.resolve();
    const failed = await runBatches(classifier, pending, {
      batchSize: options.batchSize,
      concurrency: options.concurrency,
      onBatch: async (results, done, total) => {
        const classifiedAt = new Date().toISOString();
        for (const [id, classification] of results) {
          cache[id] = { ...classification, classifier: classifier.name, taxonomyVersion: TAXONOMY_VERSION, classifiedAt };
        }
        saving = saving.then(() => options.cache.saveClassifications(cache));
        await saving;
        options.log(`  ${done}/${total} threads processadas`);
      },
      onBatchError: (error, index) => options.log(`  lote ${index + 1} falhou e fica para a próxima execução: ${error.message}`),
    });
    if (failed > 0) options.log(`${failed} lote(s) falharam. Rode de novo para tentar só o que faltou.`);
  }

  const classifications = new Map<string, Classification>();
  const classifiers = new Set<string>();
  for (const pr of prs) {
    for (const thread of pr.threads) {
      const cached = cache[thread.id];
      if (cached?.taxonomyVersion !== TAXONOMY_VERSION) continue;
      classifications.set(thread.id, cached);
      classifiers.add(cached.classifier);
    }
  }
  return { classifications, classifiers: [...classifiers].sort() };
}

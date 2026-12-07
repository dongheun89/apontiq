import type { Classifier } from "../classify/classifier.ts";
import type { ThreadToClassify } from "../classify/prompt.ts";
import { runBatches } from "../classify/run-batches.ts";
import { TAXONOMY_VERSION } from "../domain/taxonomy.ts";
import type { Classification, RepoRef } from "../domain/types.ts";
import type { GraphQL } from "../github/graphql.ts";
import { fetchMergedPullRequests } from "../github/pull-requests.ts";
import { formatRepo } from "../github/repo.ts";
import { buildReport, toRows, type ScanReport } from "../report/aggregate.ts";
import type { Cache } from "../store/cache.ts";

export interface ScanOptions {
  repo: RepoRef;
  since: Date;
  until: Date;
  maxPrs?: number;
  batchSize: number;
  concurrency: number;
  reclassify: boolean;
}

export interface ScanDeps {
  graphql: GraphQL;
  /** null skips classification (`--no-classify`). */
  classifier: Classifier | null;
  cache: Cache;
  log: (message: string) => void;
}

export async function runScan(options: ScanOptions, deps: ScanDeps): Promise<ScanReport> {
  const repo = formatRepo(options.repo);
  deps.log(`Buscando PRs mergeados de ${repo} criados desde ${options.since.toISOString().slice(0, 10)}…`);
  const prs = await fetchMergedPullRequests(deps.graphql, options.repo, {
    since: options.since,
    maxPrs: options.maxPrs,
    onPage: (fetched, oldest) => deps.log(`  ${fetched} PRs lidos (mais antigo: ${oldest.slice(0, 10)})`),
  });
  await deps.cache.savePullRequests(prs);

  const cache = await deps.cache.loadClassifications();
  const pending: ThreadToClassify[] = [];
  for (const pr of prs) {
    for (const thread of pr.threads) {
      const stale = cache[thread.id]?.taxonomyVersion !== TAXONOMY_VERSION;
      if (options.reclassify || stale) pending.push({ thread, prAuthor: pr.author });
    }
  }

  const { classifier } = deps;
  if (classifier && pending.length > 0) {
    const batches = Math.ceil(pending.length / options.batchSize);
    deps.log(`Classificando ${pending.length} threads em ${batches} lote(s) com ${classifier.name}…`);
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
        saving = saving.then(() => deps.cache.saveClassifications(cache));
        await saving;
        deps.log(`  ${done}/${total} threads processadas`);
      },
      onBatchError: (error, index) => deps.log(`  lote ${index + 1} falhou e fica para a próxima execução: ${error.message}`),
    });
    if (failed > 0) deps.log(`${failed} lote(s) falharam. Rode o scan de novo para tentar só o que faltou.`);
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

  return buildReport({
    repo,
    since: options.since,
    until: options.until,
    prs,
    rows: toRows(prs, classifications),
    classifiers: [...classifiers].sort(),
  });
}

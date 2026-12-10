import type { Classification } from "../domain/types.ts";
import { ClassifierAuthError } from "./auth-error.ts";
import type { Classifier } from "./classifier.ts";
import type { ThreadToClassify } from "./prompt.ts";

export interface BatchRunOptions {
  batchSize: number;
  concurrency: number;
  /** Called after each successful batch, so progress survives an interrupted run. */
  onBatch: (results: Map<string, Classification>, done: number, total: number) => Promise<void>;
  onBatchError: (error: Error, batchIndex: number) => void;
}

export function chunk<T>(items: readonly T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let index = 0; index < items.length; index += size) chunks.push(items.slice(index, index + size));
  return chunks;
}

/**
 * Runs the first batch alone so a setup problem (not logged in, wrong model)
 * fails fast; later batches run in parallel and a failure only skips that batch.
 * An authentication failure is the exception: it stops the run at once, because
 * every other batch would fail the same way. Batches already in flight finish.
 */
export async function runBatches(classifier: Classifier, items: readonly ThreadToClassify[], options: BatchRunOptions): Promise<number> {
  const batches = chunk(items, options.batchSize);
  let done = 0;
  let failed = 0;
  let authFailure: ClassifierAuthError | null = null;

  const runOne = async (index: number) => {
    const results = await classifier.classify(batches[index]!);
    done += batches[index]!.length;
    await options.onBatch(results, done, items.length);
  };

  if (batches.length === 0) return 0;
  await runOne(0);

  let next = 1;
  const worker = async () => {
    while (next < batches.length && !authFailure) {
      const index = next;
      next += 1;
      try {
        await runOne(index);
      } catch (error) {
        if (error instanceof ClassifierAuthError) {
          authFailure ??= error;
          continue;
        }
        failed += 1;
        options.onBatchError(error instanceof Error ? error : new Error(String(error)), index);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, options.concurrency) }, worker));
  if (authFailure) throw authFailure;
  return failed;
}

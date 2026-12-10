import { createHash } from "node:crypto";
import type { ClassifiedTeamRule, TeamRule } from "../domain/team-rules.ts";
import { TAXONOMY_VERSION } from "../domain/taxonomy.ts";
import { messagesFor, type Language } from "../i18n/language.ts";
import { errorText } from "../i18n/localized-error.ts";
import type { Cache } from "../store/cache.ts";
import { ClassifierAuthError } from "./auth-error.ts";
import { chunk } from "./run-batches.ts";
import type { RuleClassifier, RuleToClassify } from "./rules.ts";

export const RULE_BATCH_SIZE = 40;

/** A new taxonomy version yields new keys, so old mappings are never reused. */
export function ruleCacheKey(text: string): string {
  return createHash("sha256").update(`${TAXONOMY_VERSION}\n${text}`).digest("hex").slice(0, 32);
}

export interface CachedRuleClassifyOptions {
  /** null only reads what the cache already has (`--no-classify`). */
  classifier: RuleClassifier | null;
  cache: Pick<Cache, "loadRuleClassifications" | "saveRuleClassifications">;
  reclassify: boolean;
  log: (line: string) => void;
  /** Of the progress lines and of the batch errors in them. */
  language: Language;
  batchSize?: number;
  /** Rules that may be sent to the classifier; the others only use what the cache has. Default: all. */
  shouldClassify?: (rule: TeamRule) => boolean;
}

/**
 * Maps rules to themes, sending only the texts the cache lacks. A failed batch
 * leaves its rules unclassified for the next run instead of failing the scan,
 * except an authentication failure, which stops the run.
 */
export async function classifyRulesWithCache(rules: readonly TeamRule[], options: CachedRuleClassifyOptions): Promise<ClassifiedTeamRule[]> {
  const cache = await options.cache.loadRuleClassifications();
  const pending = new Map<string, RuleToClassify>();
  for (const rule of rules) {
    const key = ruleCacheKey(rule.text);
    if (options.shouldClassify && !options.shouldClassify(rule)) continue;
    if ((options.reclassify || !cache[key]) && !pending.has(key)) pending.set(key, { key, text: rule.text, file: rule.file });
  }

  const { classifier } = options;
  if (classifier && pending.size > 0) {
    const messages = messagesFor(options.language).classifier;
    options.log(messages.linkingRules(pending.size, classifier.name));
    let done = 0;
    for (const batch of chunk([...pending.values()], options.batchSize ?? RULE_BATCH_SIZE)) {
      try {
        const results = await classifier.classifyRules(batch);
        const classifiedAt = new Date().toISOString();
        for (const [key, result] of results) {
          cache[key] = { ...result, classifier: classifier.name, taxonomyVersion: TAXONOMY_VERSION, classifiedAt };
        }
        await options.cache.saveRuleClassifications(cache);
      } catch (error) {
        if (error instanceof ClassifierAuthError) throw error;
        options.log(`  ${messages.ruleBatchFailed(errorText(error, options.language))}`);
      }
      done += batch.length;
      options.log(`  ${messages.rulesProgress(done, pending.size)}`);
    }
  }

  return rules.map((rule) => {
    const cached = cache[ruleCacheKey(rule.text)];
    return { ...rule, theme: cached?.theme ?? null, newLabel: cached?.newLabel ?? null, classified: cached !== undefined };
  });
}

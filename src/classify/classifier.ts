import { OTHER_THEME, THEME_SLUGS } from "../domain/taxonomy.ts";
import { REPLY_VERDICTS, type Classification, type ReplyVerdict } from "../domain/types.ts";
import type { ThreadToClassify } from "./prompt.ts";

export interface Classifier {
  /** Shown in the report and stored with each cached classification. */
  readonly name: string;
  /** Returns classifications by thread id. Threads the model skipped are simply absent. */
  classify(batch: readonly ThreadToClassify[]): Promise<Map<string, Classification>>;
}

export class ClassifierError extends Error {
  override name = "ClassifierError";
}

const VALID_THEMES = new Set([...THEME_SLUGS, OTHER_THEME]);
const VALID_VERDICTS = new Set<string>(REPLY_VERDICTS);

interface RawItem {
  id?: unknown;
  tema?: unknown;
  novo_rotulo?: unknown;
  resposta?: unknown;
}

/** Maps the model's items back to thread ids, dropping anything off-schema. */
export function parseItems(items: unknown, ids: Map<string, string>): Map<string, Classification> {
  const result = new Map<string, Classification>();
  if (!Array.isArray(items)) return result;
  for (const item of items as RawItem[]) {
    const threadId = typeof item.id === "string" ? ids.get(item.id) : undefined;
    if (!threadId || typeof item.tema !== "string" || !VALID_THEMES.has(item.tema)) continue;
    if (typeof item.resposta !== "string" || !VALID_VERDICTS.has(item.resposta)) continue;
    const newLabel = item.tema === OTHER_THEME && typeof item.novo_rotulo === "string" && item.novo_rotulo.trim()
      ? item.novo_rotulo.trim()
      : null;
    result.set(threadId, { theme: item.tema, newLabel, verdict: item.resposta as ReplyVerdict });
  }
  return result;
}

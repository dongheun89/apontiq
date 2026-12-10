import { OTHER_THEME, THEME_SLUGS } from "../domain/taxonomy.ts";
import { REPLY_VERDICTS, type Classification, type ReplyVerdict } from "../domain/types.ts";
import { LocalizedError } from "../i18n/localized-error.ts";
import type { ThreadToClassify } from "./prompt.ts";

export interface Classifier {
  /** Shown in the report and stored with each cached classification. */
  readonly name: string;
  /** Returns classifications by thread id. Threads the model skipped are simply absent. */
  classify(batch: readonly ThreadToClassify[]): Promise<Map<string, Classification>>;
}

export class ClassifierError extends LocalizedError {
  override name = "ClassifierError";
}

const VALID_THEMES = new Set([...THEME_SLUGS, OTHER_THEME]);
const VALID_VERDICTS = new Set<string>(REPLY_VERDICTS);

interface RawItem {
  id?: unknown;
  tema?: unknown;
  novo_rotulo?: unknown;
  resposta?: unknown;
  resposta_pessoas?: unknown;
}

function isVerdict(value: unknown): value is ReplyVerdict {
  return typeof value === "string" && VALID_VERDICTS.has(value);
}

/** Maps the model's items back to thread ids, dropping anything off-schema. */
export function parseItems(items: unknown, ids: Map<string, string>): Map<string, Classification> {
  const result = new Map<string, Classification>();
  if (!Array.isArray(items)) return result;
  for (const item of items as RawItem[]) {
    const threadId = typeof item.id === "string" ? ids.get(item.id) : undefined;
    if (!threadId || typeof item.tema !== "string" || !VALID_THEMES.has(item.tema)) continue;
    if (!isVerdict(item.resposta) || !isVerdict(item.resposta_pessoas)) continue;
    const newLabel = item.tema === OTHER_THEME ? parseNewLabel(item.novo_rotulo) : null;
    result.set(threadId, { theme: item.tema, newLabel, verdict: item.resposta, peopleVerdict: item.resposta_pessoas });
  }
  return result;
}

const NEW_LABEL = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const NEW_LABEL_MAX = 40;

/**
 * The model's free-text `novo_rotulo`, kept only as a short kebab-case slug: it
 * goes to the cache and the report, and comment text can steer what the model writes.
 */
export function parseNewLabel(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const label = value.trim();
  return label.length <= NEW_LABEL_MAX && NEW_LABEL.test(label) ? label : null;
}

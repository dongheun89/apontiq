import { messagesFor, type Language } from "../i18n/language.ts";

export const BLOCK_START = "<!-- apontiq:start -->";
export const BLOCK_END = "<!-- apontiq:end -->";

function occurrences(text: string, marker: string): number[] {
  const found: number[] = [];
  for (let at = text.indexOf(marker); at !== -1; at = text.indexOf(marker, at + marker.length)) found.push(at);
  return found;
}

/**
 * The file text with `block` (markers included) in place of the marked block, or appended when there is none.
 * `existing` null means the file does not exist. Malformed markers throw: guessing where the block ends could eat the dev's text.
 */
export function upsertMarkedBlock(existing: string | null, block: string, language: Language): string {
  if (existing === null || !existing.trim()) return `${block}\n`;

  const starts = occurrences(existing, BLOCK_START);
  const ends = occurrences(existing, BLOCK_END);
  if (starts.length === 0 && ends.length === 0) return `${existing.trimEnd()}\n\n${block}\n`;

  const start = starts[0]!;
  const end = ends[0]!;
  if (starts.length !== 1 || ends.length !== 1 || end < start) {
    throw new Error(messagesFor(language).init.malformedMarkers(starts.length, ends.length, BLOCK_START, BLOCK_END));
  }
  return existing.slice(0, start) + block + existing.slice(end + BLOCK_END.length);
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Shortest top-level directory name that counts as a path when the rule writes it; shorter ones are too often plain words. */
export const MIN_TOP_LEVEL_LENGTH = 4;

interface Candidate {
  /** What to look for in the rule text. */
  value: string;
  /** A bare name only counts when it is written like a path: `name/` or `name` in backticks. */
  needsPathMarker: boolean;
}

function candidatesFor(file: string): Candidate[] {
  const parts = file.split("/");
  const candidates: Candidate[] = [{ value: file, needsPathMarker: false }];
  for (let depth = parts.length - 1; depth >= 1; depth--) {
    const directory = parts.slice(0, depth).join("/");
    if (depth >= 2) candidates.push({ value: directory, needsPathMarker: false });
    else if (directory.length >= MIN_TOP_LEVEL_LENGTH) candidates.push({ value: directory, needsPathMarker: true });
  }
  const basename = parts[parts.length - 1]!;
  if (parts.length > 1 && /^[^.].*\.\w+$/.test(basename)) candidates.push({ value: basename, needsPathMarker: false });
  return candidates;
}

/** `./src/x` is the same path as `src/x`; drop the dot so the boundary check below sees the path start. */
function normalize(text: string): string {
  return text.replace(/(^|[\s`'"(\[])\.\//g, "$1");
}

// Not inside a longer word, a longer path (`app/db/migrate` is not `db/migrate`) or a longer name (`a-test`).
const BEFORE = "(?<![\\w./-])";
const AFTER = "(?![\\w-]|\\.\\w)";

function cites(text: string, candidate: Candidate): boolean {
  const value = escapeRegExp(candidate.value);
  if (!candidate.needsPathMarker) return new RegExp(`${BEFORE}${value}${AFTER}`).test(text);
  return new RegExp(`${BEFORE}${value}/`).test(text) || new RegExp(`\`${value}\``).test(text);
}

/**
 * The paths of `touchedFiles` that `ruleText` cites, as the rule wrote them: the file path, a directory of
 * the file (two or more segments, or a top-level name of at least `MIN_TOP_LEVEL_LENGTH` written as
 * `name/` or in backticks) or the file's basename with extension. Sorted, without duplicates.
 */
export function pathsCitedBy(ruleText: string, touchedFiles: readonly string[]): string[] {
  const text = normalize(ruleText);
  const cited = new Set<string>();
  for (const file of touchedFiles) {
    for (const candidate of candidatesFor(file)) {
      if (cites(text, candidate)) cited.add(candidate.value);
    }
  }
  // A directory the rule also names through a deeper path says nothing more.
  return [...cited].filter((value) => ![...cited].some((other) => other.startsWith(`${value}/`))).sort();
}

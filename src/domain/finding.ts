import { createHash } from "node:crypto";
import { closureOf } from "./closure.ts";
import { cleanCommentText } from "./comment-text.ts";
import type { Closure, PullRequest, ReplyVerdict, ReviewThread } from "./types.ts";

/** Closure of a finding at any point of the PR's life: `pendente` exists only before the merge. */
export type FindingState = Closure | "pendente";

/** Display order: what still needs a decision comes first. */
export const FINDING_STATES: readonly FindingState[] = [
  "pendente",
  "ignorado",
  "corrigido",
  "recusado",
  "resolvido_sem_registro",
  "alterado_sem_registro",
];

/** States that still ask for a decision: `pendente` before the merge, `ignorado` after it. */
export function needsDecision(state: FindingState): boolean {
  return state === "pendente" || state === "ignorado";
}

/** State of a duplicate group: the first of its members' states in `FINDING_STATES` order, so one undecided member keeps the group undecided. */
export function groupStateOf(states: readonly FindingState[]): FindingState {
  return FINDING_STATES.find((state) => states.includes(state)) ?? "pendente";
}

/** ADR-0005 closure, except that a finding of a PR not merged yet is `pendente` rather than `ignorado`. */
export function findingStateOf(
  thread: ReviewThread,
  pr: Pick<PullRequest, "state" | "author" | "commitShas" | "commitAuthors">,
  verdict?: ReplyVerdict,
): FindingState {
  const closure = closureOf(thread, pr, verdict);
  return closure === "ignorado" && pr.state !== "MERGED" ? "pendente" : closure;
}

/** Prefix of the short id: the hyphen keeps it from reading as a commit SHA next to `--sha <sha>`. */
export const SHORT_ID_PREFIX = "a-";

/**
 * Short id a person can type (`apontiq reply <id>`): `a-` plus the first 7 hex
 * chars of the SHA-256 of the thread node id. Same thread, same id, on every
 * run; the hex part is the whole id of older versions, which `findThread` still accepts.
 */
export function findingShortId(threadId: string): string {
  return SHORT_ID_PREFIX + createHash("sha256").update(threadId).digest("hex").slice(0, 7);
}

/** What `countFindings` reads of a thread: its own state and the duplicate group it belongs to. */
export interface CountableThread {
  id: string;
  /** Id of the thread leading the duplicate group; null for a leader or a thread on its own. */
  duplicateOf: string | null;
  state: FindingState;
  grave: boolean;
}

/**
 * The counts every output of `status` shows (header, sections, `--json`, the
 * `--post` description). Unit: the finding, where a duplicate group is ONE
 * finding in its group state (`groupStateOf`). Only `threads` counts threads.
 */
export interface FindingCounts {
  threads: number;
  findings: number;
  /** Findings by group state; adds up to `findings`. */
  byState: Record<FindingState, number>;
  /** Findings that still need a decision (`needsDecision` of the group state). */
  pending: number;
  /** Findings with a recorded decision or a signal: every finding not pending. */
  decided: number;
  /** Pending findings with a grave thread. */
  gravePending: number;
  /** Findings with two threads or more. */
  duplicateGroups: number;
}

export function countFindings(threads: readonly CountableThread[]): FindingCounts {
  const groups = new Map<string, CountableThread[]>();
  for (const thread of threads) {
    const key = thread.duplicateOf ?? thread.id;
    groups.set(key, [...(groups.get(key) ?? []), thread]);
  }
  const byState = Object.fromEntries(FINDING_STATES.map((state) => [state, 0])) as Record<FindingState, number>;
  let pending = 0;
  let gravePending = 0;
  for (const group of groups.values()) {
    const state = groupStateOf(group.map((thread) => thread.state));
    byState[state] += 1;
    if (!needsDecision(state)) continue;
    pending += 1;
    if (group.some((thread) => thread.grave)) gravePending += 1;
  }
  return {
    threads: threads.length,
    findings: groups.size,
    byState,
    pending,
    decided: groups.size - pending,
    gravePending,
    duplicateGroups: [...groups.values()].filter((group) => group.length > 1).length,
  };
}

const MAX_SUMMARY = 120;
/** A line that is one bold span: a title. A badge line has several (`**Major** · **Quick win**`). */
const BOLD_TITLE = /^\*\*((?:(?!\*\*).)+)\*\*$/;
const HAS_TEXT = /[\p{L}\p{N}]/u;

/** One line saying what the finding is about, taken from the opening comment. */
export function findingSummary(body: string): string {
  const lines = cleanCommentText(body, body.length)
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => HAS_TEXT.test(line));
  // Bots (CodeRabbit and the like) open with a badge line and put the title in bold below it.
  const bold = lines.slice(0, 5).find((line) => BOLD_TITLE.test(line));
  const line = bold ? bold.replace(BOLD_TITLE, "$1") : (lines[0] ?? "").replace(/^[#>*\-\s]+/, "").replace(/\*\*/g, "");
  return line.length > MAX_SUMMARY ? `${line.slice(0, MAX_SUMMARY - 1)}…` : line;
}

/** Line distance under which two findings of the same theme and file point at the same thing. */
export const DUPLICATE_LINE_DISTANCE = 10;

export interface Locatable {
  theme: string | null;
  path: string;
  line: number | null;
}

/** Best known line of a thread, for `Locatable.line`. GitHub drops `line` once the thread is outdated; the line it was opened on is close enough to spot a repeat. */
export function knownLine(thread: { line: number | null; originalLine: number | null }): number | null {
  return thread.line ?? thread.originalLine;
}

function sameSpot(a: Locatable, b: Locatable): boolean {
  if (a.theme === null || a.theme !== b.theme || a.path !== b.path) return false;
  // GitHub drops the line of outdated threads: without it, nearness is unknown.
  if (a.line === null || b.line === null) return false;
  return Math.abs(a.line - b.line) <= DUPLICATE_LINE_DISTANCE;
}

/**
 * Duplicate candidates among the findings of ONE PR: same theme, same file and
 * lines within ±10, chained (a–b and b–c put a, b and c together). Every finding
 * lands in exactly one group; groups and members keep the input order.
 */
export function groupDuplicates<T extends Locatable>(findings: readonly T[]): T[][] {
  const parent = findings.map((_, index) => index);
  const root = (index: number): number => {
    while (parent[index] !== index) index = parent[index]!;
    return index;
  };
  for (let i = 0; i < findings.length; i++) {
    for (let j = i + 1; j < findings.length; j++) {
      if (!sameSpot(findings[i]!, findings[j]!)) continue;
      const [a, b] = [root(i), root(j)];
      if (a !== b) parent[Math.max(a, b)] = Math.min(a, b);
    }
  }
  const groups = new Map<number, T[]>();
  findings.forEach((finding, index) => {
    const key = root(index);
    groups.set(key, [...(groups.get(key) ?? []), finding]);
  });
  return [...groups.values()];
}

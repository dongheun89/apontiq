import { reviewerKind } from "../domain/closure.ts";
import {
  countFindings,
  FINDING_STATES,
  findingShortId,
  findingStateOf,
  findingSummary,
  groupDuplicates,
  groupStateOf,
  needsDecision,
  type FindingCounts,
  type FindingState,
} from "../domain/finding.ts";
import { isTopSeverity, openingSeverity, type BotSeverity } from "../domain/bot-severity.ts";
import { isGrave } from "../domain/taxonomy.ts";
import type { Classification, PullRequest, PullRequestState, ReplyVerdict, ReviewerKind } from "../domain/types.ts";

/**
 * One thread of `apontiq status --json` (a duplicate group is one finding with
 * several threads). The shape is a contract: `--post`, `resolve` and `reply`
 * read it. Add fields; never rename or drop one within a `schemaVersion`.
 */
export interface StatusFinding {
  /** Short id for humans and `apontiq reply <id>`, derived from `threadId`: `a-` plus 7 hex chars. */
  id: string;
  /** GitHub node id of the review thread. */
  threadId: string;
  url: string;
  path: string;
  /** null once the thread is outdated; `originalLine` still places it. */
  line: number | null;
  originalLine: number | null;
  reviewer: string;
  reviewerKind: ReviewerKind;
  state: FindingState;
  /** null while the thread has no classification. */
  theme: string | null;
  newLabel: string | null;
  verdict: ReplyVerdict | null;
  /** Grave theme, or the top severity a bot wrote (ADR-0007). */
  grave: boolean;
  /** Severity the bot wrote in the opening comment; null for a person's comment or a bot that writes none. */
  severity: BotSeverity | null;
  summary: string;
  replies: number;
  createdAt: string;
  /** Id of the finding leading its duplicate group; null for a leader or a finding on its own. */
  duplicateOf: string | null;
  /** State of the finding's duplicate group (`groupStateOf` of its members), shared by the leader and its duplicates; a finding on its own has its own state. */
  groupState: FindingState;
}

/** v2: `id` carries the `a-` prefix, and `summary` counts findings (a duplicate group is one) apart from threads. */
export interface StatusReport {
  schemaVersion: 2;
  repo: string;
  pullRequest: {
    number: number;
    title: string;
    url: string;
    state: PullRequestState;
    author: string;
    headSha: string;
  };
  classifiers: string[];
  /** `countFindings` of the threads, plus how many threads have a theme. */
  summary: FindingCounts & {
    /** Threads with a classification. */
    classified: number;
  };
  /** Groups that need a decision first, graves on top; a group's members follow its leader. */
  findings: StatusFinding[];
}

type Finding = Omit<StatusFinding, "duplicateOf" | "groupState">;

function toFindings(pr: PullRequest, classifications: ReadonlyMap<string, Classification>, grave: (theme: string) => boolean): Finding[] {
  const findings: Finding[] = [];
  for (const thread of pr.threads) {
    const opening = thread.comments[0];
    if (!opening) continue;
    const classification = classifications.get(thread.id);
    const severity = openingSeverity(opening, pr.author);
    findings.push({
      id: findingShortId(thread.id),
      threadId: thread.id,
      url: opening.url,
      path: thread.path,
      line: thread.line,
      originalLine: thread.originalLine,
      reviewer: opening.author,
      reviewerKind: reviewerKind(opening, pr.author),
      state: findingStateOf(thread, pr, classification?.verdict),
      theme: classification?.theme ?? null,
      newLabel: classification?.newLabel ?? null,
      verdict: classification?.verdict ?? null,
      grave: (classification ? grave(classification.theme) : false) || isTopSeverity(severity),
      severity,
      summary: findingSummary(opening.body),
      replies: thread.comments.length - 1,
      createdAt: opening.createdAt,
    });
  }
  return findings;
}

function rank(finding: Finding): number[] {
  return [needsDecision(finding.state) ? 0 : 1, finding.grave ? 0 : 1, FINDING_STATES.indexOf(finding.state)];
}

function compareRanks(a: number[], b: number[]): number {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i]! - b[i]!;
  return 0;
}

/** Best known line: the current one, else where the thread was opened. */
function position(finding: Finding): number | null {
  return finding.line ?? finding.originalLine;
}

function byPosition(a: Finding, b: Finding): number {
  return a.path.localeCompare(b.path) || (position(a) ?? 0) - (position(b) ?? 0) || a.createdAt.localeCompare(b.createdAt);
}

function groupRank(group: readonly Finding[]): number[] {
  return group.map(rank).sort(compareRanks)[0]!;
}

export function buildStatusReport(input: {
  repo: string;
  pr: PullRequest;
  classifications: ReadonlyMap<string, Classification>;
  classifiers: string[];
  /** Extra grave themes from `.apontiq.json`. */
  graveThemes?: readonly string[];
}): StatusReport {
  const extraGrave = new Set(input.graveThemes ?? []);
  const findings = toFindings(input.pr, input.classifications, (theme) => isGrave(theme) || extraGrave.has(theme));

  // The oldest thread leads its group: later ones repeat it.
  // Outdated threads lose `line`; their original line is close enough to spot a repeat.
  const located = findings.map((finding) => ({ finding, theme: finding.theme, path: finding.path, line: position(finding) }));
  const groups = groupDuplicates(located).map((group) => group.map((entry) => entry.finding)).map((group) => [...group].sort((a, b) => a.createdAt.localeCompare(b.createdAt)));
  groups.sort((a, b) => compareRanks(groupRank(a), groupRank(b)) || byPosition(a[0]!, b[0]!));
  const ordered: StatusFinding[] = groups.flatMap((group) => {
    const groupState = groupStateOf(group.map((finding) => finding.state));
    return group.map((finding, index) => ({ ...finding, duplicateOf: index === 0 ? null : group[0]!.id, groupState }));
  });

  const { pr } = input;
  return {
    schemaVersion: 2,
    repo: input.repo,
    pullRequest: { number: pr.number, title: pr.title, url: pr.url, state: pr.state, author: pr.author, headSha: pr.headSha },
    classifiers: input.classifiers,
    summary: {
      ...countFindings(ordered),
      classified: findings.filter((finding) => finding.theme !== null).length,
    },
    findings: ordered,
  };
}

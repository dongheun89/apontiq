import { highestSeverity, type BotSeverity } from "../domain/bot-severity.ts";
import { cleanCommentText } from "../domain/comment-text.ts";
import { needsDecision } from "../domain/finding.ts";
import type { PullRequest, PullRequestState, ReviewerKind } from "../domain/types.ts";
import type { StatusFinding, StatusReport } from "./status.ts";

/** One thread of an item: where the reviewer said it, and what. */
export interface ResolveThread {
  /** Short id, the argument of `apontiq reply <id>`. */
  id: string;
  threadId: string;
  url: string;
  reviewer: string;
  reviewerKind: ReviewerKind;
  line: number | null;
  originalLine: number | null;
  /** Opening comment, cleaned by `cleanCommentText` and cut at `COMMENT_LIMIT`. */
  comment: string;
  replies: number;
  /** Severity the bot wrote in this thread's opening comment, if any. */
  severity: BotSeverity | null;
  /** Id of the thread leading the duplicate group in `status`; null for a leader or a thread on its own. */
  duplicateOf: string | null;
}

/** One decision to take: a finding, or a duplicate group that counts once. */
export interface ResolveItem {
  /** Short ids of every thread of the item; the agent registers each one. */
  ids: string[];
  theme: string | null;
  grave: boolean;
  /** The highest severity a bot wrote among the item's threads. */
  severity: BotSeverity | null;
  path: string;
  /** Current line of the leader, else the line its thread was opened on. */
  line: number | null;
  /** The leader's thread comes first. */
  threads: ResolveThread[];
}

/**
 * `apontiq resolve --json`. The shape is a contract, same rule as the status
 * report: add fields; never rename or drop one within a `schemaVersion`.
 */
/** v2: ids carry the `a-` prefix of `findingShortId`. */
export interface ResolveBrief {
  schemaVersion: 2;
  repo: string;
  pullRequest: { number: number; title: string; url: string; state: PullRequestState; author: string; headSha: string; headRefName: string };
  classifiers: string[];
  summary: { items: number; threads: number; files: number; graves: number };
  /** Files with a grave first, then by path; inside a file, graves first, then by line. */
  items: ResolveItem[];
}

export const COMMENT_LIMIT = 1200;

function lineOf(finding: StatusFinding): number | null {
  return finding.line ?? finding.originalLine;
}

/**
 * The findings that still need a decision, duplicate groups collapsed into one
 * item. Nothing needs a decision on a PR that is not open: a merged or closed PR
 * has no code left to change.
 */
export function buildResolveBrief(report: StatusReport, pr: Pick<PullRequest, "threads" | "headRefName">): ResolveBrief {
  const bodies = new Map(pr.threads.map((thread) => [thread.id, thread.comments[0]?.body ?? ""]));
  const groups = new Map<string, StatusFinding[]>();
  if (report.pullRequest.state === "OPEN") {
    for (const finding of report.findings) {
      if (!needsDecision(finding.state)) continue;
      const key = finding.duplicateOf ?? finding.id;
      groups.set(key, [...(groups.get(key) ?? []), finding]);
    }
  }

  const items: ResolveItem[] = [...groups.values()].map((members) => {
    const leader = members[0]!;
    return {
      ids: members.map((member) => member.id),
      theme: leader.theme,
      grave: members.some((member) => member.grave),
      severity: highestSeverity(members.map((member) => member.severity)),
      path: leader.path,
      line: lineOf(leader),
      threads: members.map((member) => ({
        id: member.id,
        threadId: member.threadId,
        url: member.url,
        reviewer: member.reviewer,
        reviewerKind: member.reviewerKind,
        line: member.line,
        originalLine: member.originalLine,
        comment: cleanCommentText(bodies.get(member.threadId) ?? "", COMMENT_LIMIT, { keepSuggestions: true }),
        replies: member.replies,
        severity: member.severity,
        duplicateOf: member.duplicateOf,
      })),
    };
  });

  const graveFiles = new Set(items.filter((item) => item.grave).map((item) => item.path));
  items.sort(
    (a, b) =>
      Number(graveFiles.has(b.path)) - Number(graveFiles.has(a.path)) ||
      a.path.localeCompare(b.path) ||
      Number(b.grave) - Number(a.grave) ||
      (a.line ?? 0) - (b.line ?? 0),
  );

  const { pullRequest } = report;
  return {
    schemaVersion: 2,
    repo: report.repo,
    pullRequest: {
      number: pullRequest.number,
      title: pullRequest.title,
      url: pullRequest.url,
      state: pullRequest.state,
      author: pullRequest.author,
      headSha: pullRequest.headSha,
      headRefName: pr.headRefName,
    },
    classifiers: report.classifiers,
    summary: {
      items: items.length,
      threads: items.reduce((sum, item) => sum + item.threads.length, 0),
      files: new Set(items.map((item) => item.path)).size,
      graves: items.filter((item) => item.grave).length,
    },
    items,
  };
}

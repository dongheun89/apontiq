import { cleanBody } from "../classify/prompt.ts";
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
  /** Opening comment, without hidden HTML and cut at `COMMENT_LIMIT`. */
  comment: string;
  replies: number;
}

/** One decision to take: a finding, or a duplicate group that counts once. */
export interface ResolveItem {
  /** Short ids of every thread of the item; the agent registers each one. */
  ids: string[];
  theme: string | null;
  grave: boolean;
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
export interface ResolveBrief {
  schemaVersion: 1;
  repo: string;
  pullRequest: { number: number; title: string; url: string; state: PullRequestState; author: string; headSha: string };
  classifiers: string[];
  summary: { items: number; threads: number; files: number; graves: number };
  /** Files with a grave first, then by path; inside a file, graves first, then by line. */
  items: ResolveItem[];
}

export const COMMENT_LIMIT = 1200;

/** Comment text for the agent: no hidden HTML, cut at the limit, never leaving a code fence open. */
export function cleanComment(body: string, limit: number = COMMENT_LIMIT): string {
  // Bot severity badges are `<picture>` icons: noise for an agent.
  const text = cleanBody(body.replace(/<picture>[\s\S]*?<\/picture>\s*/g, ""), limit);
  const fences = text.match(/^\s*```/gm)?.length ?? 0;
  return fences % 2 === 1 ? `${text}\n\`\`\`` : text;
}

function lineOf(finding: StatusFinding): number | null {
  return finding.line ?? finding.originalLine;
}

/**
 * The findings that still need a decision, duplicate groups collapsed into one
 * item. Nothing needs a decision on a PR that is not open: a merged or closed PR
 * has no code left to change.
 */
export function buildResolveBrief(report: StatusReport, pr: Pick<PullRequest, "threads">): ResolveBrief {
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
        comment: cleanComment(bodies.get(member.threadId) ?? ""),
        replies: member.replies,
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
    schemaVersion: 1,
    repo: report.repo,
    pullRequest: {
      number: pullRequest.number,
      title: pullRequest.title,
      url: pullRequest.url,
      state: pullRequest.state,
      author: pullRequest.author,
      headSha: pullRequest.headSha,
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

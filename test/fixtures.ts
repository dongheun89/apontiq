import type { PullRequest, ReviewThread, ThreadComment } from "../src/domain/types.ts";

let sequence = 0;

export function comment(author: string, body: string, overrides: Partial<ThreadComment> = {}): ThreadComment {
  sequence += 1;
  return {
    author,
    authorIsBot: false,
    body,
    createdAt: "2026-11-01T12:00:00Z",
    url: `https://github.com/acme/api/pull/1#discussion_r${sequence}`,
    ...overrides,
  };
}

export function thread(comments: ThreadComment[], overrides: Partial<ReviewThread> = {}): ReviewThread {
  sequence += 1;
  return {
    id: `PRRT_${sequence}`,
    path: "app/models/user.rb",
    line: 10,
    isResolved: false,
    isOutdated: false,
    comments,
    ...overrides,
  };
}

export function pullRequest(number: number, threads: ReviewThread[], overrides: Partial<PullRequest> = {}): PullRequest {
  return {
    number,
    title: `PR ${number}`,
    url: `https://github.com/acme/api/pull/${number}`,
    author: "ana",
    createdAt: "2026-11-01T10:00:00Z",
    mergedAt: "2026-11-02T10:00:00Z",
    commitShas: ["a1b2c3d4e5f60718293a4b5c6d7e8f9012345678"],
    threads,
    ...overrides,
  };
}

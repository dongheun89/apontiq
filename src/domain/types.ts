export type ReviewerKind = "self" | "peer" | "bot";

export type Closure =
  | "corrigido"
  | "recusado"
  | "resolvido_sem_registro"
  | "alterado_sem_registro"
  | "ignorado";

export const CLOSURES: readonly Closure[] = [
  "corrigido",
  "recusado",
  "resolvido_sem_registro",
  "alterado_sem_registro",
  "ignorado",
];

/** What the replies of a thread say, as judged by the classifier. */
export type ReplyVerdict = "aceite" | "recusa" | "ambigua" | "sem_resposta";

export const REPLY_VERDICTS: readonly ReplyVerdict[] = ["aceite", "recusa", "ambigua", "sem_resposta"];

export interface ThreadComment {
  author: string;
  authorIsBot: boolean;
  body: string;
  createdAt: string;
  url: string;
}

export interface ReviewThread {
  /** GitHub node id; stable across runs, used as the cache key. */
  id: string;
  path: string;
  /** null once the thread is outdated. */
  line: number | null;
  /** Line in the commit the thread was opened on; kept when the thread goes outdated. */
  originalLine: number | null;
  isResolved: boolean;
  isOutdated: boolean;
  /** The first comment opens the thread; the rest are replies. */
  comments: ThreadComment[];
}

export type PullRequestState = "OPEN" | "CLOSED" | "MERGED";

export interface PullRequest {
  number: number;
  title: string;
  url: string;
  author: string;
  state: PullRequestState;
  createdAt: string;
  /** GitHub's last update of the PR when it was read. Absent in caches written before it existed. */
  updatedAt?: string;
  /** null while the PR is open or was closed without merge. */
  mergedAt: string | null;
  headRefName: string;
  headSha: string;
  baseRefName: string;
  commitShas: string[];
  /**
   * GitHub login of each commit's author, by lowercase full SHA. A SHA missing
   * here has an unknown author: the commit email is linked to no GitHub account,
   * or the PR came from a cache written before this field existed.
   */
  commitAuthors?: Record<string, string>;
  threads: ReviewThread[];
  /** Set by the scan's fetch when GitHub had more threads, comments or commits than it reads. */
  truncated?: boolean;
  /**
   * Other open PRs of the repository whose head is this same commit. A commit
   * status belongs to the commit, so they share `apontiq/fechamento`. Read only
   * for a single PR (status, resolve, reply), never by the scan.
   */
  sameHeadPullRequests?: number[];
}

export interface RepoRef {
  owner: string;
  name: string;
}

export interface Classification {
  theme: string;
  /** Free label proposed when no seed theme fits (theme === "outro"). */
  newLabel: string | null;
  /** Over every reply, bots' included: what the closure section and `status` read (ADR-0008). */
  verdict: ReplyVerdict;
  /**
   * Over people's replies alone: what the Placar dos revisores reads. Absent in
   * cache entries written before it existed.
   */
  peopleVerdict?: ReplyVerdict;
  /**
   * The replies changed after the cached verdict and no classifier judged them in
   * this run. `verdict` and `peopleVerdict` stand in as `ambigua`, so nothing closes,
   * and the scan report reads them as no verdict.
   */
  staleVerdict?: boolean;
}

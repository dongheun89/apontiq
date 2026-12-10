import { parseArgs } from "node:util";
import { classifyWithCache } from "../classify/cached.ts";
import { findingShortId } from "../domain/finding.ts";
import { findThread, matchPrCommit, replyBody, replyWarnings, shaReplyWarning, type Decision } from "../domain/reply.ts";
import type { Classification, PullRequest, RepoRef } from "../domain/types.ts";
import type { GraphQL } from "../github/graphql.ts";
import { fetchPullRequest } from "../github/pull-requests.ts";
import { formatRepo } from "../github/repo.ts";
import { fetchViewerLogin, replyToThread } from "../github/reply.ts";
import { messagesFor, type Language } from "../i18n/language.ts";
import { buildStatusReport } from "../report/status.ts";
import { cacheDir, createCache, type Cache } from "../store/cache.ts";
import { resolvePullRequestNumber, resolveRepo, type Command } from "./command.ts";

export interface ReplyOptions {
  repo: RepoRef;
  number: number;
  id: string;
  decision: Decision;
  message?: string;
  dryRun: boolean;
  /** Reply even when `replyWarnings` says the thread needs none. */
  force?: boolean;
  /** Of the reply posted on GitHub and of the warnings and errors (ADR-0011). */
  language: Language;
}

export interface ReplyDeps {
  graphql: GraphQL;
  log: (message: string) => void;
  /** Cached classifications, read only, for the verdict of replies without a SHA. reply never calls the classifier. */
  cache?: Cache;
  /** Login of the account the reply is posted as; without it, `--sha` skips the ADR-0008 author check. */
  viewerLogin?: () => Promise<string>;
}

export interface ReplyResult {
  threadId: string;
  findingId: string;
  body: string;
  /** null on `--dry-run`. */
  url: string | null;
  /** From `replyWarnings`; a non-empty list on a real reply means `--force` was given. */
  warnings: string[];
}

/** The thread's state as `status` would show it, from mechanical signals plus whatever the cache already has. */
async function statusOf(pr: PullRequest, repo: string, threadId: string, cache: Cache | undefined, language: Language) {
  const classifications: Map<string, Classification> = cache
    ? (await classifyWithCache([pr], { classifier: null, cache, batchSize: 1, concurrency: 1, reclassify: false, log: () => {}, language })).classifications
    : new Map();
  const report = buildStatusReport({ repo, pr, classifications, classifiers: [] });
  return report.findings.find((finding) => finding.threadId === threadId)!;
}

export async function runReply(options: ReplyOptions, deps: ReplyDeps): Promise<ReplyResult> {
  const { language } = options;
  const messages = messagesFor(language).commands.reply;
  const repo = formatRepo(options.repo);
  deps.log(messages.fetching(options.number, repo));
  const pr = await fetchPullRequest(deps.graphql, options.repo, options.number);

  const lookup = findThread(pr.threads, options.id);
  if (lookup.kind === "unknown") throw new Error(`${messages.unknownId(options.id, pr.number)} ${messages.seeIds}`);
  if (lookup.kind === "ambiguous") {
    const ids = lookup.threads.map((thread) => `${findingShortId(thread.id)} (${thread.id})`).join(", ");
    throw new Error(messages.ambiguousId(options.id, pr.number, ids));
  }

  let decision = options.decision;
  let shaWarning: string | null = null;
  if (decision.kind === "fixed") {
    const commit = matchPrCommit(decision.sha, pr.commitShas);
    if (!commit) throw new Error(messages.commitNotInPr(decision.sha, pr.number));
    decision = { kind: "fixed", sha: decision.sha.toLowerCase() };
    if (deps.viewerLogin) shaWarning = shaReplyWarning(await deps.viewerLogin(), pr, commit, language);
  }

  const { thread } = lookup;
  const body = replyBody(decision, language, options.message);
  const findingId = findingShortId(thread.id);
  const warnings = replyWarnings(await statusOf(pr, repo, thread.id, deps.cache, language), language);
  const warning = warnings.join(" ");
  if (shaWarning) deps.log(shaWarning);
  if (options.dryRun) {
    if (warning) deps.log(options.force ? warning : `${warning} ${messages.wouldNotPost}`);
    deps.log(messages.dryRun(findingId, thread.path, pr.number));
    return { threadId: thread.id, findingId, body, url: null, warnings };
  }
  if (warning && !options.force) throw new Error(`${warning} ${messages.useForce}`);
  if (warning) deps.log(`${warning} ${messages.replyingAnyway}`);
  const url = await replyToThread(deps.graphql, thread.id, body);
  if (!url) throw new Error(messages.noComment);
  return { threadId: thread.id, findingId, body, url, warnings };
}

export const replyCommand: Command = {
  name: "reply",
  async run(args, context) {
    const messages = messagesFor(context.language).commands.reply;
    const { values, positionals } = parseArgs({
      args,
      allowPositionals: true,
      options: {
        sha: { type: "string" },
        refuse: { type: "string" },
        message: { type: "string" },
        pr: { type: "string" },
        repo: { type: "string" },
        "dry-run": { type: "boolean", default: false },
        force: { type: "boolean", default: false },
      },
    });
    if (positionals.length !== 1) throw new Error(`${messages.missingId} ${messages.seeIds}`);
    if ((values.sha === undefined) === (values.refuse === undefined)) throw new Error(messages.shaOrRefuse);
    if (values.refuse !== undefined && !values.refuse.trim()) throw new Error(messages.refuseNeedsReason);
    const decision: Decision =
      values.sha !== undefined ? { kind: "fixed", sha: values.sha.trim() } : { kind: "refused", reason: values.refuse!.trim() };

    const repo = await resolveRepo(values.repo, context);
    const number = await resolvePullRequestNumber(values.pr, repo, context, messages.missingPr);
    const graphql = await context.graphql();
    const result = await runReply(
      {
        repo,
        number,
        id: positionals[0]!,
        decision,
        message: values.message,
        dryRun: values["dry-run"],
        force: values.force,
        language: context.language,
      },
      { graphql, log: context.log, cache: createCache(cacheDir(repo, context.env)), viewerLogin: () => fetchViewerLogin(graphql) },
    );
    context.stdout(result.url ? `${result.url}\n` : `${result.body}\n`);
  },
};

import { readFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { classifyWithCache } from "../classify/cached.ts";
import type { Classifier } from "../classify/classifier.ts";
import type { PullRequest, RepoRef } from "../domain/types.ts";
import type { GraphQL } from "../github/graphql.ts";
import { fetchPullRequest } from "../github/pull-requests.ts";
import { formatRepo } from "../github/repo.ts";
import type { Rest } from "../github/rest.ts";
import { messagesFor, type Language } from "../i18n/language.ts";
import { commitStatusPayload, STATUS_CONTEXT, type CommitStatusPayload } from "../report/commit-status.ts";
import { renderStatusMarkdown } from "../report/status-markdown.ts";
import { buildStatusReport, type StatusReport } from "../report/status.ts";
import { cacheDir, createCache, type Cache } from "../store/cache.ts";
import { parseConfigText } from "../config.ts";
import { resolveClassifier, resolveConfig, resolvePullRequestNumber, resolveRepo, type Command } from "./command.ts";

export interface StatusOptions {
  repo: RepoRef;
  number: number;
  batchSize: number;
  concurrency: number;
  graveThemes?: readonly string[];
  /** Fail before classifying when the PR is merged or closed (`--post` has nothing to protect). */
  requireOpen?: boolean;
  /** Of the progress lines, including the classifier's, and of the errors. */
  language: Language;
}

export interface StatusDeps {
  graphql: GraphQL;
  /** null only reads what the cache already has (`--no-classify`). */
  classifier: Classifier | null;
  cache: Cache;
  log: (message: string) => void;
}

/** The report plus the PR it was built from, for commands (`resolve`) that need the comment text too. */
export async function loadStatus(options: StatusOptions, deps: StatusDeps): Promise<{ report: StatusReport; pr: PullRequest }> {
  const t = messagesFor(options.language).status;
  const repo = formatRepo(options.repo);
  deps.log(t.fetching(options.number, repo));
  const pr = await fetchPullRequest(deps.graphql, options.repo, options.number);
  if (options.requireOpen && pr.state !== "OPEN") throw new Error(t.nothingToProtect(pr.number, pr.state, STATUS_CONTEXT));
  if (pr.state !== "OPEN") deps.log(pr.state === "MERGED" ? t.merged(pr.number) : t.closed(pr.number));

  const { classifications, classifiers } = await classifyWithCache([pr], {
    classifier: deps.classifier,
    cache: deps.cache,
    batchSize: options.batchSize,
    concurrency: options.concurrency,
    reclassify: false,
    log: deps.log,
    language: options.language,
  });

  return { report: buildStatusReport({ repo, pr, classifications, classifiers, graveThemes: options.graveThemes }), pr };
}

export async function runStatus(options: StatusOptions, deps: StatusDeps): Promise<StatusReport> {
  return (await loadStatus(options, deps)).report;
}

export interface PostedStatus extends CommitStatusPayload {
  context: string;
  target_url: string;
  sha: string;
  posted: boolean;
  /** Threads the classifier left without a theme; above 0 the status is `failure`. */
  unthemed: number;
}

/**
 * Publishes `apontiq/fechamento` on the PR head, as the logged-in dev. `dryRun`
 * builds the payload without calling the API. With `classifierRan`, a thread
 * still without a theme (failed batch, id the model skipped) fails the status:
 * its graves are unknown. Without a classifier (`--no-classify`) the themes
 * come from the cache alone, and a missing one does not fail it.
 */
export async function postClosureStatus(
  report: StatusReport,
  deps: { rest: Rest },
  options: { dryRun: boolean; classifierRan: boolean; language: Language },
): Promise<PostedStatus> {
  const unthemed = options.classifierRan ? report.summary.threads - report.summary.classified : 0;
  const { state, description } = commitStatusPayload(report.summary, options.language, { unthemed });
  const { headSha: sha, url } = report.pullRequest;
  const body = { state, context: STATUS_CONTEXT, description, target_url: url };
  if (!options.dryRun) await deps.rest("POST", `/repos/${report.repo}/statuses/${sha}`, body);
  return { ...body, sha, posted: !options.dryRun, unthemed };
}

function describePosted(posted: PostedStatus, language: Language): string {
  const t = messagesFor(language).status;
  const payload = `${posted.context} · ${posted.state} · ${posted.description}`;
  const sha = posted.sha.slice(0, 7);
  return posted.posted ? t.posted(sha, payload) : t.wouldPost(sha, payload);
}

function failingRest(language: Language): Rest {
  return async () => {
    throw new Error(messagesFor(language).status.dryRunPostsNothing);
  };
}

export const statusCommand: Command = {
  name: "status",
  async run(args, context) {
    const { values, positionals } = parseArgs({
      args,
      allowPositionals: true,
      allowNegative: true,
      options: {
        repo: { type: "string" },
        classifier: { type: "string" },
        model: { type: "string" },
        "classifier-auth": { type: "string" },
        classify: { type: "boolean", default: true },
        json: { type: "boolean", default: false },
        post: { type: "boolean", default: false },
        "dry-run": { type: "boolean", default: false },
        // Internal: the GitHub Action hands over the config it read from the base branch.
        "config-file": { type: "string" },
      },
    });
    const t = messagesFor(context.language).status;
    if (positionals.length > 1) throw new Error(t.onePrAtMost);
    if (values["dry-run"] && !values.post) throw new Error(t.dryRunNeedsPost);

    const repo = await resolveRepo(values.repo, context);
    const config = values["config-file"] ? parseConfigText(await readFile(values["config-file"], "utf8")) : await resolveConfig(context);
    const classifier = resolveClassifier(values, config, context.env);
    const number = await resolvePullRequestNumber(positionals[0], repo, context);

    const report = await runStatus(
      { repo, number, batchSize: 30, concurrency: 2, graveThemes: config.graveThemes, requireOpen: values.post, language: context.language },
      { graphql: await context.graphql(), classifier, cache: createCache(cacheDir(repo, context.env)), log: context.log },
    );
    context.stdout(values.json ? `${JSON.stringify(report, null, 2)}\n` : renderStatusMarkdown(report, context.language));

    if (values.post) {
      const unclassified = report.summary.threads - report.summary.classified;
      if (!classifier && unclassified > 0) context.log(t.mayUnderestimate(unclassified));
      const dryRun = values["dry-run"];
      const posted = await postClosureStatus(
        report,
        { rest: dryRun ? failingRest(context.language) : await context.rest() },
        { dryRun, classifierRan: classifier !== null, language: context.language },
      );
      // stdout carries the JSON report with --json, so the confirmation goes to stderr then.
      if (values.json) context.log(describePosted(posted, context.language));
      else context.stdout(`\n${describePosted(posted, context.language)}\n`);
      if (posted.unthemed > 0) {
        context.log(t.unthemedFailure(posted.unthemed));
        return 1;
      }
    }
  },
};

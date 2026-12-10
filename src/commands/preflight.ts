import { parseArgs } from "node:util";
import { parseRunFlag } from "../agent/run.ts";
import { predictReview, rulesByPath, type PreflightBrief, type PreflightThread } from "../domain/preflight.ts";
import { DEFAULT_PRIOR_OPTIONS, type PriorOptions } from "../domain/priors.ts";
import { parseSince } from "../domain/since.ts";
import { TAXONOMY_VERSION } from "../domain/taxonomy.ts";
import type { PullRequest, RepoRef } from "../domain/types.ts";
import type { Git } from "../git.ts";
import { loadTeamRules } from "../rules/load-team-rules.ts";
import type { ClassifiedTeamRule } from "../domain/team-rules.ts";
import { formatRepo } from "../github/repo.ts";
import { messagesFor, type Language } from "../i18n/language.ts";
import { renderBrief } from "../report/brief.ts";
import { preflightNextSteps, runModeSection } from "../report/run-mode.ts";
import { cacheDir, createCache, type Cache, type ClassificationCache } from "../store/cache.ts";
import { resolveConfig, resolveRepo, resolveRunAgent, runBriefWithAgent, type Command } from "./command.ts";

export interface PreflightOptions {
  repo: RepoRef;
  /** Ref to diff against; defaults to the default branch of origin. */
  base?: string;
  /** Start of the history window. */
  since: Date;
  now: Date;
  prior: PriorOptions;
  graveThemes?: readonly string[];
  language: Language;
}

export interface PreflightDeps {
  git: Git;
  cwd: string;
  cache: Pick<Cache, "loadPullRequests" | "loadClassifications" | "loadRuleClassifications" | "saveRuleClassifications" | "appendPreflightRun">;
}

export const FALLBACK_BASE = "origin/main";

async function defaultBase(git: Git, root: string): Promise<string> {
  try {
    return (await git(["symbolic-ref", "--short", "refs/remotes/origin/HEAD"], root)) || FALLBACK_BASE;
  } catch {
    return FALLBACK_BASE;
  }
}

function lines(output: string): string[] {
  return output.split("\n").map((line) => line.trim()).filter(Boolean);
}

/** Committed, staged, unstaged and untracked files since the merge-base, relative to the repo root. */
async function touchedFiles(git: Git, root: string, mergeBase: string): Promise<string[]> {
  const changed = lines(await git(["-c", "core.quotePath=false", "diff", "--name-only", mergeBase], root));
  const untracked = lines(await git(["-c", "core.quotePath=false", "ls-files", "--others", "--exclude-standard"], root));
  return [...new Set([...changed, ...untracked])].sort();
}

function historyThreads(since: Date, prs: readonly PullRequest[], classifications: ClassificationCache) {
  const start = since.toISOString();
  const inWindow = prs.filter((pr) => (pr.mergedAt ?? pr.createdAt) >= start);
  const threads: PreflightThread[] = [];
  for (const pr of inWindow) {
    for (const thread of pr.threads) {
      const opening = thread.comments[0];
      if (!opening) continue;
      const cached = classifications[thread.id];
      const theme = cached?.taxonomyVersion === TAXONOMY_VERSION ? cached.theme : null;
      threads.push({ path: thread.path, theme, body: opening.body, createdAt: opening.createdAt });
    }
  }
  return { pullRequests: inWindow.length, threads };
}

/** Active Regras do time with the theme the scan cached; never classifies, so it stays offline and fast. */
async function cachedTeamRules(options: PreflightOptions, deps: PreflightDeps): Promise<ClassifiedTeamRule[]> {
  try {
    const loaded = await loadTeamRules({ repo: options.repo, cwd: deps.cwd }, { git: deps.git, classifier: null, cache: deps.cache, log: () => {}, language: options.language });
    return loaded.available ? loaded.rules.filter((rule) => rule.removedAt === null) : [];
  } catch {
    return [];
  }
}

export async function runPreflight(options: PreflightOptions, deps: PreflightDeps): Promise<PreflightBrief> {
  const repo = formatRepo(options.repo);
  const prs = await deps.cache.loadPullRequests();
  if (prs === null) throw new Error(messagesFor(options.language).preflight.noScanCache(repo));

  const { git } = deps;
  const root = await git(["rev-parse", "--show-toplevel"], deps.cwd);
  const base = options.base ?? (await defaultBase(git, root));
  let mergeBase: string;
  try {
    mergeBase = await git(["merge-base", base, "HEAD"], root);
  } catch {
    throw new Error(messagesFor(options.language).preflight.noMergeBase(base));
  }
  const files = await touchedFiles(git, root, mergeBase);
  const abbrev = await git(["rev-parse", "--abbrev-ref", "HEAD"], root);
  const branch = abbrev && abbrev !== "HEAD" ? abbrev : null;
  const headSha = await git(["rev-parse", "HEAD"], root);

  const history = historyThreads(options.since, prs, await deps.cache.loadClassifications());
  const teamRules = await cachedTeamRules(options, deps);
  const predictions = predictReview(history.threads, files, options.prior, options.graveThemes, teamRules);

  const byPath = rulesByPath(teamRules, files, predictions.map((prediction) => prediction.theme));

  await deps.cache.appendPreflightRun({
    at: options.now.toISOString(),
    branch,
    headSha,
    base,
    themes: [...new Set(predictions.map((prediction) => prediction.theme))],
    predictions: predictions.map(({ theme, prefix }) => ({ theme, prefix })),
  });

  return {
    repo,
    branch,
    headSha,
    base,
    mergeBase,
    since: options.since.toISOString(),
    until: options.now.toISOString(),
    history: {
      pullRequests: history.pullRequests,
      threads: history.threads.length,
      classified: history.threads.filter((thread) => thread.theme !== null).length,
    },
    cut: { minLift: options.prior.minLift, minSupport: options.prior.minThemeThreads, minPrefixThreads: options.prior.minPrefixThreads },
    files,
    teamRules: { total: teamRules.length, classified: teamRules.filter((rule) => rule.classified).length },
    predictions,
    ...byPath,
  };
}

export const preflightCommand: Command = {
  name: "preflight",
  async run(args, context) {
    const run = parseRunFlag(args, context.language);
    const { values } = parseArgs({
      args: run.args,
      options: {
        repo: { type: "string" },
        base: { type: "string" },
        window: { type: "string" },
        json: { type: "boolean", default: false },
      },
    });

    if (run.run !== undefined && values.json) throw new Error(messagesFor(context.language).run.notWithJson);

    const now = context.now();
    const config = await resolveConfig(context);
    const since = parseSince(values.window ?? config.preflight.window, now, "--window");
    const repo = await resolveRepo(values.repo, context);

    const brief = await runPreflight(
      {
        repo,
        base: values.base,
        since,
        now,
        prior: { ...DEFAULT_PRIOR_OPTIONS, minLift: config.preflight.minLift, minThemeThreads: config.preflight.minSupport },
        graveThemes: config.graveThemes,
        language: context.language,
      },
      { git: context.git, cwd: context.cwd, cache: createCache(cacheDir(repo, context.env)) },
    );
    if (values.json) {
      context.stdout(`${JSON.stringify(brief, null, 2)}\n`);
      return;
    }
    const markdown = renderBrief(brief, context.language);
    const agent = resolveRunAgent(run.run, config);
    if (agent === undefined || brief.predictions.length === 0) {
      context.stdout(markdown);
      return;
    }
    return runBriefWithAgent(agent, markdown + runModeSection("preflight", context.language), preflightNextSteps(context.language), context);
  },
};

import { holdsHome, hooksDir, runAgent, snapshotWorktree, streamCommand, type RunAgent, type StreamCommand } from "../agent/run.ts";
import { touchedSensitivePaths } from "../domain/sensitive-paths.ts";
import { sensitivePathsWarning } from "../report/run-mode.ts";
import type { Classifier } from "../classify/classifier.ts";
import {
  CLASSIFIER_AUTHS,
  CLASSIFIER_PROVIDERS,
  createClassifier,
  createRuleClassifier,
  isClassifierAuth,
  isClassifierProvider,
  type ClassifierAuth,
  type ClassifierProvider,
} from "../classify/factory.ts";
import type { RuleClassifier } from "../classify/rules.ts";
import { loadConfig, type ApontiqConfig } from "../config.ts";
import { currentBranch, git, repoRoot, type Git } from "../git.ts";
import { createGraphQL, resolveGitHubToken, type GraphQL } from "../github/graphql.ts";
import { createRest, type Rest } from "../github/rest.ts";
import { findOpenPullRequestForBranch } from "../github/pull-requests.ts";
import { parseRepoSlug, repoFromGitRemote } from "../github/repo.ts";
import type { RepoRef } from "../domain/types.ts";
import type { Messages } from "../i18n/en.ts";
import { messagesFor, resolveLanguage, type Language } from "../i18n/language.ts";
import { LocalizedError } from "../i18n/localized-error.ts";

/** Process-level effects a command may use. Tests swap any of them. */
export interface CommandContext {
  cwd: string;
  env: NodeJS.ProcessEnv;
  /** Resolved once from the environment at startup (ADR-0011). */
  language: Language;
  now: () => Date;
  stdout: (text: string) => void;
  /** Progress and warnings, on stderr. */
  log: (line: string) => void;
  git: Git;
  /** Lazy: commands that never touch GitHub never look up a token. */
  graphql: () => Promise<GraphQL>;
  /** Lazy, like `graphql`; for what GraphQL cannot do (commit statuses). */
  rest: () => Promise<Rest>;
  /** Runs the dev's agent for `--run`, output on the terminal. */
  spawnAgent: StreamCommand;
}

/** The summary and the `--help` of each command live in the message tables, under `commands.<name>`. */
export type CommandName = keyof Messages["commands"];

export interface Command {
  name: CommandName;
  /** A number is the process exit code (`--run` passes the agent's through); nothing means 0. */
  run(args: string[], context: CommandContext): Promise<void | number>;
}

export function defaultContext(): CommandContext {
  let graphql: Promise<GraphQL> | undefined;
  let rest: Promise<Rest> | undefined;
  return {
    cwd: process.cwd(),
    env: process.env,
    language: resolveLanguage(process.env),
    now: () => new Date(),
    stdout: (text) => process.stdout.write(text),
    log: (line) => process.stderr.write(`${line}\n`),
    git,
    graphql: () => (graphql ??= resolveGitHubToken().then((token) => createGraphQL(token))),
    rest: () => (rest ??= resolveGitHubToken().then((token) => createRest(token))),
    spawnAgent: streamCommand,
  };
}

export function positiveInt(value: string | undefined, flag: string, fallback: number): number;
export function positiveInt(value: string | undefined, flag: string): number | undefined;
export function positiveInt(value: string | undefined, flag: string, fallback?: number): number | undefined {
  if (value === undefined) return fallback;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1) throw new LocalizedError((messages) => messages.flags.positiveInteger(flag));
  return parsed;
}

export interface ClassifierFlags {
  classifier?: string;
  model?: string;
  "classifier-auth"?: string;
  /** false with `--no-classify`. */
  classify: boolean;
}

/**
 * `--classifier`/`--model`/`--classifier-auth` over `.apontiq.json`; null with
 * `--no-classify`. Provider and auth are validated either way; the credential of
 * `api-key` mode only when a classifier is built.
 */
export function resolveClassifier(flags: ClassifierFlags, config: ApontiqConfig, env: NodeJS.ProcessEnv): Classifier | null {
  const { provider, model, auth } = classifierChoice(flags, config);
  return flags.classify ? createClassifier(provider, model, env, auth) : null;
}

/** Same provider, model and auth as `resolveClassifier`, for mapping Regras do time to themes. */
export function resolveRuleClassifier(flags: ClassifierFlags, config: ApontiqConfig, env: NodeJS.ProcessEnv): RuleClassifier | null {
  const { provider, model, auth } = classifierChoice(flags, config);
  return flags.classify ? createRuleClassifier(provider, model, env, auth) : null;
}

function classifierChoice(flags: ClassifierFlags, config: ApontiqConfig): { provider: ClassifierProvider; model: string | undefined; auth: ClassifierAuth } {
  const provider = flags.classifier ?? config.classifier.provider;
  if (!isClassifierProvider(provider)) throw new LocalizedError((messages) => messages.flags.oneOf("--classifier", CLASSIFIER_PROVIDERS, provider));
  // A model from .apontiq.json belongs to its own provider; drop it when --classifier switches.
  const model = flags.model ?? (provider === config.classifier.provider ? config.classifier.model : undefined);
  const auth = flags["classifier-auth"] ?? config.classifier.auth ?? "subscription";
  if (!isClassifierAuth(auth)) throw new LocalizedError((messages) => messages.flags.oneOf("--classifier-auth", CLASSIFIER_AUTHS, auth));
  return { provider, model, auth };
}

/** `--repo` when given, else the GitHub remote `origin` of the working directory. */
export async function resolveRepo(repoFlag: string | undefined, context: CommandContext): Promise<RepoRef> {
  return repoFlag ? parseRepoSlug(repoFlag) : repoFromGitRemote(context.cwd, context.git);
}

/** `.apontiq.json` of the repository containing the working directory. */
export async function resolveConfig(context: CommandContext): Promise<ApontiqConfig> {
  return loadConfig(await repoRoot(context.git, context.cwd));
}

/**
 * The PR number given as argument, else the open PR of the current branch. `missing`
 * tells how to pass the PR when the branch has none; the default is the argument.
 */
export async function resolvePullRequestNumber(arg: string | undefined, repo: RepoRef, context: CommandContext, missing?: string): Promise<number> {
  const { flags } = messagesFor(context.language);
  if (arg !== undefined) {
    const number = Number(arg.replace(/^#/, ""));
    if (!Number.isInteger(number) || number < 1) throw new Error(flags.invalidPullRequest(arg));
    return number;
  }
  const branch = await currentBranch(context.git, context.cwd);
  const number = await findOpenPullRequestForBranch(await context.graphql(), repo, branch);
  if (number === null) throw new Error(flags.noOpenPullRequest(branch, missing ?? flags.passPullRequest));
  return number;
}

/** `--run <agente>` over `run.agent` of `.apontiq.json`; undefined without `--run`. */
export function resolveRunAgent(flag: RunAgent | true | undefined, config: ApontiqConfig): RunAgent | undefined {
  if (flag === undefined) return undefined;
  return flag === true ? config.run.agent : flag;
}

/**
 * Hands a brief to the dev's agent in the working tree, then prints `nextSteps`
 * for the dev: the agent only edits; commit, push and replies stay with the dev (ADR-0006).
 */
export async function runBriefWithAgent(agent: RunAgent, brief: string, nextSteps: string, context: CommandContext): Promise<number> {
  const t = messagesFor(context.language).run;
  const root = await repoRoot(context.git, context.cwd);
  if (!root) throw new Error(t.notInClone);
  // Both agents read the whole working tree, which here would hold ~/.npmrc and ~/.ssh (ADR-0015).
  if (await holdsHome(root)) throw new Error(t.rootHoldsHome(root));
  context.log(t.running(agent, root));
  const hooks = await hooksDir(context.git, root);
  const before = await snapshotWorktree(context.git, root, hooks);
  const code = await runAgent({ agent, brief, root }, { spawn: context.spawnAgent, env: context.env, language: context.language });
  const touched = touchedSensitivePaths(before, await snapshotWorktree(context.git, root, hooks), hooks);
  if (touched.length > 0) context.log(sensitivePathsWarning(touched, context.language));
  if (code !== 0) {
    context.log(t.agentFailed(agent, code));
    return code;
  }
  context.stdout(nextSteps);
  return 0;
}

import type { Classifier } from "../classify/classifier.ts";
import { createClassifier, isClassifierProvider } from "../classify/factory.ts";
import { loadConfig, type ApontiqConfig } from "../config.ts";
import { currentBranch, git, repoRoot, type Git } from "../git.ts";
import { createGraphQL, resolveGitHubToken, type GraphQL } from "../github/graphql.ts";
import { findOpenPullRequestForBranch } from "../github/pull-requests.ts";
import { parseRepoSlug, repoFromGitRemote } from "../github/repo.ts";
import type { RepoRef } from "../domain/types.ts";

/** Process-level effects a command may use. Tests swap any of them. */
export interface CommandContext {
  cwd: string;
  env: NodeJS.ProcessEnv;
  now: () => Date;
  stdout: (text: string) => void;
  /** Progress and warnings, on stderr. */
  log: (line: string) => void;
  git: Git;
  /** Lazy: commands that never touch GitHub never look up a token. */
  graphql: () => Promise<GraphQL>;
}

export interface Command {
  name: string;
  /** One line for `apontiq --help`. */
  summary: string;
  /** Full text for `apontiq <name> --help`. */
  help: string;
  run(args: string[], context: CommandContext): Promise<void>;
}

export function defaultContext(): CommandContext {
  let graphql: Promise<GraphQL> | undefined;
  return {
    cwd: process.cwd(),
    env: process.env,
    now: () => new Date(),
    stdout: (text) => process.stdout.write(text),
    log: (line) => process.stderr.write(`${line}\n`),
    git,
    graphql: () => (graphql ??= resolveGitHubToken().then((token) => createGraphQL(token))),
  };
}

export function positiveInt(value: string | undefined, flag: string, fallback: number): number;
export function positiveInt(value: string | undefined, flag: string): number | undefined;
export function positiveInt(value: string | undefined, flag: string, fallback?: number): number | undefined {
  if (value === undefined) return fallback;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1) throw new Error(`${flag} precisa ser um inteiro positivo.`);
  return parsed;
}

export interface ClassifierFlags {
  classifier?: string;
  model?: string;
  /** false with `--no-classify`. */
  classify: boolean;
}

/** `--classifier`/`--model` over `.apontiq.json`; null with `--no-classify`. The provider is validated either way. */
export function resolveClassifier(flags: ClassifierFlags, config: ApontiqConfig, env: NodeJS.ProcessEnv): Classifier | null {
  const provider = flags.classifier ?? config.classifier.provider;
  if (!isClassifierProvider(provider)) throw new Error(`--classifier precisa ser claude ou codex, recebi "${provider}".`);
  // A model from .apontiq.json belongs to its own provider; drop it when --classifier switches.
  const model = flags.model ?? (provider === config.classifier.provider ? config.classifier.model : undefined);
  return flags.classify ? createClassifier(provider, model, env) : null;
}

/** `--repo` when given, else the GitHub remote `origin` of the working directory. */
export async function resolveRepo(repoFlag: string | undefined, context: CommandContext): Promise<RepoRef> {
  return repoFlag ? parseRepoSlug(repoFlag) : repoFromGitRemote(context.cwd);
}

/** `.apontiq.json` of the repository containing the working directory. */
export async function resolveConfig(context: CommandContext): Promise<ApontiqConfig> {
  return loadConfig(await repoRoot(context.git, context.cwd));
}

/** The PR number given as argument, else the open PR of the current branch. */
export async function resolvePullRequestNumber(arg: string | undefined, repo: RepoRef, context: CommandContext): Promise<number> {
  if (arg !== undefined) {
    const number = Number(arg.replace(/^#/, ""));
    if (!Number.isInteger(number) || number < 1) throw new Error(`Número de PR inválido: "${arg}".`);
    return number;
  }
  const branch = await currentBranch(context.git, context.cwd);
  const number = await findOpenPullRequestForBranch(await context.graphql(), repo, branch);
  if (number === null) throw new Error(`Nenhum PR aberto para a branch "${branch}". Passe o número do PR.`);
  return number;
}

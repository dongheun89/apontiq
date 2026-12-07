import { classifyRulesWithCache } from "../classify/rules-cached.ts";
import type { RuleClassifier } from "../classify/rules.ts";
import { activeInWindow, extractRules, RULE_LOG_ARGS, type ClassifiedTeamRule } from "../domain/team-rules.ts";
import type { RepoRef } from "../domain/types.ts";
import { repoRoot, type Git } from "../git.ts";
import { formatRepo, parseGitHubRemote } from "../github/repo.ts";
import type { Cache } from "../store/cache.ts";

export type LoadedTeamRules =
  | { available: false; reason: string }
  | { available: true; rules: ClassifiedTeamRule[] };

export interface LoadTeamRulesDeps {
  git: Git;
  classifier: RuleClassifier | null;
  cache: Pick<Cache, "loadRuleClassifications" | "saveRuleClassifications">;
  log: (line: string) => void;
}

function sameRepo(a: RepoRef, b: RepoRef): boolean {
  return a.owner.toLowerCase() === b.owner.toLowerCase() && a.name.toLowerCase() === b.name.toLowerCase();
}

/** The `origin` of the repository containing `cwd`, or null outside a GitHub clone. */
async function localClone(git: Git, cwd: string): Promise<{ root: string; origin: RepoRef } | null> {
  const root = await repoRoot(git, cwd);
  if (!root) return null;
  try {
    const origin = parseGitHubRemote(await git(["remote", "get-url", "origin"], root));
    return origin ? { root, origin } : null;
  } catch {
    return null;
  }
}

/**
 * Regras do time from the git history of the local clone, each mapped to a
 * theme. With `window`, only rules in force at some point of it are sent to
 * the classifier; the rest keeps whatever the cache already knows. Needs `cwd` inside a clone of `repo`; anywhere else it says so.
 */
export async function loadTeamRules(options: { repo: RepoRef; cwd: string; reclassify?: boolean; window?: { since: Date; until: Date } }, deps: LoadTeamRulesDeps): Promise<LoadedTeamRules> {
  const slug = formatRepo(options.repo);
  const clone = await localClone(deps.git, options.cwd);
  if (!clone || !sameRepo(clone.origin, options.repo)) {
    return {
      available: false,
      reason: `As Regras do time vêm do histórico git do CLAUDE.md, do AGENTS.md e das skills: rode o scan dentro de um clone local de ${slug}.`,
    };
  }

  let log: string;
  try {
    log = await deps.git([...RULE_LOG_ARGS], clone.root);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { available: false, reason: `Não consegui ler o histórico git das regras em ${clone.root}: ${message.split("\n")[0]}` };
  }

  const rules = extractRules(log);
  const { window } = options;
  const inWindow = window ? rules.filter((rule) => activeInWindow(rule, window.since, window.until)).length : rules.length;
  deps.log(`Regras do time: ${rules.length} encontradas no histórico de ${slug}${window ? `, ${inWindow} em vigor na janela do scan` : ""}.`);
  return {
    available: true,
    rules: await classifyRulesWithCache(rules, { classifier: deps.classifier, cache: deps.cache, reclassify: options.reclassify ?? false,
      log: deps.log,
      shouldClassify: window ? (rule) => activeInWindow(rule, window.since, window.until) : undefined,
    }),
  };
}

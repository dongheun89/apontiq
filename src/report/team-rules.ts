import { activeInWindow, EFFECT_MIN_THREADS, EFFECT_WINDOW_DAYS, ruleEffect, type ClassifiedTeamRule, type DatedTheme, type RuleEffect } from "../domain/team-rules.ts";
import { OTHER_THEME } from "../domain/taxonomy.ts";
import type { Classification, PullRequest } from "../domain/types.ts";
import type { LoadedTeamRules, TeamRulesUnavailable } from "../rules/load-team-rules.ts";

export interface TeamRuleReport extends ClassifiedTeamRule {
  /** null when the rule has no taxonomy theme to measure. */
  effect: RuleEffect | null;
}

/** A rules file deleted by one commit, with the rules that went with it. */
export interface DeletedRulesFile {
  file: string;
  removedAt: string;
  rules: number;
}

export type TeamRulesSection =
  | TeamRulesUnavailable
  | {
      available: true;
      windowDays: number;
      minThreads: number;
      rules: TeamRuleReport[];
      deletedFiles: DeletedRulesFile[];
      /** Rules in force during the scan window that have no theme yet. */
      unclassifiedInWindow: number;
    };

function deletedFiles(rules: readonly ClassifiedTeamRule[]): DeletedRulesFile[] {
  const groups = new Map<string, DeletedRulesFile>();
  for (const rule of rules) {
    if (!rule.fileDeleted || rule.removedAt === null) continue;
    const key = `${rule.file}\n${rule.removedSha}`;
    const group = groups.get(key) ?? { file: rule.file, removedAt: rule.removedAt, rules: 0 };
    group.rules += 1;
    groups.set(key, group);
  }
  return [...groups.values()].sort((a, b) => a.removedAt.localeCompare(b.removedAt) || a.file.localeCompare(b.file));
}

/** Classified threads of the scan, dated by their opening comment. */
export function datedThemes(prs: readonly PullRequest[], classifications: ReadonlyMap<string, Classification>): DatedTheme[] {
  const dated: DatedTheme[] = [];
  for (const pr of prs) {
    for (const thread of pr.threads) {
      const opening = thread.comments[0];
      const classification = classifications.get(thread.id);
      if (opening && classification) dated.push({ at: opening.createdAt, theme: classification.theme });
    }
  }
  return dated;
}

export function buildTeamRulesSection(
  loaded: LoadedTeamRules,
  input: { since: Date; until: Date; threads: readonly DatedTheme[]; windowDays?: number; minThreads?: number },
): TeamRulesSection {
  if (!loaded.available) return loaded;
  const windowDays = input.windowDays ?? EFFECT_WINDOW_DAYS;
  const minThreads = input.minThreads ?? EFFECT_MIN_THREADS;
  const rules = loaded.rules.map((rule): TeamRuleReport => ({
    ...rule,
    effect:
      rule.theme === null || rule.theme === OTHER_THEME
        ? null
        : ruleEffect({
            theme: rule.theme,
            addedAt: rule.addedAt,
            since: input.since.toISOString(),
            until: input.until.toISOString(),
            threads: input.threads,
            windowDays,
            minThreads,
          }),
  }));
  const unclassifiedInWindow = rules.filter((rule) => !rule.classified && activeInWindow(rule, input.since, input.until)).length;
  return { available: true, windowDays, minThreads, rules, deletedFiles: deletedFiles(rules), unclassifiedInWindow };
}

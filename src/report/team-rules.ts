import { EFFECT_MIN_THREADS, EFFECT_WINDOW_DAYS, ruleEffect, type ClassifiedTeamRule, type DatedTheme, type RuleEffect } from "../domain/team-rules.ts";
import { OTHER_THEME } from "../domain/taxonomy.ts";
import type { Classification, PullRequest } from "../domain/types.ts";
import type { LoadedTeamRules } from "../rules/load-team-rules.ts";

export interface TeamRuleReport extends ClassifiedTeamRule {
  /** null when the rule has no taxonomy theme to measure. */
  effect: RuleEffect | null;
}

export type TeamRulesSection =
  | { available: false; reason: string }
  | { available: true; windowDays: number; minThreads: number; rules: TeamRuleReport[] };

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
  return { available: true, windowDays, minThreads, rules };
}

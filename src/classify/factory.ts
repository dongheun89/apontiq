import type { Classifier } from "./classifier.ts";
import { createClaudeCodeClassifier, createClaudeCodeRuleClassifier } from "./claude-code.ts";
import { createCodexClassifier, createCodexRuleClassifier } from "./codex.ts";
import type { RuleClassifier } from "./rules.ts";

export const CLASSIFIER_PROVIDERS = ["claude", "codex"] as const;
export type ClassifierProvider = (typeof CLASSIFIER_PROVIDERS)[number];

/** Who pays for classification: the subscription login (default) or an API credential in the env (ADR-0010). */
export const CLASSIFIER_AUTHS = ["subscription", "api-key"] as const;
export type ClassifierAuth = (typeof CLASSIFIER_AUTHS)[number];

export const DEFAULT_CLAUDE_MODEL = "sonnet";

export function isClassifierProvider(value: unknown): value is ClassifierProvider {
  return typeof value === "string" && (CLASSIFIER_PROVIDERS as readonly string[]).includes(value);
}

export function isClassifierAuth(value: unknown): value is ClassifierAuth {
  return typeof value === "string" && (CLASSIFIER_AUTHS as readonly string[]).includes(value);
}

/** Builds the classifier for a provider; `model` undefined means the provider's default. */
export function createClassifier(provider: ClassifierProvider, model: string | undefined, env: NodeJS.ProcessEnv, auth: ClassifierAuth = "subscription"): Classifier {
  if (provider === "codex") return createCodexClassifier({ model, env, auth });
  return createClaudeCodeClassifier({ model: model ?? DEFAULT_CLAUDE_MODEL, env, auth });
}

/** The rule classifier of the same provider, model and auth, so rule themes match thread themes. */
export function createRuleClassifier(provider: ClassifierProvider, model: string | undefined, env: NodeJS.ProcessEnv, auth: ClassifierAuth = "subscription"): RuleClassifier {
  if (provider === "codex") return createCodexRuleClassifier({ model, env, auth });
  return createClaudeCodeRuleClassifier({ model: model ?? DEFAULT_CLAUDE_MODEL, env, auth });
}

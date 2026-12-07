import type { Classifier } from "./classifier.ts";
import { createClaudeCodeClassifier } from "./claude-code.ts";
import { createCodexClassifier } from "./codex.ts";

export const CLASSIFIER_PROVIDERS = ["claude", "codex"] as const;
export type ClassifierProvider = (typeof CLASSIFIER_PROVIDERS)[number];

export const DEFAULT_CLAUDE_MODEL = "sonnet";

export function isClassifierProvider(value: unknown): value is ClassifierProvider {
  return typeof value === "string" && (CLASSIFIER_PROVIDERS as readonly string[]).includes(value);
}

/** Builds the classifier for a provider; `model` undefined means the provider's default. */
export function createClassifier(provider: ClassifierProvider, model: string | undefined, env: NodeJS.ProcessEnv): Classifier {
  if (provider === "codex") return createCodexClassifier({ model, env });
  return createClaudeCodeClassifier({ model: model ?? DEFAULT_CLAUDE_MODEL, env });
}

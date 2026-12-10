import { ClassifierError } from "./classifier.ts";
import type { ClassifierAuth } from "./factory.ts";

export type AuthProvider = "claude" | "codex";

/** The classifier's CLI could not authenticate: trying other batches cannot help. */
export class ClassifierAuthError extends ClassifierError {
  override name = "ClassifierAuthError";
}

// What each CLI prints when it has no usable login. Only ever matched against the
// output of a failed call. Sources: strings in the Claude Code 2.1 and Codex 0.174
// binaries, and Claude Code's documented API error types.
const SIGNALS: Record<AuthProvider, readonly RegExp[]> = {
  claude: [/not logged in/i, /please run \/login/i, /invalid api key/i, /authentication_(?:failed|error)/i],
  codex: [
    /not logged in/i,
    /codex login/i,
    /no codex credentials/i,
    /access token could not be refreshed/i,
    /log out and sign in again/i,
    /401 unauthorized/i,
    /missing bearer or basic authentication/i,
    /incorrect api key|invalid api key/i,
  ],
};

/** The first line of `outputs` that carries an authentication signal, or null when none does. */
function authLine(provider: AuthProvider, outputs: readonly (string | undefined)[]): string | null {
  const lines = outputs.flatMap((output) => (output ?? "").split(/\r?\n/));
  return lines.find((line) => SIGNALS[provider].some((signal) => signal.test(line))) ?? null;
}

/**
 * The error for a call that failed on authentication, quoting the CLI's own line as
 * the cause, as it came, and the next step; null when the output carries no
 * authentication signal.
 */
export function authFailure(provider: AuthProvider, auth: ClassifierAuth, ...outputs: (string | undefined)[]): ClassifierAuthError | null {
  const found = authLine(provider, outputs);
  if (found === null) return null;
  const tool = provider === "claude" ? "claude -p" : "codex exec";
  const line = found.trim().slice(0, 300);
  return new ClassifierAuthError(({ classifier }) => classifier.signInFailed(tool, auth, line, classifier.signInNextStep[provider][auth]));
}

/** The error for `api-key` mode with nothing in the env to authenticate with, raised before any call. */
export function missingApiCredential(provider: AuthProvider): ClassifierAuthError {
  return new ClassifierAuthError(({ classifier }) => classifier.missingCredential[provider]);
}

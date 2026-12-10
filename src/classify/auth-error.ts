import { ClassifierError } from "./classifier.ts";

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

const NEXT_STEP: Record<AuthProvider, string> = {
  claude: "Rode `claude` para entrar com a sua assinatura, ou use `--no-classify` para seguir só com o fechamento mecânico.",
  codex: "Rode `codex login` para entrar com a sua conta do ChatGPT, ou use `--no-classify` para seguir só com o fechamento mecânico.",
};

/**
 * The pt-BR error for a call that failed on authentication, quoting the CLI's own
 * line as the cause; null when the output carries no authentication signal.
 */
export function authFailure(provider: AuthProvider, ...outputs: (string | undefined)[]): ClassifierAuthError | null {
  const line = authLine(provider, outputs);
  if (line === null) return null;
  const tool = provider === "claude" ? "claude -p" : "codex exec";
  return new ClassifierAuthError(`O classificador não conseguiu entrar: ${tool} sem login válido (${line.trim().slice(0, 300)}). ${NEXT_STEP[provider]}`);
}

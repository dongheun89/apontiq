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

const GIVE_UP = "ou use `--no-classify` para seguir só com o fechamento mecânico.";

const NEXT_STEP: Record<AuthProvider, Record<ClassifierAuth, string>> = {
  claude: {
    subscription: `Rode \`claude\` para entrar com a sua assinatura, ${GIVE_UP}`,
    "api-key": `Confira a \`ANTHROPIC_API_KEY\` (ou as credenciais da nuvem), ${GIVE_UP}`,
  },
  codex: {
    subscription: `Rode \`codex login\` para entrar com a sua conta do ChatGPT, ${GIVE_UP}`,
    "api-key": `Confira a \`CODEX_API_KEY\` ou a \`OPENAI_API_KEY\`, ${GIVE_UP}`,
  },
};

/**
 * The pt-BR error for a call that failed on authentication, quoting the CLI's own
 * line as the cause; null when the output carries no authentication signal.
 */
export function authFailure(provider: AuthProvider, auth: ClassifierAuth, ...outputs: (string | undefined)[]): ClassifierAuthError | null {
  const line = authLine(provider, outputs);
  if (line === null) return null;
  const tool = provider === "claude" ? "claude -p" : "codex exec";
  const cause = auth === "api-key" ? "recusou a credencial do ambiente" : "sem login válido";
  return new ClassifierAuthError(`O classificador não conseguiu entrar: ${tool} ${cause} (${line.trim().slice(0, 300)}). ${NEXT_STEP[provider][auth]}`);
}

const CREDENTIAL_TO_SET: Record<AuthProvider, string> = {
  claude: "defina a `ANTHROPIC_API_KEY` (ou `CLAUDE_CODE_USE_BEDROCK`, `CLAUDE_CODE_USE_VERTEX` ou `CLAUDE_CODE_USE_FOUNDRY` com as credenciais da nuvem)",
  codex: "defina a `CODEX_API_KEY` ou a `OPENAI_API_KEY`",
};

/** The pt-BR error for `api-key` mode with nothing in the env to authenticate with, raised before any call. */
export function missingApiCredential(provider: AuthProvider): ClassifierAuthError {
  return new ClassifierAuthError(
    `A classificação por chave de API não achou credencial no ambiente: ${CREDENTIAL_TO_SET[provider]}, ou use \`--classifier-auth subscription\` para classificar pela assinatura.`,
  );
}

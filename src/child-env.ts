// A comment can steer the model or agent (prompt injection); with a GitHub token in
// its environment it could reach the repository. The subscription login stays.
const GITHUB_TOKENS = ["GH_TOKEN", "GITHUB_TOKEN", "GH_ENTERPRISE_TOKEN", "GITHUB_ENTERPRISE_TOKEN"];

/** The CLIs that run as children: the classifiers and the `--run` agents. */
export type ModelCli = "claude" | "codex";

// Claude Code authenticates with these ahead of the subscription login (its documented
// authentication precedence): a cloud provider switch, then ANTHROPIC_AUTH_TOKEN, then
// ANTHROPIC_API_KEY. `codex exec` authenticates only with CODEX_API_KEY, not OPENAI_API_KEY,
// so in api-key mode the codex classifier hands OPENAI_API_KEY over under the other name.
const CLAUDE_CLOUD_SWITCHES = ["CLAUDE_CODE_USE_BEDROCK", "CLAUDE_CODE_USE_MANTLE", "CLAUDE_CODE_USE_VERTEX", "CLAUDE_CODE_USE_FOUNDRY"];
const KEYS: Record<ModelCli, readonly string[]> = {
  claude: ["ANTHROPIC_AUTH_TOKEN", "ANTHROPIC_API_KEY"],
  codex: ["CODEX_API_KEY", "OPENAI_API_KEY"],
};

/**
 * What each CLI would bill to an API or cloud account instead of the subscription:
 * the keys and switches above, plus the credentials, region and project that Claude
 * Code's Bedrock, Vertex and Foundry pages document (ADR-0010).
 */
export const API_CREDENTIALS: Record<ModelCli, readonly string[]> = {
  claude: [
    ...KEYS.claude,
    ...CLAUDE_CLOUD_SWITCHES,
    "AWS_BEARER_TOKEN_BEDROCK",
    "AWS_ACCESS_KEY_ID",
    "AWS_SECRET_ACCESS_KEY",
    "AWS_SESSION_TOKEN",
    "AWS_PROFILE",
    "AWS_REGION",
    "AWS_DEFAULT_REGION",
    "ANTHROPIC_VERTEX_PROJECT_ID",
    "CLOUD_ML_REGION",
    "GOOGLE_APPLICATION_CREDENTIALS",
    "ANTHROPIC_FOUNDRY_API_KEY",
    "ANTHROPIC_FOUNDRY_AUTH_TOKEN",
    "ANTHROPIC_FOUNDRY_RESOURCE",
  ],
  codex: KEYS.codex,
};

/**
 * The environment for a `claude`/`codex` child: a copy of `env` without the GitHub
 * tokens and without the API credentials of both CLIs, except those of `keep`, the
 * provider of a classifier the user put in `api-key` mode. The `--run` agent never
 * passes `keep`.
 */
export function childEnv(env: NodeJS.ProcessEnv, keep?: ModelCli): NodeJS.ProcessEnv {
  const copy = { ...env };
  const credentials = (Object.keys(API_CREDENTIALS) as ModelCli[]).filter((cli) => cli !== keep).flatMap((cli) => API_CREDENTIALS[cli]);
  for (const key of [...GITHUB_TOKENS, ...credentials]) delete copy[key];
  return copy;
}

/** Whether `env` gives `cli` something to authenticate with in place of the subscription login. */
export function hasApiCredential(env: NodeJS.ProcessEnv, cli: ModelCli): boolean {
  return KEYS[cli].some((key) => (env[key]?.trim() ?? "") !== "") || (cli === "claude" && activeCloudSwitch(env) !== undefined);
}

/** The Claude Code cloud switch turned on in `env`, if any: it takes precedence over every key. */
export function activeCloudSwitch(env: NodeJS.ProcessEnv): string | undefined {
  return CLAUDE_CLOUD_SWITCHES.find((key) => {
    const value = env[key]?.trim() ?? "";
    return value !== "" && !/^(0|false|no|off)$/i.test(value);
  });
}

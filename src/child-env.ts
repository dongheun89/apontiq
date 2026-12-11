// A comment can steer the model or agent (prompt injection); with a GitHub token in
// its environment it could reach the repository. The subscription login stays.
export const GITHUB_TOKENS = ["GH_TOKEN", "GITHUB_TOKEN", "GH_ENTERPRISE_TOKEN", "GITHUB_ENTERPRISE_TOKEN"];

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
 * The environment for a classifier: a copy of `env` without the GitHub tokens and
 * without the API credentials of both CLIs, except those of `keep`, the provider
 * the user put in `api-key` mode. The `--run` agent gets `agentEnv` instead.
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

// What the `--run` agent keeps (ADR-0013): the system, the terminal, the corporate
// network and the telemetry opt-outs, plus the config dir of its own CLI. Codex runs
// commands that read their environment, so its login stays in CODEX_HOME and never
// comes from a token here; Claude Code has no terminal and keeps CLAUDE_CODE_OAUTH_TOKEN.
// A trailing `*` keeps every name with that prefix.
const RUN_ENV_SHARED = [
  "PATH", "HOME", "USER", "LOGNAME", "SHELL", "TMPDIR", "TMP", "TEMP",
  "TERM", "COLORTERM", "NO_COLOR", "FORCE_COLOR", "TZ", "LANG", "LC_*",
  "XDG_CONFIG_HOME", "XDG_DATA_HOME", "XDG_CACHE_HOME", "XDG_STATE_HOME", "XDG_RUNTIME_DIR",
  "HTTP_PROXY", "HTTPS_PROXY", "NO_PROXY", "NODE_EXTRA_CA_CERTS", "SSL_CERT_FILE", "SSL_CERT_DIR",
  "DO_NOT_TRACK",
  "SYSTEMROOT", "APPDATA", "LOCALAPPDATA", "USERPROFILE", "COMSPEC", "PATHEXT",
];

export const RUN_AGENT_ENV: Record<ModelCli, readonly string[]> = {
  claude: [
    ...RUN_ENV_SHARED,
    "CLAUDE_CONFIG_DIR",
    "CLAUDE_CODE_OAUTH_TOKEN",
    "CLAUDE_CODE_CERT_STORE",
    "CLAUDE_CODE_CLIENT_CERT",
    "CLAUDE_CODE_CLIENT_KEY",
    "CLAUDE_CODE_CLIENT_KEY_PASSPHRASE",
    "DISABLE_TELEMETRY",
    "DISABLE_ERROR_REPORTING",
    "CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC",
  ],
  codex: [...RUN_ENV_SHARED, "CODEX_HOME", "CODEX_CA_CERTIFICATE", "ALL_PROXY"],
};

const NEVER_TO_AGENT = new Set([...GITHUB_TOKENS, ...API_CREDENTIALS.claude, ...API_CREDENTIALS.codex]);

/**
 * The environment for the `--run` agent: only the names of `allow`, in any case
 * (Windows keeps `Path` and `SystemRoot`; proxies also come in lowercase), and never
 * a GitHub token or an API credential, even when `allow` names one.
 */
export function agentEnv(env: NodeJS.ProcessEnv, agent: ModelCli, allow: readonly string[] = RUN_AGENT_ENV[agent]): NodeJS.ProcessEnv {
  const kept: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(env)) {
    const name = key.toUpperCase();
    if (NEVER_TO_AGENT.has(name)) continue;
    if (allow.some((entry) => (entry.endsWith("*") ? name.startsWith(entry.slice(0, -1)) : name === entry))) kept[key] = value;
  }
  return kept;
}

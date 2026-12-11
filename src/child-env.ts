import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

// A comment can steer the model or agent (prompt injection); with a GitHub token in
// its environment it could reach the repository. The subscription login stays.
export const GITHUB_TOKENS = ["GH_TOKEN", "GITHUB_TOKEN", "GH_ENTERPRISE_TOKEN", "GITHUB_ENTERPRISE_TOKEN"];

/** The CLIs that run as children: the classifiers and the `--run` agents. */
export type ModelCli = "claude" | "codex";

// Claude Code authenticates with these ahead of the subscription login (its documented
// authentication precedence): a cloud provider switch, then ANTHROPIC_AUTH_TOKEN, then
// ANTHROPIC_API_KEY, then an Anthropic profile named in ANTHROPIC_PROFILE or the two
// federation variables together. Codex picks workload identity ahead of its keys and of
// the saved login as soon as either of its variables is set, but signs in only with both.
// `codex exec` authenticates only with CODEX_API_KEY, not OPENAI_API_KEY, so in api-key
// mode the codex classifier hands OPENAI_API_KEY over under the other name.
/**
 * In the routing order that Claude Code's provider pages give: Bedrock and Foundry
 * ahead of Claude Platform on AWS, ahead of Claude Models on Google Cloud, ahead of Vertex.
 */
const CLAUDE_CLOUD_SWITCHES = [
  "CLAUDE_CODE_USE_BEDROCK",
  "CLAUDE_CODE_USE_MANTLE",
  "CLAUDE_CODE_USE_FOUNDRY",
  "CLAUDE_CODE_USE_ANTHROPIC_AWS",
  "CLAUDE_CODE_USE_ANTHROPIC_GOOGLE_CLOUD",
  "CLAUDE_CODE_USE_VERTEX",
];
/** Each group signs the CLI in on its own when every name in it is set. */
const SIGN_INS: Record<ModelCli, readonly (readonly string[])[]> = {
  claude: [["ANTHROPIC_AUTH_TOKEN"], ["ANTHROPIC_API_KEY"], ["ANTHROPIC_PROFILE"], ["ANTHROPIC_FEDERATION_RULE_ID", "ANTHROPIC_ORGANIZATION_ID"]],
  codex: [["CODEX_API_KEY"], ["OPENAI_API_KEY"], ["OPENAI_FEDERATION_RULE_ID", "OPENAI_IDENTITY_TOKEN_FILE"]],
};

/**
 * What each CLI would bill to an API or cloud account instead of the subscription:
 * the sign-ins and switches above, plus the credentials, region, project and workspace
 * that Claude Code's Bedrock, Vertex, Foundry, Claude Platform on AWS and Claude Models
 * on Google Cloud (Anthropic managed) pages document (ADR-0010), and the rest of the
 * Anthropic profile and federation setup from the WIF reference that Claude Code's
 * authentication page points to: the profiles' directory, the identity token, the
 * service account and the workspace.
 */
export const API_CREDENTIALS: Record<ModelCli, readonly string[]> = {
  claude: [
    ...SIGN_INS.claude.flat(),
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
    "ANTHROPIC_AWS_API_KEY",
    "ANTHROPIC_AWS_WORKSPACE_ID",
    "ANTHROPIC_GOOGLE_CLOUD_PROJECT",
    "GOOGLE_CLOUD_PROJECT",
    "ANTHROPIC_GOOGLE_CLOUD_WORKSPACE_ID",
    "ANTHROPIC_GOOGLE_CLOUD_LOCATION",
    "ANTHROPIC_CONFIG_DIR",
    "ANTHROPIC_IDENTITY_TOKEN_FILE",
    "ANTHROPIC_IDENTITY_TOKEN",
    "ANTHROPIC_SERVICE_ACCOUNT_ID",
    "ANTHROPIC_WORKSPACE_ID",
  ],
  codex: SIGN_INS.codex.flat(),
};

// The subscription login each CLI takes from the environment. Claude Code ranks
// CLAUDE_CODE_OAUTH_TOKEN above a profile or federation, and Codex documents no order
// between CODEX_ACCESS_TOKEN and its key, so api-key mode drops its provider's token.
const SUBSCRIPTION_TOKENS: Record<ModelCli, string> = { claude: "CLAUDE_CODE_OAUTH_TOKEN", codex: "CODEX_ACCESS_TOKEN" };

/**
 * The environment for a classifier: a copy of `env` without the GitHub tokens and
 * without the API credentials of both CLIs, except those of `keep`, the provider
 * the user put in `api-key` mode, which loses its subscription token. Names match in
 * any case, as Windows reads `gh_token` as GH_TOKEN. Unless that
 * provider is claude, `anthropicConfigDir` becomes Claude Code's profiles folder.
 * The `--run` agent gets `agentEnv`.
 */
export function childEnv(env: NodeJS.ProcessEnv, keep?: ModelCli, anthropicConfigDir?: string): NodeJS.ProcessEnv {
  const copy = { ...env };
  const credentials = (Object.keys(API_CREDENTIALS) as ModelCli[]).filter((cli) => cli !== keep).flatMap((cli) => API_CREDENTIALS[cli]);
  const drop = new Set([...GITHUB_TOKENS, ...credentials, ...(keep ? [SUBSCRIPTION_TOKENS[keep]] : [])]);
  for (const key of Object.keys(copy)) if (drop.has(key.toUpperCase())) delete copy[key];
  if (keep !== "claude" && anthropicConfigDir !== undefined) copy.ANTHROPIC_CONFIG_DIR = anthropicConfigDir;
  return copy;
}

/**
 * Runs `fn` with an empty folder made for it, removed afterwards: Claude Code's profiles
 * folder on the subscription. An active federation profile in the default folder
 * (`~/.config/anthropic`) ranks above the subscription login, so dropping
 * ANTHROPIC_CONFIG_DIR is not enough. `mkdtemp` picks a random name and creates the
 * folder for the current user only, so nobody can plant a profile there first.
 */
export async function withEmptyProfilesDir<T>(fn: (dir: string) => Promise<T>): Promise<T> {
  const dir = await mkdtemp(join(tmpdir(), "apontiq-anthropic-"));
  try {
    return await fn(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** Whether `env` gives `cli` something to authenticate with in place of the subscription login. */
export function hasApiCredential(env: NodeJS.ProcessEnv, cli: ModelCli): boolean {
  const isSet = (key: string) => (env[key]?.trim() ?? "") !== "";
  return SIGN_INS[cli].some((group) => group.every(isSet)) || (cli === "claude" && activeCloudSwitch(env) !== undefined);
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
 * a GitHub token or an API credential, even when `allow` names one. The claude agent
 * gets `anthropicConfigDir` as its profiles folder.
 */
export function agentEnv(
  env: NodeJS.ProcessEnv,
  agent: ModelCli,
  { allow = RUN_AGENT_ENV[agent], anthropicConfigDir }: { allow?: readonly string[]; anthropicConfigDir?: string } = {},
): NodeJS.ProcessEnv {
  const kept: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(env)) {
    const name = key.toUpperCase();
    if (NEVER_TO_AGENT.has(name)) continue;
    if (allow.some((entry) => (entry.endsWith("*") ? name.startsWith(entry.slice(0, -1)) : name === entry))) kept[key] = value;
  }
  if (agent === "claude" && anthropicConfigDir !== undefined) kept.ANTHROPIC_CONFIG_DIR = anthropicConfigDir;
  return kept;
}

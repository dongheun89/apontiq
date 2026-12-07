// A comment can steer the model or agent (prompt injection); with a GitHub token in
// its environment it could reach the repository. The subscription login stays.
const GITHUB_TOKENS = ["GH_TOKEN", "GITHUB_TOKEN", "GH_ENTERPRISE_TOKEN", "GITHUB_ENTERPRISE_TOKEN"];

/**
 * The environment for a `claude`/`codex` child: a copy of `env` without the GitHub
 * tokens and without `apiKeys`, which take precedence over the subscription login
 * and would bill API credits instead.
 */
export function childEnv(env: NodeJS.ProcessEnv, apiKeys: readonly string[]): NodeJS.ProcessEnv {
  const copy = { ...env };
  for (const key of [...GITHUB_TOKENS, ...apiKeys]) delete copy[key];
  return copy;
}

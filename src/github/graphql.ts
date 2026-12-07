import { execFile } from "node:child_process";
import { promisify } from "node:util";

export type GraphQL = <T>(query: string, variables: Record<string, unknown>) => Promise<T>;

export class GitHubError extends Error {
  override name = "GitHubError";
  /** HTTP status, when the error comes from a REST response. */
  status?: number;

  constructor(message: string, status?: number) {
    super(message);
    this.status = status;
  }
}

const execFileAsync = promisify(execFile);

/** GH_TOKEN or GITHUB_TOKEN, else the token of the `gh` CLI login. */
export async function resolveGitHubToken(
  env: NodeJS.ProcessEnv = process.env,
  ghToken: () => Promise<string> = async () => (await execFileAsync("gh", ["auth", "token"])).stdout,
): Promise<string> {
  const fromEnv = env.GH_TOKEN || env.GITHUB_TOKEN;
  if (fromEnv) return fromEnv;
  try {
    const token = (await ghToken()).trim();
    if (token) return token;
  } catch {
    // falls through to the error below
  }
  throw new GitHubError("Sem token do GitHub. Defina GH_TOKEN ou rode `gh auth login`.");
}

interface GraphQLResponse<T> {
  data?: T;
  errors?: Array<{ message: string; type?: string }>;
}

const RETRYABLE_STATUS = new Set([502, 503, 504]);
const MAX_ATTEMPTS = 4;

export function createGraphQL(
  token: string,
  options: { fetch?: typeof fetch; sleep?: (ms: number) => Promise<void>; endpoint?: string } = {},
): GraphQL {
  const doFetch = options.fetch ?? fetch;
  const sleep = options.sleep ?? ((ms: number) => new Promise((resolve) => setTimeout(resolve, ms)));
  const endpoint = options.endpoint ?? "https://api.github.com/graphql";

  return async function graphql<T>(query: string, variables: Record<string, unknown>): Promise<T> {
    let lastError: Error | undefined;
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
      let response: Response;
      try {
        response = await doFetch(endpoint, {
          method: "POST",
          headers: {
            authorization: `bearer ${token}`,
            "content-type": "application/json",
            "user-agent": "apontiq-cli",
          },
          body: JSON.stringify({ query, variables }),
        });
      } catch (error) {
        lastError = error instanceof Error ? error : new Error(String(error));
        await sleep(attempt * 2000);
        continue;
      }

      const retryAfter = Number(response.headers.get("retry-after"));
      if (RETRYABLE_STATUS.has(response.status) || (response.status === 403 && retryAfter > 0)) {
        lastError = new GitHubError(`GitHub respondeu ${response.status}`);
        await sleep(retryAfter > 0 ? retryAfter * 1000 : attempt * 2000);
        continue;
      }
      if (response.status === 401) throw new GitHubError("Token do GitHub inválido ou expirado (401).");
      if (!response.ok) throw new GitHubError(`GitHub respondeu ${response.status}: ${await response.text()}`);

      const payload = (await response.json()) as GraphQLResponse<T>;
      if (payload.errors?.length) {
        throw new GitHubError(payload.errors.map((error) => error.message).join("; "));
      }
      if (!payload.data) throw new GitHubError("Resposta do GitHub sem dados.");
      return payload.data;
    }
    throw lastError ?? new GitHubError("Falha ao consultar o GitHub.");
  };
}

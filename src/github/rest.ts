import { GitHubError, primaryRateLimit, secondaryRateLimit, secondaryRateLimitByMessage } from "./graphql.ts";

/** One REST call; resolves with the parsed JSON body. Only what the CLI needs, GraphQL has no equivalent. */
export type Rest = <T>(method: "GET" | "POST", path: string, body?: unknown) => Promise<T>;

const MAX_ATTEMPTS = 4;

export function createRest(
  token: string,
  options: { fetch?: typeof fetch; sleep?: (ms: number) => Promise<void>; baseUrl?: string } = {},
): Rest {
  const doFetch = options.fetch ?? fetch;
  const sleep = options.sleep ?? ((ms: number) => new Promise((resolve) => setTimeout(resolve, ms)));
  const baseUrl = options.baseUrl ?? "https://api.github.com";

  return async function rest<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
    let lastError: Error | undefined;
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
      let response: Response;
      try {
        response = await doFetch(`${baseUrl}${path}`, {
          method,
          headers: {
            authorization: `bearer ${token}`,
            accept: "application/vnd.github+json",
            "content-type": "application/json",
            "user-agent": "apontiq-cli",
          },
          body: body === undefined ? undefined : JSON.stringify(body),
        });
      } catch (error) {
        lastError = error instanceof Error ? error : new Error(String(error));
        await sleep(attempt * 2000);
        continue;
      }

      if (response.status >= 500) {
        lastError = new GitHubError((messages) => messages.github.answered(response.status));
        await sleep(attempt * 2000);
        continue;
      }
      const limited = primaryRateLimit(response) ?? secondaryRateLimit(response);
      if (limited) throw limited;
      if (response.status === 401) throw new GitHubError((messages) => messages.github.invalidToken);
      if (!response.ok) {
        const text = await response.text();
        throw secondaryRateLimitByMessage(response, text) ?? new GitHubError((messages) => messages.github.answeredWith(response.status, text), response.status);
      }
      return (await response.json()) as T;
    }
    throw lastError ?? new GitHubError((messages) => messages.github.failed);
  };
}

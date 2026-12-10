import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { Messages } from "../i18n/en.ts";
import { LocalizedError, type LocalizedText } from "../i18n/localized-error.ts";

/** One item of a GraphQL response's `errors`. */
export interface GraphQLErrorItem {
  message: string;
  type?: string;
  /** Where in `data` the error happened: field names and list indexes. */
  path?: Array<string | number>;
}

export interface QueryOptions {
  /**
   * Errors that only null a field the caller reads as null. When `data` comes back and
   * every error passes, the query succeeds with that `data`; any other error still fails it.
   */
  tolerate?: (error: GraphQLErrorItem) => boolean;
}

export type GraphQL = <T>(query: string, variables: Record<string, unknown>, options?: QueryOptions) => Promise<T>;

/** A string is GitHub's own text, the same in every language. */
export class GitHubError extends LocalizedError {
  override name = "GitHubError";
  /** HTTP status, when the error comes from a REST response. */
  status?: number;

  constructor(text: LocalizedText | string, status?: number) {
    super(text);
    this.status = status;
  }
}

/** Hour and minute in the machine's time zone, without the day: GitHub's limit window is one hour. */
export function formatResetTime(resetAt: Date | undefined, messages: Messages): string {
  return resetAt ? messages.github.resetsAt(resetAt) : messages.github.resetsWithinAnHour;
}

/** GitHub refused the request for the rate limit, primary (no requests left) or secondary (retry-after). */
export class GitHubRateLimitError extends GitHubError {
  override name = "GitHubRateLimitError";
  /** When GitHub lifts the limit; undefined when the response did not say. */
  resetAt?: Date;

  constructor(resetAt: Date | undefined, status?: number) {
    super((messages) => messages.github.rateLimited(formatResetTime(resetAt, messages)), status);
    this.resetAt = resetAt;
  }
}

/** `retry-after`: seconds from now. */
function retryAfterAt(headers: Headers): Date | undefined {
  const retryAfter = Number(headers.get("retry-after"));
  return retryAfter > 0 ? new Date(Date.now() + retryAfter * 1000) : undefined;
}

/** `x-ratelimit-reset` (epoch seconds, the primary window's), else `retry-after`. */
function resetAtOf(headers: Headers): Date | undefined {
  const reset = Number(headers.get("x-ratelimit-reset"));
  if (reset > 0) return new Date(reset * 1000);
  return retryAfterAt(headers);
}

/** The primary limit: GitHub answers 403 or 429 with no requests left in the window. */
export function primaryRateLimit(response: Response): GitHubRateLimitError | undefined {
  const refused = response.status === 403 || response.status === 429;
  if (!refused || response.headers.get("x-ratelimit-remaining") !== "0") return undefined;
  return new GitHubRateLimitError(resetAtOf(response.headers), response.status);
}

/** The secondary limit: 403 or 429 with `retry-after`. */
export function secondaryRateLimit(response: Response): GitHubRateLimitError | undefined {
  const refused = response.status === 403 || response.status === 429;
  const resetAt = retryAfterAt(response.headers);
  if (!refused || !resetAt) return undefined;
  return new GitHubRateLimitError(resetAt, response.status);
}

/** GitHub's wording for a rate limit, with or without the headers that say so (#173). */
const RATE_LIMIT_MESSAGE = /secondary rate limit|rate limit (?:already )?exceeded/i;

/**
 * The limit GitHub sends with no `retry-after` and requests left in the window: only its
 * message tells it from a 403 for permissions. `x-ratelimit-reset` is the primary window's,
 * not this limit's, so the reset time stays unknown.
 */
export function secondaryRateLimitByMessage(response: Response, body: string): GitHubRateLimitError | undefined {
  const refused = response.status === 403 || response.status === 429;
  if (!refused || !RATE_LIMIT_MESSAGE.test(body)) return undefined;
  return new GitHubRateLimitError(undefined, response.status);
}

/**
 * A GraphQL answer whose errors say the rate limit was hit: `RATE_LIMITED`, or only the
 * message. The reset header counts only when it is the primary window that ran out.
 */
function graphqlRateLimit(errors: readonly GraphQLErrorItem[] | undefined, headers: Headers): GitHubRateLimitError | undefined {
  if (!errors?.some((error) => error.type === "RATE_LIMITED" || RATE_LIMIT_MESSAGE.test(error.message))) return undefined;
  const primaryExhausted = errors.some((error) => error.type === "RATE_LIMITED") || headers.get("x-ratelimit-remaining") === "0";
  return new GitHubRateLimitError(primaryExhausted ? resetAtOf(headers) : undefined);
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
  throw new GitHubError((messages) => messages.github.noToken);
}

interface GraphQLResponse<T> {
  data?: T | null;
  errors?: GraphQLErrorItem[];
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

  return async function graphql<T>(query: string, variables: Record<string, unknown>, queryOptions: QueryOptions = {}): Promise<T> {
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

      const primary = primaryRateLimit(response);
      if (primary) throw primary;
      const secondary = secondaryRateLimit(response);
      if (RETRYABLE_STATUS.has(response.status) || secondary) {
        lastError = secondary ?? new GitHubError((messages) => messages.github.answered(response.status));
        const retryAfter = Number(response.headers.get("retry-after"));
        await sleep(retryAfter > 0 ? retryAfter * 1000 : attempt * 2000);
        continue;
      }
      if (response.status === 401) throw new GitHubError((messages) => messages.github.invalidToken);
      if (!response.ok) {
        const body = await response.text();
        throw secondaryRateLimitByMessage(response, body) ?? new GitHubError((messages) => messages.github.answeredWith(response.status, body));
      }

      const payload = (await response.json()) as GraphQLResponse<T>;
      const limited = graphqlRateLimit(payload.errors, response.headers);
      if (limited) throw limited;
      const { tolerate } = queryOptions;
      const tolerated = payload.data && tolerate && payload.errors?.every(tolerate);
      if (payload.errors?.length && !tolerated) {
        throw new GitHubError(payload.errors.map((error) => error.message).join("; "));
      }
      if (!payload.data) throw new GitHubError((messages) => messages.github.noData);
      return payload.data;
    }
    throw lastError ?? new GitHubError((messages) => messages.github.failed);
  };
}

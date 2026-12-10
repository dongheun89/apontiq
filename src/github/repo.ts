import type { RepoRef } from "../domain/types.ts";
import type { Git } from "../git.ts";
import { LocalizedError } from "../i18n/localized-error.ts";

const SLUG = /^([\w.-]+)\/([\w.-]+)$/;
const REMOTE = /github\.com[:/]([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/;

export function parseRepoSlug(value: string): RepoRef {
  const match = SLUG.exec(value.trim());
  if (!match) throw new LocalizedError((messages) => messages.github.invalidRepo(value));
  if (match.slice(1).some((part) => /^\.+$/.test(part))) throw new LocalizedError((messages) => messages.github.dotsInRepo(value));
  return { owner: match[1]!, name: match[2]! };
}

export function parseGitHubRemote(url: string): RepoRef | null {
  const match = REMOTE.exec(url.trim());
  return match ? { owner: match[1]!, name: match[2]! } : null;
}

export async function repoFromGitRemote(cwd: string, git: Git): Promise<RepoRef> {
  let url: string;
  try {
    url = await git(["remote", "get-url", "origin"], cwd);
  } catch {
    throw new LocalizedError((messages) => messages.github.noOrigin);
  }
  const repo = parseGitHubRemote(url);
  if (!repo) throw new LocalizedError((messages) => messages.github.originNotOnGitHub(url.trim()));
  return repo;
}

export function formatRepo(repo: RepoRef): string {
  return `${repo.owner}/${repo.name}`;
}

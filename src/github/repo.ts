import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { RepoRef } from "../domain/types.ts";

const execFileAsync = promisify(execFile);

const SLUG = /^([\w.-]+)\/([\w.-]+)$/;
const REMOTE = /github\.com[:/]([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/;

export function parseRepoSlug(value: string): RepoRef {
  const match = SLUG.exec(value.trim());
  if (!match) throw new Error(`Repositório inválido: "${value}". Use dono/nome.`);
  if (match.slice(1).some((part) => /^\.+$/.test(part))) throw new Error(`Repositório inválido: "${value}". Dono e nome não podem ser "." ou "..".`);
  return { owner: match[1]!, name: match[2]! };
}

export function parseGitHubRemote(url: string): RepoRef | null {
  const match = REMOTE.exec(url.trim());
  return match ? { owner: match[1]!, name: match[2]! } : null;
}

export async function repoFromGitRemote(cwd: string): Promise<RepoRef> {
  let url: string;
  try {
    url = (await execFileAsync("git", ["remote", "get-url", "origin"], { cwd })).stdout;
  } catch {
    throw new Error("Não achei o remote `origin`. Rode dentro de um repositório do GitHub ou passe --repo dono/nome.");
  }
  const repo = parseGitHubRemote(url);
  if (!repo) throw new Error(`O remote origin não é do GitHub: ${url.trim()}. Passe --repo dono/nome.`);
  return repo;
}

export function formatRepo(repo: RepoRef): string {
  return `${repo.owner}/${repo.name}`;
}

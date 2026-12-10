import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { LocalizedError } from "./i18n/localized-error.ts";

const execFileAsync = promisify(execFile);

/** Runs git in `cwd` and returns trimmed stdout. Commands inject this to stay testable. */
export type Git = (args: string[], cwd: string) => Promise<string>;

export const git: Git = async (args, cwd) => {
  const { stdout } = await execFileAsync("git", args, { cwd, maxBuffer: 64 * 1024 * 1024 });
  return stdout.trim();
};

export async function currentBranch(run: Git, cwd: string): Promise<string> {
  const branch = await run(["rev-parse", "--abbrev-ref", "HEAD"], cwd);
  if (!branch || branch === "HEAD") throw new LocalizedError((messages) => messages.git.detachedHead);
  return branch;
}

/** Top of the working tree, or null outside a git repository. */
export async function repoRoot(run: Git, cwd: string): Promise<string | null> {
  try {
    return await run(["rev-parse", "--show-toplevel"], cwd);
  } catch {
    return null;
  }
}

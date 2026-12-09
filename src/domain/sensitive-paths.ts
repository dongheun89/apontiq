const SENSITIVE_DIRS = [".git/", ".github/", ".husky/", ".claude/", ".codex/"];
/** The sensitive dirs of the working tree, where `git ls-files` can list ignored files; it never lists `.git/`. */
export const WORKTREE_SENSITIVE_DIRS = SENSITIVE_DIRS.filter((dir) => dir !== ".git/");
const SENSITIVE_FILES = new Set(["package.json", "package-lock.json", "npm-shrinkwrap.json", "yarn.lock", "pnpm-lock.yaml", "bun.lock", "bun.lockb"]);

/**
 * Paths where an edit runs code or changes permissions later, on the dev's next
 * commit, push, install or agent session: hooks, CI, agent settings, package scripts.
 */
export function isSensitivePath(path: string): boolean {
  if (SENSITIVE_DIRS.some((dir) => path.startsWith(dir))) return true;
  return SENSITIVE_FILES.has(path.slice(path.lastIndexOf("/") + 1));
}

function unquote(path: string): string {
  return path.length >= 2 && path.startsWith('"') && path.endsWith('"') ? path.slice(1, -1) : path;
}

/** `[path, line]` for each line of `git status --porcelain`; a rename gives both paths. */
export function porcelainPaths(status: string): Array<[string, string]> {
  const result: Array<[string, string]> = [];
  for (const line of status.split("\n")) {
    if (line.length < 4) continue;
    for (const path of line.slice(3).split(" -> ")) result.push([unquote(path), line]);
  }
  return result;
}

/**
 * Sensitive paths whose state differs between two snapshots (path → state), sorted.
 * Every file in `hooksDir` counts, since core.hooksPath can point git at any dir.
 */
export function touchedSensitivePaths(before: ReadonlyMap<string, string>, after: ReadonlyMap<string, string>, hooksDir?: string): string[] {
  const paths = new Set([...before.keys(), ...after.keys()]);
  const sensitive = (path: string) => isSensitivePath(path) || (hooksDir !== undefined && path.startsWith(`${hooksDir}/`));
  return [...paths].filter((path) => sensitive(path) && before.get(path) !== after.get(path)).sort();
}

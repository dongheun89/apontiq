const SENSITIVE_DIRS = [".git/", ".github/", ".husky/", ".claude/", ".codex/"];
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

/** Sensitive paths whose state differs between two snapshots (path → state), sorted. */
export function touchedSensitivePaths(before: ReadonlyMap<string, string>, after: ReadonlyMap<string, string>): string[] {
  const paths = new Set([...before.keys(), ...after.keys()]);
  return [...paths].filter((path) => isSensitivePath(path) && before.get(path) !== after.get(path)).sort();
}

import { spawn as nodeSpawn, type ChildProcess, type SpawnOptions } from "node:child_process";
import { createHash } from "node:crypto";
import { constants } from "node:fs";
import { homedir } from "node:os";
import { access, open, readdir, readlink, realpath, stat } from "node:fs/promises";
import { delimiter, isAbsolute, join, posix, relative, resolve, sep, win32 } from "node:path";
import { agentEnv, withEmptyProfilesDir } from "../child-env.ts";
import { WORKTREE_SENSITIVE_DIRS, isSensitivePath, porcelainPaths } from "../domain/sensitive-paths.ts";
import type { Git } from "../git.ts";
import { messagesFor, type Language } from "../i18n/language.ts";

export const RUN_AGENTS = ["claude", "codex"] as const;
export type RunAgent = (typeof RUN_AGENTS)[number];

export function isRunAgent(value: unknown): value is RunAgent {
  return typeof value === "string" && (RUN_AGENTS as readonly string[]).includes(value);
}

export interface StreamOptions {
  env: NodeJS.ProcessEnv;
  cwd: string;
  /** Spawn `bin` by the real path of the file the PATH gives, symlinks followed. Windows always spawns by the full path. */
  realPath?: boolean;
}

/**
 * Spawns a process from `cwd`, never one found in a PATH entry inside `cwd`, with `input`
 * on stdin and its stdout/stderr on the terminal; resolves to the exit code.
 */
export type StreamCommand = (bin: string, args: string[], input: string, options: StreamOptions) => Promise<number | null>;

/** What `createStreamCommand` takes from the machine. */
export interface SpawnDeps {
  platform: NodeJS.Platform;
  spawn: (file: string, args: readonly string[], options: SpawnOptions) => ChildProcess;
  /** Whether `path` is an existing file; looked up on Windows only. */
  isFile: (path: string) => Promise<boolean>;
  realpath: (path: string) => Promise<string>;
}

export function createStreamCommand(deps: SpawnDeps): StreamCommand {
  return async (bin, args, input, options) => {
    const env = await withoutTreeEntries(options.env, options.cwd, deps);
    // An empty PATH would make spawn search the cwd.
    if (deps.platform !== "win32" && env.PATH === "") throw notFound(bin);
    const command: Command =
      deps.platform === "win32"
        ? await windowsCommand(bin, args, env, options.cwd, deps.isFile)
        : { file: options.realPath ? await realExecutablePath(bin, env) : bin, args, env };
    return new Promise((resolve, reject) => {
      const child = deps.spawn(command.file, command.args, {
        env: command.env,
        cwd: options.cwd,
        stdio: ["pipe", "inherit", "inherit"],
        windowsVerbatimArguments: command.verbatim,
      });
      child.on("error", reject);
      child.on("close", (code) => resolve(code));
      // An agent that exits before reading all of stdin must not crash apontiq with EPIPE.
      child.stdin!.on("error", () => {});
      child.stdin!.end(input);
    });
  };
}

export const streamCommand: StreamCommand = createStreamCommand({
  platform: process.platform,
  spawn: nodeSpawn,
  isFile: async (path) => (await stat(path).catch(() => undefined))?.isFile() ?? false,
  realpath,
});

/**
 * `env` without the PATH entries that are `root` or inside it, by lexical and real path
 * and, on Windows, in any case. An absolute entry can point into the working tree, such
 * as the `node_modules/.bin` that `npm run` adds, and the PR decides what is there.
 */
async function withoutTreeEntries(env: NodeJS.ProcessEnv, root: string, deps: SpawnDeps): Promise<NodeJS.ProcessEnv> {
  const windows = deps.platform === "win32";
  const paths = windows ? win32 : posix;
  const key = windows ? envKey(env, "PATH") : "PATH";
  const value = key === undefined ? undefined : env[key];
  if (key === undefined || value === undefined) return env;
  const forms = async (path: string) => {
    const full = paths.resolve(root, path);
    return [full, await deps.realpath(full).catch(() => full)];
  };
  const roots = await forms(root);
  const separator = windows ? ";" : ":";
  const kept: string[] = [];
  for (const entry of value.split(separator)) {
    const entryForms = await forms(windows ? unquote(entry) : entry);
    if (!entryForms.some((form) => roots.some((dir) => within(paths, dir, form)))) kept.push(entry);
  }
  return { ...env, [key]: kept.join(separator) };
}

/** Whether `path` is `dir` or inside it; win32 compares in any case. */
function within(paths: typeof posix, dir: string, path: string): boolean {
  const inside = paths.relative(dir, path);
  return inside === "" || (inside !== ".." && !inside.startsWith(`..${paths.sep}`) && !paths.isAbsolute(inside));
}

function notFound(bin: string): Error {
  return Object.assign(new Error(`spawn ${bin} ENOENT`), { code: "ENOENT" });
}

// Why Windows cannot start the agent the PATH gives; `runAgent` words it in the CLI language.
const PERCENT_IN_PATH = "APONTIQ_PERCENT_IN_PATH";
const CMD_IN_UNC_ROOT = "APONTIQ_CMD_IN_UNC_ROOT";

function launchError(code: string, path: string): Error {
  return Object.assign(new Error(`${code}: ${path}`), { code, path });
}

interface Command {
  file: string;
  args: readonly string[];
  env: NodeJS.ProcessEnv;
  /** For cmd.exe, which parses its own command line: spawn passes it unquoted. */
  verbatim?: boolean;
}

// What spawn starts on its own, and the batch files that only cmd.exe runs.
const WINDOWS_EXTENSIONS = [".com", ".exe", ".bat", ".cmd"];

/**
 * How Windows starts `bin` from the repository root. spawn and cmd.exe look for a bare
 * name in the current folder before the PATH, so a `claude.exe` or `claude.cmd` the PR
 * put in the root would run. Here `bin` is looked up only in the fully qualified entries
 * of PATH that `withoutTreeEntries` kept, with the PATHEXT extensions above, and started
 * by that path. A `.cmd` or
 * `.bat`, as npm installs the agents, runs through cmd.exe: spawn refuses it with
 * EINVAL. The PATH of the child keeps only those entries, and
 * NoDefaultCurrentDirectoryInExePath keeps cmd.exe and the agent's own lookups, such as
 * the npm shim's `node`, out of the current folder. ENOENT when no entry has `bin`.
 */
async function windowsCommand(bin: string, args: readonly string[], env: NodeJS.ProcessEnv, cwd: string, isFile: SpawnDeps["isFile"]): Promise<Command> {
  const pathKey = envKey(env, "PATH");
  const entries = (pathKey === undefined ? "" : (env[pathKey] ?? "")).split(";").filter((entry) => fullyQualified(unquote(entry)));
  const pathext = envKey(env, "PATHEXT");
  const listed = (pathext === undefined ? "" : (env[pathext] ?? "")).split(";").map((extension) => extension.toLowerCase());
  const extensions = listed.filter((extension) => WINDOWS_EXTENSIONS.includes(extension));
  for (const entry of entries) {
    for (const extension of extensions.length > 0 ? extensions : WINDOWS_EXTENSIONS) {
      const file = win32.join(unquote(entry), `${bin}${extension}`);
      if (!(await isFile(file))) continue;
      const childEnv = { ...env, [pathKey!]: entries.join(";"), NoDefaultCurrentDirectoryInExePath: "1" };
      if (extension === ".com" || extension === ".exe") return { file, args, env: childEnv };
      if (file.includes("%")) throw launchError(PERCENT_IN_PATH, file);
      // cmd.exe cannot start in a UNC folder: it would run the agent in the Windows folder.
      if (/^[\\/]{2}/.test(cwd)) throw launchError(CMD_IN_UNC_ROOT, file);
      // cmd.exe expands `%` even inside quotes, and after a `\"` it reads ^ & | < > ( ) as
      // its own: the args are constants that a test keeps free of those, and the brief goes on stdin.
      const line = [file, ...args].map(quoteWindowsArg).join(" ");
      return { file: comspec(env), args: ["/d", "/s", "/c", `"${line}"`], env: childEnv, verbatim: true };
    }
  }
  throw notFound(bin);
}

/** The key spawn reads for `name` on Windows: the first, in sort order, that matches in any case. */
function envKey(env: NodeJS.ProcessEnv, name: string): string | undefined {
  return Object.keys(env)
    .sort()
    .find((key) => key.toUpperCase() === name);
}

/** A drive and its root (`C:\`) or a UNC path; `\dir` and `C:dir` depend on the current folder. */
function fullyQualified(path: string): boolean {
  return /^([a-z]:[\\/]|[\\/]{2}[^\\/])/i.test(path);
}

function unquote(entry: string): string {
  return entry.replaceAll('"', "");
}

/** One argument of a Windows command line: quoted, with each `"` and the backslashes before it escaped. */
function quoteWindowsArg(arg: string): string {
  return `"${arg.replace(/(\\*)"/g, '$1$1\\"').replace(/(\\*)$/, "$1$1")}"`;
}

/** cmd.exe by its full path, since by name spawn would look for it in the repository root too. */
function comspec(env: NodeJS.ProcessEnv): string {
  const value = (name: string) => {
    const key = envKey(env, name);
    const path = key === undefined ? undefined : env[key];
    return path !== undefined && fullyQualified(path) ? path : undefined;
  };
  return value("COMSPEC") ?? win32.join(value("SYSTEMROOT") ?? "C:\\Windows", "System32", "cmd.exe");
}

/**
 * The real path of the first executable file named `bin` in the absolute entries of
 * the PATH of `env`. The bare name when there is none, so spawn fails with ENOENT.
 */
export async function realExecutablePath(bin: string, env: NodeJS.ProcessEnv): Promise<string> {
  for (const dir of (env.PATH ?? "").split(delimiter)) {
    if (!isAbsolute(dir)) continue;
    try {
      // The dir first: the kernel follows a symlink before the `..` after it, which join would drop.
      const real = await realpath(join(await realpath(dir), bin));
      if (!(await stat(real)).isFile()) continue;
      await access(real, constants.X_OK);
      return real;
    } catch {
      continue;
    }
  }
  return bin;
}

/**
 * The empty and relative entries of a PATH. spawn resolves them from the agent's
 * cwd, the repository root, so they would run a binary the PR put in the tree.
 * Not on Windows, which often ends PATH with `;`: there the agent never gets those
 * entries (`windowsCommand`).
 */
export function relativePathEntries(path: string | undefined, platform: NodeJS.Platform = process.platform): string[] {
  if (platform === "win32" || path === undefined) return [];
  return path.split(delimiter).filter((entry) => !isAbsolute(entry));
}

/** Whether `root` is the home folder or a folder above it, by real paths. */
export async function holdsHome(root: string, home: string = homedir()): Promise<boolean> {
  const real = (path: string) => realpath(path).catch(() => resolve(path));
  const inside = relative(await real(root), await real(home));
  return inside === "" || (inside !== ".." && !inside.startsWith(`..${sep}`) && !isAbsolute(inside));
}

interface Invocation {
  bin: string;
  args: (platform: NodeJS.Platform) => string[];
  realPath: boolean;
}

// The :minimal of macOS reads and writes /tmp and /var/tmp; deny closes them from codex
// 0.156.0 on (ADR-0015). Windows has neither, and its codex rejects a path without a drive.
const CODEX_TEMP_DENIED = ',"/tmp"="deny","/var/tmp"="deny"';

// Editing only, never anything that leaves the machine (ADR-0006). claude: restricted
// mode ignores the dev's and the PR's settings (allow lists, hooks), --strict-mcp-config
// drops MCP servers, and --tools leaves only reading and editing files. codex: no user
// config or execpolicy rules, and a permission profile whose commands read only the
// working tree and the system minimum, never the home, with the network off (ADR-0015).
// --sandbox or sandbox_mode would make codex ignore the profile and read the whole disk.
// approval_policy never: exec refuses every approval anyway, and from codex 0.174.0 on
// warns at startup when the policy asks a person. never only stops the asking: commands
// stay in the profile and a request to leave it is refused. approvals_reviewer
// auto_review would instead let a model approve a command outside the sandbox.
// Spawned by its real path: codex re-runs its own path inside the sandbox, and only that
// path is readable there, not the target of a symlink such as Homebrew's.
const INVOCATIONS: Record<RunAgent, Invocation> = {
  claude: {
    bin: "claude",
    args: () => [
      "-p",
      "--restricted",
      "--strict-mcp-config",
      "--tools", "Read,Edit,Write,Glob,Grep",
      "--permission-mode", "acceptEdits",
    ],
    realPath: false,
  },
  codex: {
    bin: "codex",
    args: (platform) => [
      "exec",
      "--ignore-user-config",
      "--ignore-rules",
      "-c", 'approval_policy="never"',
      "-c", 'default_permissions="apontiq"',
      "-c", `permissions.apontiq.filesystem={":minimal"="read",":workspace_roots"={"."="write"}${platform === "win32" ? "" : CODEX_TEMP_DENIED}}`,
      "-c", "permissions.apontiq.network.enabled=false",
      "-",
    ],
    realPath: true,
  },
};

export interface RunAgentOptions {
  agent: RunAgent;
  /** The full prompt, run-mode section included. */
  brief: string;
  /** Repository root: the agent edits this working tree. */
  root: string;
}

export interface RunAgentDeps {
  spawn: StreamCommand;
  env: NodeJS.ProcessEnv;
  language: Language;
  /** The running one when absent. */
  platform?: NodeJS.Platform;
}

/** Runs the brief with the dev's own agent, output streamed to the terminal; returns its exit code. */
export async function runAgent(options: RunAgentOptions, deps: RunAgentDeps): Promise<number> {
  const invocation = INVOCATIONS[options.agent];
  // Only the allowlist, whatever the classifier's auth: the agent runs on the subscription (ADR-0010), and codex's commands read its environment (ADR-0013).
  const relativeEntries = relativePathEntries(agentEnv(deps.env, options.agent).PATH, deps.platform);
  if (relativeEntries.length > 0) throw new Error(messagesFor(deps.language).run.relativePath(options.agent, relativeEntries));
  const spawn = (anthropicConfigDir?: string) =>
    deps.spawn(invocation.bin, invocation.args(deps.platform ?? process.platform), options.brief, {
      env: agentEnv(deps.env, options.agent, { anthropicConfigDir }),
      cwd: options.root,
      realPath: invocation.realPath,
    });
  try {
    return (await (options.agent === "claude" ? withEmptyProfilesDir(spawn) : spawn())) ?? 1;
  } catch (error) {
    const { code, path } = error as NodeJS.ErrnoException;
    const t = messagesFor(deps.language).run;
    if (code === "ENOENT") throw new Error(t.agentMissing[options.agent]);
    if (code === PERCENT_IN_PATH) throw new Error(t.percentInPath(options.agent, path!));
    if (code === CMD_IN_UNC_ROOT) throw new Error(t.cmdInUncRoot(options.agent, options.root, path!));
    throw error;
  }
}

/**
 * The hooks dir git runs: `.git/hooks`, or core.hooksPath such as `.husky/_`.
 * Relative to `root` when inside it; a linked worktree runs the main clone's
 * hooks, outside `root`, so that one keeps its absolute path.
 */
export async function hooksDir(git: Git, root: string): Promise<string | undefined> {
  const path = await git(["rev-parse", "--git-path", "hooks"], root).catch(() => "");
  if (path === "") return undefined;
  const absolute = resolve(root, path);
  const inside = relative(root, absolute);
  return inside === "" || inside === ".." || inside.startsWith(`..${sep}`) || isAbsolute(inside) ? absolute : inside;
}

/**
 * Mode and content hash, plus the target of a symlink, which may point at a dir.
 * Only the target for what is not a file, such as a nested repository that
 * `git ls-files` lists as a dir.
 */
async function fileState(path: string): Promise<string> {
  const link = await readlink(path).then((target) => `-> ${target} `, () => "");
  // Typed from the open handle, without blocking: a FIFO swapped in after a stat would hang the read.
  const handle = await open(path, constants.O_RDONLY | constants.O_NONBLOCK).catch(() => undefined);
  if (handle === undefined) {
    // Unreadable, but a chmod still makes it run.
    const info = await stat(path).catch(() => undefined);
    return info?.isFile() ? `${link}${info.mode.toString(8)}` : link;
  }
  try {
    const info = await handle.stat().catch(() => undefined);
    if (!info?.isFile()) return link;
    const mode = `${link}${info.mode.toString(8)}`;
    const hash = createHash("sha1");
    try {
      // Streamed: an ignored file in `.claude/` can be large.
      for await (const chunk of handle.createReadStream({ autoClose: false })) hash.update(chunk as Buffer);
    } catch {
      return mode;
    }
    return `${mode} ${hash.digest("hex")}`;
  } finally {
    await handle.close();
  }
}

/** Every entry under `dir`, relative to it; a subdir it cannot read is skipped, not the whole walk. */
async function walk(dir: string, prefix = ""): Promise<string[]> {
  const names: string[] = [];
  for (const entry of await readdir(join(dir, prefix), { withFileTypes: true }).catch(() => [])) {
    const name = prefix === "" ? entry.name : `${prefix}/${entry.name}`;
    names.push(name);
    if (entry.isDirectory()) names.push(...(await walk(dir, name)));
  }
  return names;
}

/**
 * What the agent could change in the working tree, path → state: each line of
 * `git status`, plus a content hash for sensitive files that were already dirty
 * (the line alone would not change) and the local git config under `.git/config`
 * (hooksPath, fsmonitor), which `git status` never shows. Neither does it show
 * gitignored files in the sensitive dirs (`.claude/settings.local.json`, husky's
 * `.husky/_/`) or the files of `hooks`, so those enter with mode and hash.
 */
export async function snapshotWorktree(git: Git, root: string, hooks?: string): Promise<Map<string, string>> {
  const snapshot = new Map(porcelainPaths(await git(["status", "--porcelain", "--untracked-files=all"], root)));
  const orEmpty = (args: string[]) => git(args, root).catch(() => "");
  for (const [path, line] of snapshot) {
    // A deleted file, or the old side of a rename, has no content to hash.
    if (isSensitivePath(path)) snapshot.set(path, `${line} ${await orEmpty(["hash-object", "--", path])}`);
  }
  const ignored = await orEmpty(["ls-files", "-z", "--others", "--ignored", "--exclude-standard", "--", ...WORKTREE_SENSITIVE_DIRS]);
  for (const path of ignored.split("\0").filter(Boolean)) snapshot.set(path, `!! ${await fileState(join(root, path))}`);
  if (hooks !== undefined) {
    const dir = resolve(root, hooks);
    for (const name of await walk(dir)) {
      const path = `${hooks}/${name}`;
      // A tracked hook keeps its git status line too: staging it changes no bytes.
      snapshot.set(path, `${snapshot.get(path) ?? ""} ${await fileState(join(dir, name))}`);
    }
  }
  // With --local, git skips include.path unless asked: an included file can set core.hooksPath.
  snapshot.set(".git/config", await orEmpty(["config", "--local", "--includes", "--list"]));
  return snapshot;
}

function invalid(value: string, language: Language): Error {
  return new Error(messagesFor(language).run.invalidAgent(RUN_AGENTS, value));
}

/**
 * `--run [agente]` has an optional value, which `parseArgs` cannot express, so it
 * is taken out of the args first. A bare `--run` (`true`) means the agent of
 * `.apontiq.json`. The token after `--run` is its value unless it is a flag or a PR number.
 */
export function parseRunFlag(args: readonly string[], language: Language): { args: string[]; run: RunAgent | true | undefined } {
  const rest: string[] = [];
  let run: RunAgent | true | undefined;
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index]!;
    if (arg.startsWith("--run=")) {
      const value = arg.slice("--run=".length);
      if (!isRunAgent(value)) throw invalid(value, language);
      run = value;
    } else if (arg === "--run") {
      const next = args[index + 1];
      if (next === undefined || next.startsWith("-") || /^#?\d+$/.test(next)) {
        run = true;
      } else {
        if (!isRunAgent(next)) throw invalid(next, language);
        run = next;
        index += 1;
      }
    } else {
      rest.push(arg);
    }
  }
  return { args: rest, run };
}

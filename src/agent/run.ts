import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { constants } from "node:fs";
import { open, readdir, readlink, stat } from "node:fs/promises";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { agentEnv, withEmptyProfilesDir } from "../child-env.ts";
import { WORKTREE_SENSITIVE_DIRS, isSensitivePath, porcelainPaths } from "../domain/sensitive-paths.ts";
import type { Git } from "../git.ts";
import { messagesFor, type Language } from "../i18n/language.ts";

export const RUN_AGENTS = ["claude", "codex"] as const;
export type RunAgent = (typeof RUN_AGENTS)[number];

export function isRunAgent(value: unknown): value is RunAgent {
  return typeof value === "string" && (RUN_AGENTS as readonly string[]).includes(value);
}

/** Spawns a process with `input` on stdin and its stdout/stderr on the terminal; resolves to the exit code. */
export type StreamCommand = (bin: string, args: string[], input: string, options: { env: NodeJS.ProcessEnv; cwd: string }) => Promise<number | null>;

export const streamCommand: StreamCommand = (bin, args, input, options) =>
  new Promise((resolve, reject) => {
    const child = spawn(bin, args, { env: options.env, cwd: options.cwd, stdio: ["pipe", "inherit", "inherit"] });
    child.on("error", reject);
    child.on("close", (code) => resolve(code));
    // An agent that exits before reading all of stdin must not crash apontiq with EPIPE.
    child.stdin.on("error", () => {});
    child.stdin.end(input);
  });

interface Invocation {
  bin: string;
  args: string[];
}

// Editing only, never anything that leaves the machine (ADR-0006). claude: restricted
// mode ignores the dev's and the PR's settings (allow lists, hooks), --strict-mcp-config
// drops MCP servers, and --tools leaves only reading and editing files. codex: no user
// config or execpolicy rules, and the network forced off over any config file.
const INVOCATIONS: Record<RunAgent, Invocation> = {
  claude: {
    bin: "claude",
    args: [
      "-p",
      "--restricted",
      "--strict-mcp-config",
      "--tools", "Read,Edit,Write,Glob,Grep",
      "--permission-mode", "acceptEdits",
    ],
  },
  codex: {
    bin: "codex",
    args: [
      "exec",
      "--ignore-user-config",
      "--ignore-rules",
      "--sandbox", "workspace-write",
      "-c", "sandbox_workspace_write.network_access=false",
      "-",
    ],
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
}

/** Runs the brief with the dev's own agent, output streamed to the terminal; returns its exit code. */
export async function runAgent(options: RunAgentOptions, deps: RunAgentDeps): Promise<number> {
  const invocation = INVOCATIONS[options.agent];
  // Only the allowlist, whatever the classifier's auth: the agent runs on the subscription (ADR-0010), and codex's commands read its environment (ADR-0013).
  const spawn = (anthropicConfigDir?: string) =>
    deps.spawn(invocation.bin, invocation.args, options.brief, { env: agentEnv(deps.env, options.agent, { anthropicConfigDir }), cwd: options.root });
  try {
    return (await (options.agent === "claude" ? withEmptyProfilesDir(spawn) : spawn())) ?? 1;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") throw new Error(messagesFor(deps.language).run.agentMissing[options.agent]);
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

import { spawn } from "node:child_process";
import { childEnv } from "../child-env.ts";
import { isSensitivePath, porcelainPaths } from "../domain/sensitive-paths.ts";
import type { Git } from "../git.ts";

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
  /** Keys that take precedence over the subscription login and would bill API credits. */
  apiKeys: string[];
  missing: string;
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
    apiKeys: ["ANTHROPIC_API_KEY"],
    missing: "Não achei o `claude` no PATH. Instale o Claude Code e rode `claude` uma vez para entrar com a sua conta.",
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
    apiKeys: ["OPENAI_API_KEY", "CODEX_API_KEY"],
    missing: "Não achei o `codex` no PATH. Instale o Codex CLI e rode `codex login` para entrar com a sua conta do ChatGPT.",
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
}

/** Runs the brief with the dev's own agent, output streamed to the terminal; returns its exit code. */
export async function runAgent(options: RunAgentOptions, deps: RunAgentDeps): Promise<number> {
  const invocation = INVOCATIONS[options.agent];
  const env = childEnv(deps.env, invocation.apiKeys);
  try {
    return (await deps.spawn(invocation.bin, invocation.args, options.brief, { env, cwd: options.root })) ?? 1;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") throw new Error(invocation.missing);
    throw error;
  }
}

/**
 * What the agent could change in the working tree, path → state: each line of
 * `git status`, plus a content hash for sensitive files that were already dirty
 * (the line alone would not change) and the local git config under `.git/config`
 * (hooksPath, fsmonitor), which `git status` never shows.
 */
export async function snapshotWorktree(git: Git, root: string): Promise<Map<string, string>> {
  const snapshot = new Map(porcelainPaths(await git(["status", "--porcelain", "--untracked-files=all"], root)));
  const orEmpty = (args: string[]) => git(args, root).catch(() => "");
  for (const [path, line] of snapshot) {
    // A deleted file, or the old side of a rename, has no content to hash.
    if (isSensitivePath(path)) snapshot.set(path, `${line} ${await orEmpty(["hash-object", "--", path])}`);
  }
  snapshot.set(".git/config", await orEmpty(["config", "--local", "--list"]));
  return snapshot;
}

function invalid(value: string): Error {
  return new Error(`--run precisa ser ${RUN_AGENTS.join(" ou ")}, recebi "${value}".`);
}

/**
 * `--run [agente]` has an optional value, which `parseArgs` cannot express, so it
 * is taken out of the args first. A bare `--run` (`true`) means the agent of
 * `.apontiq.json`. The token after `--run` is its value unless it is a flag or a PR number.
 */
export function parseRunFlag(args: readonly string[]): { args: string[]; run: RunAgent | true | undefined } {
  const rest: string[] = [];
  let run: RunAgent | true | undefined;
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index]!;
    if (arg.startsWith("--run=")) {
      const value = arg.slice("--run=".length);
      if (!isRunAgent(value)) throw invalid(value);
      run = value;
    } else if (arg === "--run") {
      const next = args[index + 1];
      if (next === undefined || next.startsWith("-") || /^#?\d+$/.test(next)) {
        run = true;
      } else {
        if (!isRunAgent(next)) throw invalid(next);
        run = next;
        index += 1;
      }
    } else {
      rest.push(arg);
    }
  }
  return { args: rest, run };
}

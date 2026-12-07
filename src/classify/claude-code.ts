import { spawn } from "node:child_process";
import { tmpdir } from "node:os";
import { ClassifierError, parseItems, type Classifier } from "./classifier.ts";
import { buildBatchPrompt, OUTPUT_SCHEMA, SYSTEM_PROMPT } from "./prompt.ts";

export interface RunResult {
  code: number | null;
  stdout: string;
  stderr: string;
}

export type RunCommand = (
  bin: string,
  args: string[],
  input: string,
  options: { env: NodeJS.ProcessEnv; cwd: string; timeoutMs: number },
) => Promise<RunResult>;

export const runCommand: RunCommand = (bin, args, input, options) =>
  new Promise((resolve, reject) => {
    const child = spawn(bin, args, { env: options.env, cwd: options.cwd, stdio: ["pipe", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => child.kill("SIGTERM"), options.timeoutMs);
    child.stdout.setEncoding("utf8").on("data", (chunk: string) => (stdout += chunk));
    child.stderr.setEncoding("utf8").on("data", (chunk: string) => (stderr += chunk));
    child.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ code, stdout, stderr });
    });
    child.stdin.end(input);
  });

export interface ClaudeCodeOptions {
  model: string;
  effort?: string;
  bin?: string;
  timeoutMs?: number;
  env?: NodeJS.ProcessEnv;
  run?: RunCommand;
}

interface ClaudeResult {
  is_error?: boolean;
  subtype?: string;
  result?: string;
  structured_output?: { itens?: unknown };
}

/**
 * Classifies through the developer's own Claude Code login (`claude -p`), so a
 * Pro/Max subscription pays for it instead of API credits.
 */
export function createClaudeCodeClassifier(options: ClaudeCodeOptions): Classifier {
  const bin = options.bin ?? "claude";
  const run = options.run ?? runCommand;
  const effort = options.effort ?? "low";

  // An ANTHROPIC_API_KEY in the environment takes precedence over the
  // subscription login and would bill API credits instead.
  const env = { ...(options.env ?? process.env) };
  delete env.ANTHROPIC_API_KEY;

  return {
    name: `claude-code:${options.model}`,
    async classify(batch) {
      const prompt = buildBatchPrompt(batch);
      const args = [
        "-p",
        "--safe-mode",
        "--tools", "",
        "--no-session-persistence",
        "--output-format", "json",
        "--model", options.model,
        "--effort", effort,
        "--system-prompt", SYSTEM_PROMPT,
        "--json-schema", JSON.stringify(OUTPUT_SCHEMA),
      ];

      let result: RunResult;
      try {
        // cwd outside any repo keeps project CLAUDE.md and settings out of the call.
        result = await run(bin, args, prompt.user, { env, cwd: tmpdir(), timeoutMs: options.timeoutMs ?? 300_000 });
      } catch (error) {
        const code = (error as NodeJS.ErrnoException).code;
        if (code === "ENOENT") throw new ClassifierError("Não achei o `claude` no PATH. Instale o Claude Code e rode `claude` uma vez para entrar com a sua conta.");
        throw error;
      }

      let parsed: ClaudeResult;
      try {
        parsed = JSON.parse(result.stdout) as ClaudeResult;
      } catch {
        const detail = (result.stderr || result.stdout).trim().slice(0, 500);
        throw new ClassifierError(`claude -p terminou com código ${result.code}: ${detail || "sem saída"}`);
      }
      if (parsed.is_error || !parsed.structured_output) {
        throw new ClassifierError(`claude -p falhou (${parsed.subtype ?? "erro"}): ${(parsed.result ?? "").slice(0, 500)}`);
      }
      return parseItems(parsed.structured_output.itens, prompt.ids);
    },
  };
}

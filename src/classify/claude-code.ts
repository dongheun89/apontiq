import { spawn } from "node:child_process";
import { tmpdir } from "node:os";
import { childEnv, hasApiCredential } from "../child-env.ts";
import { authFailure, missingApiCredential } from "./auth-error.ts";
import { ClassifierError, parseItems, type Classifier } from "./classifier.ts";
import type { ClassifierAuth } from "./factory.ts";
import { buildBatchPrompt, OUTPUT_SCHEMA, SYSTEM_PROMPT } from "./prompt.ts";
import { buildRulePrompt, parseRuleItems, RULE_OUTPUT_SCHEMA, RULE_SYSTEM_PROMPT, type RuleClassifier } from "./rules.ts";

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
  /** "api-key" keeps the Claude credentials of `env` in the child; the default keeps only the subscription login. */
  auth?: ClassifierAuth;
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
 * One isolated `claude -p` call with a system prompt and a JSON schema; returns the
 * structured `itens`. Throws right away in `api-key` mode when `env` has no credential.
 */
function structuredCall(options: ClaudeCodeOptions): (systemPrompt: string, schema: unknown, input: string) => Promise<unknown> {
  const bin = options.bin ?? "claude";
  const run = options.run ?? runCommand;
  const effort = options.effort ?? "low";
  const auth = options.auth ?? "subscription";
  const source = options.env ?? process.env;

  if (auth === "api-key" && !hasApiCredential(source, "claude")) throw missingApiCredential("claude");
  const env = childEnv(source, auth === "api-key" ? "claude" : undefined);

  return async (systemPrompt, schema, input) => {
    const args = [
      "-p",
      "--safe-mode",
      "--tools", "",
      "--no-session-persistence",
      "--output-format", "json",
      "--model", options.model,
      "--effort", effort,
      "--system-prompt", systemPrompt,
      "--json-schema", JSON.stringify(schema),
    ];

    let result: RunResult;
    try {
      // cwd outside any repo keeps project CLAUDE.md and settings out of the call.
      result = await run(bin, args, input, { env, cwd: tmpdir(), timeoutMs: options.timeoutMs ?? 300_000 });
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
      throw authFailure("claude", auth, result.stderr, result.stdout) ?? new ClassifierError(`claude -p terminou com código ${result.code}: ${detail || "sem saída"}`);
    }
    if (parsed.is_error || !parsed.structured_output) {
      throw authFailure("claude", auth, parsed.result, result.stderr) ?? new ClassifierError(`claude -p falhou (${parsed.subtype ?? "erro"}): ${(parsed.result ?? "").slice(0, 500)}`);
    }
    return parsed.structured_output.itens;
  };
}

/**
 * Classifies through the developer's own Claude Code login (`claude -p`), so a
 * Pro/Max subscription pays for it instead of API credits; in `api-key` mode, through
 * the key or cloud account in the env (ADR-0010).
 */
export function createClaudeCodeClassifier(options: ClaudeCodeOptions): Classifier {
  const call = structuredCall(options);
  return {
    name: `claude-code:${options.model}`,
    async classify(batch) {
      const prompt = buildBatchPrompt(batch);
      return parseItems(await call(SYSTEM_PROMPT, OUTPUT_SCHEMA, prompt.user), prompt.ids);
    },
  };
}

/** Maps Regras do time to themes through the same isolated `claude -p` call. */
export function createClaudeCodeRuleClassifier(options: ClaudeCodeOptions): RuleClassifier {
  const call = structuredCall(options);
  return {
    name: `claude-code:${options.model}`,
    async classifyRules(batch) {
      const prompt = buildRulePrompt(batch);
      return parseRuleItems(await call(RULE_SYSTEM_PROMPT, RULE_OUTPUT_SCHEMA, prompt.user), prompt.ids);
    },
  };
}

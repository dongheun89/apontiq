import { spawn } from "node:child_process";
import { tmpdir } from "node:os";
import { childEnv, hasApiCredential, withEmptyProfilesDir } from "../child-env.ts";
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
  stop_reason?: string | null;
  result?: string;
  structured_output?: { itens?: unknown };
}

/**
 * What Claude Code itself reported as the failure, never the model's answer: its stderr,
 * and the `result` of `--output-format json` only when `is_error` marks an API or CLI
 * error. After a turn that ended without one, or on a refusal, which sets `is_error` too,
 * `result` is the model's text, which the comments of the batch can steer, and stdout
 * that is not that JSON may carry it as well.
 */
function claudeDiagnostic(stderr: string, parsed?: ClaudeResult): string {
  const reported = parsed?.is_error === true && parsed.stop_reason !== "refusal" && typeof parsed.result === "string" ? parsed.result : "";
  return [reported, stderr].map((text) => text.trim()).filter((text) => text !== "").join("\n");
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

    // cwd outside any repo keeps project CLAUDE.md and settings out of the call.
    const call = (profiles?: string) =>
      run(bin, args, input, { env: childEnv(source, auth === "api-key" ? "claude" : undefined, profiles), cwd: tmpdir(), timeoutMs: options.timeoutMs ?? 300_000 });
    let result: RunResult;
    try {
      result = await (auth === "api-key" ? call() : withEmptyProfilesDir(call));
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code === "ENOENT") throw new ClassifierError(({ classifier }) => classifier.notInstalled.claude);
      throw error;
    }

    let parsed: ClaudeResult;
    try {
      parsed = JSON.parse(result.stdout) as ClaudeResult;
    } catch {
      const { code } = result;
      const diagnostic = claudeDiagnostic(result.stderr);
      const detail = diagnostic.slice(0, 500);
      throw authFailure("claude", auth, diagnostic) ??
        new ClassifierError(({ classifier }) => classifier.exited("claude -p", code, detail || classifier.noErrorMessage));
    }
    if (parsed.is_error || !parsed.structured_output) {
      const { subtype } = parsed;
      const diagnostic = claudeDiagnostic(result.stderr, parsed);
      const detail = diagnostic.slice(0, 500);
      throw authFailure("claude", auth, diagnostic) ??
        new ClassifierError(({ classifier }) => classifier.failed("claude -p", subtype, detail || classifier.noErrorMessage));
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

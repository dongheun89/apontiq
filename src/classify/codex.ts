import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { childEnv, hasApiCredential } from "../child-env.ts";
import { runCommand, type RunCommand, type RunResult } from "./claude-code.ts";
import { authFailure, missingApiCredential } from "./auth-error.ts";
import { ClassifierError, parseItems, type Classifier } from "./classifier.ts";
import type { ClassifierAuth } from "./factory.ts";
import { buildBatchPrompt, OUTPUT_SCHEMA, SYSTEM_PROMPT } from "./prompt.ts";
import { buildRulePrompt, parseRuleItems, RULE_OUTPUT_SCHEMA, RULE_SYSTEM_PROMPT, type RuleClassifier } from "./rules.ts";

export interface CodexOptions {
  /** Omitted means codex's own default model. */
  model?: string;
  /** "api-key" keeps the Codex keys of `env` in the child; the default keeps only the ChatGPT login. */
  auth?: ClassifierAuth;
  bin?: string;
  timeoutMs?: number;
  env?: NodeJS.ProcessEnv;
  run?: RunCommand;
}

/** The fields of a `codex exec --json` event that carry its own error message. */
interface CodexEvent {
  type?: unknown;
  message?: unknown;
  error?: { message?: unknown } | null;
}

/**
 * What codex itself reported as the failure, never the transcript: the messages of the
 * `error` and `turn.failed` events of `--json`, or its stderr when it stopped before the
 * first event. The prompt and the model's output, which carry comment text, only travel
 * inside other events, and the model has not run before the first one.
 */
function codexDiagnostic(result: RunResult): string {
  const events = result.stdout.split("\n").flatMap((line): CodexEvent[] => {
    try {
      const event: unknown = JSON.parse(line);
      return event !== null && typeof event === "object" && "type" in event ? [event as CodexEvent] : [];
    } catch {
      return [];
    }
  });
  if (events.length === 0) return result.stderr.trim();
  const messages = events.map((event) => (event.type === "error" ? event.message : event.type === "turn.failed" ? event.error?.message : undefined));
  return [...new Set(messages.filter((message): message is string => typeof message === "string" && message.trim() !== ""))].join("\n").trim();
}

/**
 * One isolated `codex exec` call with instructions and a JSON schema; returns the
 * structured `itens`. Throws right away in `api-key` mode when `env` has no key.
 */
function structuredCall(options: CodexOptions): (instructions: string, schema: unknown, input: string) => Promise<unknown> {
  const bin = options.bin ?? "codex";
  const run = options.run ?? runCommand;
  const auth = options.auth ?? "subscription";
  const source = options.env ?? process.env;

  if (auth === "api-key" && !hasApiCredential(source, "codex")) throw missingApiCredential("codex");
  const env = childEnv(source, auth === "api-key" ? "codex" : undefined);
  // `codex exec` takes only CODEX_API_KEY as the call's key; with OPENAI_API_KEY alone it would fall back to the saved login.
  if (auth === "api-key" && !env.CODEX_API_KEY?.trim()) env.CODEX_API_KEY = env.OPENAI_API_KEY;

  return async (instructions, schema, input) => {
    const dir = await mkdtemp(join(tmpdir(), "apontiq-codex-"));
    try {
      const schemaFile = join(dir, "schema.json");
      const outputFile = join(dir, "last-message.json");
      await writeFile(schemaFile, JSON.stringify(schema), "utf8");
      // approval_policy never: from codex 0.174.0 on, exec follows the configured policy, whose
      // default asks a person, and warns on stderr. exec rejects every request either way, and
      // never leaves the read-only sandbox as it is.
      const args = [
        "exec",
        "--sandbox", "read-only",
        "-c", 'approval_policy="never"',
        "--skip-git-repo-check",
        "--ephemeral",
        "--ignore-user-config",
        "--ignore-rules",
        "--color", "never",
        "--json",
        "--output-schema", schemaFile,
        "--output-last-message", outputFile,
        ...(options.model ? ["--model", options.model] : []),
        "-",
      ];

      let result: RunResult;
      try {
        // codex has no system-prompt flag, so the instructions travel with the input.
        // cwd outside any repo keeps project AGENTS.md out of the call.
        result = await run(bin, args, `${instructions}\n\n${input}`, { env, cwd: dir, timeoutMs: options.timeoutMs ?? 300_000 });
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") {
          throw new ClassifierError(({ classifier }) => classifier.notInstalled.codex);
        }
        throw error;
      }

      const diagnostic = codexDiagnostic(result);
      const detail = diagnostic.slice(-500);
      const { code } = result;
      if (code !== 0) {
        throw authFailure("codex", auth, diagnostic) ??
          new ClassifierError(({ classifier }) => classifier.exited("codex exec", code, detail || classifier.noErrorMessage));
      }

      let parsed: { itens?: unknown };
      try {
        parsed = JSON.parse(await readFile(outputFile, "utf8")) as { itens?: unknown };
      } catch {
        throw new ClassifierError(({ classifier }) => classifier.invalidJson("codex exec", detail || classifier.noErrorMessage));
      }
      return parsed.itens;
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  };
}

/**
 * Classifies through the developer's own Codex login (`codex exec`), so a
 * ChatGPT subscription pays for it instead of API credits; in `api-key` mode,
 * through the key in the env (ADR-0010).
 */
export function createCodexClassifier(options: CodexOptions = {}): Classifier {
  const call = structuredCall(options);
  return {
    name: `codex:${options.model ?? "default"}`,
    async classify(batch) {
      const prompt = buildBatchPrompt(batch);
      return parseItems(await call(SYSTEM_PROMPT, OUTPUT_SCHEMA, prompt.user), prompt.ids);
    },
  };
}

/** Maps Regras do time to themes through the same isolated `codex exec` call. */
export function createCodexRuleClassifier(options: CodexOptions = {}): RuleClassifier {
  const call = structuredCall(options);
  return {
    name: `codex:${options.model ?? "default"}`,
    async classifyRules(batch) {
      const prompt = buildRulePrompt(batch);
      return parseRuleItems(await call(RULE_SYSTEM_PROMPT, RULE_OUTPUT_SCHEMA, prompt.user), prompt.ids);
    },
  };
}

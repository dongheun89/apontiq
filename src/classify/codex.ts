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
      const args = [
        "exec",
        "--sandbox", "read-only",
        "--skip-git-repo-check",
        "--ephemeral",
        "--ignore-user-config",
        "--ignore-rules",
        "--color", "never",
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
          throw new ClassifierError("Não achei o `codex` no PATH. Instale o Codex CLI e rode `codex login` para entrar com a sua conta do ChatGPT.");
        }
        throw error;
      }

      const detail = (result.stderr || result.stdout).trim().slice(0, 500);
      if (result.code !== 0) {
        throw authFailure("codex", auth, result.stderr, result.stdout) ?? new ClassifierError(`codex exec terminou com código ${result.code}: ${detail || "sem saída"}`);
      }

      let parsed: { itens?: unknown };
      try {
        parsed = JSON.parse(await readFile(outputFile, "utf8")) as { itens?: unknown };
      } catch {
        throw new ClassifierError(`codex exec não devolveu um JSON válido: ${detail || "sem saída"}`);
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

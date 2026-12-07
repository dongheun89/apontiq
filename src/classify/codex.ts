import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runCommand, type RunCommand, type RunResult } from "./claude-code.ts";
import { ClassifierError, parseItems, type Classifier } from "./classifier.ts";
import { buildBatchPrompt, OUTPUT_SCHEMA, SYSTEM_PROMPT } from "./prompt.ts";

export interface CodexOptions {
  /** Omitted means codex's own default model. */
  model?: string;
  bin?: string;
  timeoutMs?: number;
  env?: NodeJS.ProcessEnv;
  run?: RunCommand;
}

/**
 * Classifies through the developer's own Codex login (`codex exec`), so a
 * ChatGPT subscription pays for it instead of API credits.
 */
export function createCodexClassifier(options: CodexOptions = {}): Classifier {
  const bin = options.bin ?? "codex";
  const run = options.run ?? runCommand;

  // API keys in the environment take precedence over the ChatGPT login and
  // would bill API credits instead.
  const env = { ...(options.env ?? process.env) };
  delete env.OPENAI_API_KEY;
  delete env.CODEX_API_KEY;

  return {
    name: `codex:${options.model ?? "default"}`,
    async classify(batch) {
      const prompt = buildBatchPrompt(batch);
      // codex has no system-prompt flag, so the instructions travel with the input.
      const input = `${SYSTEM_PROMPT}\n\n${prompt.user}`;
      const dir = await mkdtemp(join(tmpdir(), "apontiq-codex-"));
      try {
        const schemaFile = join(dir, "schema.json");
        const outputFile = join(dir, "last-message.json");
        await writeFile(schemaFile, JSON.stringify(OUTPUT_SCHEMA), "utf8");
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
          // cwd outside any repo keeps project AGENTS.md out of the call.
          result = await run(bin, args, input, { env, cwd: dir, timeoutMs: options.timeoutMs ?? 300_000 });
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code === "ENOENT") {
            throw new ClassifierError("Não achei o `codex` no PATH. Instale o Codex CLI e rode `codex login` para entrar com a sua conta do ChatGPT.");
          }
          throw error;
        }

        const detail = (result.stderr || result.stdout).trim().slice(0, 500);
        if (result.code !== 0) throw new ClassifierError(`codex exec terminou com código ${result.code}: ${detail || "sem saída"}`);

        let parsed: { itens?: unknown };
        try {
          parsed = JSON.parse(await readFile(outputFile, "utf8")) as { itens?: unknown };
        } catch {
          throw new ClassifierError(`codex exec não devolveu um JSON válido: ${detail || "sem saída"}`);
        }
        return parseItems(parsed.itens, prompt.ids);
      } finally {
        await rm(dir, { recursive: true, force: true });
      }
    },
  };
}

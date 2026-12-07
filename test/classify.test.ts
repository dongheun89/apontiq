import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseItems } from "../src/classify/classifier.ts";
import { createClaudeCodeClassifier, type RunCommand } from "../src/classify/claude-code.ts";
import { buildBatchPrompt, cleanBody, OUTPUT_SCHEMA, SYSTEM_PROMPT } from "../src/classify/prompt.ts";
import { runBatches } from "../src/classify/run-batches.ts";
import { THEME_SLUGS } from "../src/domain/taxonomy.ts";
import { comment, thread } from "./fixtures.ts";

const batch = () => [
  { thread: thread([comment("coderabbitai", "N+1 <!-- meta -->aqui", { authorIsBot: true }), comment("ana", "feito")]), prAuthor: "ana" },
  { thread: thread([comment("bruno", "renomeie")], { path: "lib/x.rb" }), prAuthor: "ana" },
];

describe("prompt", () => {
  it("lists every seed theme in the system prompt and in the schema enum", () => {
    const themeEnum = OUTPUT_SCHEMA.properties.itens.items.properties.tema.enum;
    for (const slug of THEME_SLUGS) {
      assert.ok(SYSTEM_PROMPT.includes(`- ${slug}:`), slug);
      assert.ok(themeEnum.includes(slug), slug);
    }
    assert.ok(themeEnum.includes("outro"));
  });

  it("uses short ids, labels roles and strips hidden HTML comments", () => {
    const items = batch();
    const prompt = buildBatchPrompt(items);
    assert.equal(prompt.ids.get("t1"), items[0]!.thread.id);
    assert.equal(prompt.ids.get("t2"), items[1]!.thread.id);
    assert.match(prompt.user, /### id: t1\narquivo: app\/models\/user\.rb\nC \(bot\): N\+1 aqui\nR \(autor do PR\): feito/);
    assert.match(prompt.user, /### id: t2\narquivo: lib\/x\.rb\nC \(colega\): renomeie/);
    assert.doesNotMatch(prompt.user, /meta/);
  });

  it("truncates long bodies", () => {
    assert.equal(cleanBody("a".repeat(20), 5), "aaaaa […]");
  });
});

describe("parseItems", () => {
  it("maps short ids back and drops off-schema items", () => {
    const ids = new Map([["t1", "T1"], ["t2", "T2"], ["t3", "T3"]]);
    const result = parseItems(
      [
        { id: "t1", tema: "n-mais-1", novo_rotulo: "ignored", resposta: "aceite" },
        { id: "t2", tema: "outro", novo_rotulo: " cache-key ", resposta: "sem_resposta" },
        { id: "t3", tema: "inventado", novo_rotulo: null, resposta: "aceite" },
        { id: "t9", tema: "n-mais-1", novo_rotulo: null, resposta: "aceite" },
      ],
      ids,
    );
    assert.deepEqual([...result.keys()], ["T1", "T2"]);
    assert.deepEqual(result.get("T1"), { theme: "n-mais-1", newLabel: null, verdict: "aceite" });
    assert.deepEqual(result.get("T2"), { theme: "outro", newLabel: "cache-key", verdict: "sem_resposta" });
  });
});

describe("claude-code classifier", () => {
  const okOutput = JSON.stringify({
    is_error: false,
    subtype: "success",
    structured_output: { itens: [{ id: "t1", tema: "n-mais-1", novo_rotulo: null, resposta: "aceite" }] },
  });

  it("calls claude -p isolated, with the schema, and without an API key in the env", async () => {
    let call: { bin: string; args: string[]; input: string; env: NodeJS.ProcessEnv } | undefined;
    const run: RunCommand = async (bin, args, input, options) => {
      call = { bin, args, input, env: options.env };
      return { code: 0, stdout: okOutput, stderr: "" };
    };
    const classifier = createClaudeCodeClassifier({ model: "haiku", run, env: { ANTHROPIC_API_KEY: "sk-x", PATH: "/bin" } });
    const items = batch();
    const result = await classifier.classify(items);

    assert.equal(classifier.name, "claude-code:haiku");
    assert.equal(call?.bin, "claude");
    for (const flag of ["-p", "--safe-mode", "--no-session-persistence", "--json-schema", "--system-prompt"]) {
      assert.ok(call?.args.includes(flag), flag);
    }
    assert.equal(call?.args[call.args.indexOf("--tools") + 1], "");
    assert.equal(call?.args[call.args.indexOf("--model") + 1], "haiku");
    assert.equal(call?.env.ANTHROPIC_API_KEY, undefined);
    assert.equal(call?.env.PATH, "/bin");
    assert.match(call?.input ?? "", /### id: t1/);
    assert.deepEqual(result.get(items[0]!.thread.id), { theme: "n-mais-1", newLabel: null, verdict: "aceite" });
  });

  it("surfaces claude errors", async () => {
    const failing: RunCommand = async () => ({ code: 1, stdout: JSON.stringify({ is_error: true, subtype: "error_during_execution", result: "Not logged in" }), stderr: "" });
    await assert.rejects(createClaudeCodeClassifier({ model: "sonnet", run: failing }).classify(batch()), /Not logged in/);

    const garbage: RunCommand = async () => ({ code: 127, stdout: "", stderr: "boom" });
    await assert.rejects(createClaudeCodeClassifier({ model: "sonnet", run: garbage }).classify(batch()), /código 127: boom/);

    const missing: RunCommand = async () => {
      throw Object.assign(new Error("spawn claude ENOENT"), { code: "ENOENT" });
    };
    await assert.rejects(createClaudeCodeClassifier({ model: "sonnet", run: missing }).classify(batch()), /Não achei o `claude`/);
  });
});

describe("runBatches", () => {
  it("fails fast on the first batch and tolerates later failures", async () => {
    const items = Array.from({ length: 5 }, () => batch()[1]!);
    const seen: number[] = [];
    let calls = 0;
    const flaky = {
      name: "fake",
      async classify(chunk: readonly unknown[]) {
        calls += 1;
        if (calls === 2) throw new Error("rate limited");
        seen.push(chunk.length);
        return new Map();
      },
    };
    const errors: string[] = [];
    const failed = await runBatches(flaky, items, {
      batchSize: 2,
      concurrency: 2,
      onBatch: async () => {},
      onBatchError: (error) => errors.push(error.message),
    });
    assert.equal(failed, 1);
    assert.deepEqual(errors, ["rate limited"]);
    assert.equal(calls, 3);

    const broken = { name: "fake", classify: async () => Promise.reject(new Error("not logged in")) };
    await assert.rejects(
      runBatches(broken, items, { batchSize: 2, concurrency: 2, onBatch: async () => {}, onBatchError: () => {} }),
      /not logged in/,
    );
  });
});

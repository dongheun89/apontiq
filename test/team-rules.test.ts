import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import type { Classifier } from "../src/classify/classifier.ts";
import { createClaudeCodeRuleClassifier, type RunCommand } from "../src/classify/claude-code.ts";
import { createCodexRuleClassifier } from "../src/classify/codex.ts";
import { createRuleClassifier } from "../src/classify/factory.ts";
import { RULE_OUTPUT_SCHEMA, RULE_SYSTEM_PROMPT, type RuleClassifier } from "../src/classify/rules.ts";
import { runScan } from "../src/commands/scan.ts";
import { extractRules, ruleEffect, rulesForTheme } from "../src/domain/team-rules.ts";
import { THEME_SLUGS } from "../src/domain/taxonomy.ts";
import type { Classification } from "../src/domain/types.ts";
import type { Git } from "../src/git.ts";
import type { GraphQL } from "../src/github/graphql.ts";
import type { PullRequestNode } from "../src/github/pull-requests.ts";
import { createCache } from "../src/store/cache.ts";
import { prNode, threadNode } from "./fixtures.ts";

const LOG = `commit 1111111aaaaaaabbbbbbbcccccccdddddddeeee 2026-03-02T10:00:00-03:00

diff --git a/CLAUDE.md b/CLAUDE.md
new file mode 100644
index 0000000..e69de29
--- /dev/null
+++ b/CLAUDE.md
@@ -0,0 +1,22 @@
+# CLAUDE.md
+
+Guia do time para agentes trabalhando neste repositório, leia antes de mudar código.
+
+## Testes
+
+- Toda classe nova tem spec espelho.
+- Use factories,
+  nunca fixtures.
+1. Rode a suíte antes de abrir PR.
+- ok
+- [AGENTS.md](AGENTS.md)
+
+| Comando | O que faz |
+|---|---|
+
+\`\`\`bash
+- npm test roda tudo aqui
+\`\`\`
+---
+name: revisao
+description: use quando for revisar
commit 2222222aaaaaaabbbbbbbcccccccdddddddeeee 2026-05-10T12:00:00Z

diff --git a/.claude/skills/review/SKILL.md b/.claude/skills/review/SKILL.md
new file mode 100644
--- /dev/null
+++ b/.claude/skills/review/SKILL.md
@@ -0,0 +1,2 @@
+- Comentário não afirma fato de outro arquivo sem spec.
+- Use factories, nunca fixtures.
commit 3333333aaaaaaabbbbbbbcccccccdddddddeeee 2026-06-01T12:00:00Z

diff --git a/CLAUDE.md b/CLAUDE.md
index e69de29..f00ba12 100644
--- a/CLAUDE.md
+++ b/CLAUDE.md
@@ -7 +7 @@
-- Toda classe nova tem spec espelho.
+- Toda classe ou módulo novo tem spec espelho.
@@ -10 +10 @@
-1. Rode a suíte antes de abrir PR.
+1. Rode a suíte antes de abrir PR.
`;

describe("extractRules", () => {
  const rules = extractRules(LOG);

  it("keeps bullets, numbered items and prose paragraphs added by each commit, with date and short SHA", () => {
    assert.deepEqual(
      rules.map((rule) => [rule.text, rule.file, rule.sha, rule.addedAt]),
      [
        ["Guia do time para agentes trabalhando neste repositório, leia antes de mudar código.", "CLAUDE.md", "1111111", "2026-03-02T13:00:00.000Z"],
        ["Toda classe nova tem spec espelho.", "CLAUDE.md", "1111111", "2026-03-02T13:00:00.000Z"],
        ["Use factories, nunca fixtures.", "CLAUDE.md", "1111111", "2026-03-02T13:00:00.000Z"],
        ["Rode a suíte antes de abrir PR.", "CLAUDE.md", "1111111", "2026-03-02T13:00:00.000Z"],
        ["Comentário não afirma fato de outro arquivo sem spec.", ".claude/skills/review/SKILL.md", "2222222", "2026-05-10T12:00:00.000Z"],
        ["Toda classe ou módulo novo tem spec espelho.", "CLAUDE.md", "3333333", "2026-06-01T12:00:00.000Z"],
      ],
    );
  });

  it("marks a rule removed when a later commit deletes it, and ignores moves", () => {
    const edited = rules.find((rule) => rule.text === "Toda classe nova tem spec espelho.");
    assert.equal(edited?.removedAt, "2026-06-01T12:00:00.000Z");
    assert.equal(edited?.removedSha, "3333333");
    const moved = rules.find((rule) => rule.text === "Rode a suíte antes de abrir PR.");
    assert.equal(moved?.removedAt, null);
  });

  it("uses the context lines: code inside an existing fence is not a rule, and an edited paragraph replaces the old one", () => {
    const log = `commit 5555555aaaaaaabbbbbbbcccccccdddddddeeee 2026-01-10T00:00:00Z

diff --git a/CLAUDE.md b/CLAUDE.md
new file mode 100644
--- /dev/null
+++ b/CLAUDE.md
@@ -0,0 +1,7 @@
+Toda mudança de comportamento atualiza o README
+com exemplos de comando.
+
+\`\`\`
+src/cli.ts   entrada da CLI
+\`\`\`
+- Funções pequenas e sem efeito colateral.
commit 6666666aaaaaaabbbbbbbcccccccdddddddeeee 2026-02-10T00:00:00Z

diff --git a/CLAUDE.md b/CLAUDE.md
--- a/CLAUDE.md
+++ b/CLAUDE.md
@@ -1,7 +1,9 @@
 Toda mudança de comportamento atualiza o README
 com exemplos de comando.
+e de saída, no mesmo PR.

 \`\`\`
 src/cli.ts   entrada da CLI
+src/commands/scan.ts   o comando scan e o relatório completo
 \`\`\`
 - Funções pequenas e sem efeito colateral.
`;
    const rules = extractRules(log);
    assert.deepEqual(
      rules.map((rule) => [rule.text, rule.sha, rule.removedSha]),
      [
        ["Toda mudança de comportamento atualiza o README com exemplos de comando.", "5555555", "6666666"],
        ["Funções pequenas e sem efeito colateral.", "5555555", null],
        ["Toda mudança de comportamento atualiza o README com exemplos de comando. e de saída, no mesmo PR.", "6666666", null],
      ],
    );
  });

  it("returns nothing for an empty history", () => {
    assert.deepEqual(extractRules(""), []);
  });
});

describe("ruleEffect", () => {
  const at = (date: string, theme: string) => ({ at: `${date}T12:00:00Z`, theme });
  const threads = [
    at("2026-03-01", "n-mais-1"), // outside the 60-day window before
    at("2026-04-10", "n-mais-1"),
    at("2026-04-20", "nomeacao-estilo"),
    at("2026-05-01", "nomeacao-estilo"),
    at("2026-05-30", "nomeacao-estilo"),
    at("2026-06-02", "n-mais-1"),
    at("2026-06-03", "n-mais-1"),
    at("2026-07-01", "nomeacao-estilo"),
    at("2026-07-20", "n-mais-1"),
    at("2026-08-15", "n-mais-1"), // outside the 60-day window after
  ];

  it("compares the theme share in equal windows before and after the rule", () => {
    const effect = ruleEffect({
      theme: "n-mais-1",
      addedAt: "2026-06-01T00:00:00Z",
      since: "2026-01-01T00:00:00Z",
      until: "2026-12-01T00:00:00Z",
      threads,
      minThreads: 4,
    });
    assert.deepEqual(effect, {
      windowDays: 60,
      before: { threads: 4, themeThreads: 1, share: 0.25 },
      after: { threads: 4, themeThreads: 3, share: 0.75 },
      enoughData: true,
    });
  });

  it("clips both windows to the scan window, keeping them the same length", () => {
    const effect = ruleEffect({
      theme: "n-mais-1",
      addedAt: "2026-06-01T00:00:00Z",
      since: "2026-01-01T00:00:00Z",
      until: "2026-06-11T00:00:00Z",
      threads,
      minThreads: 2,
    });
    assert.equal(effect.windowDays, 10);
    assert.deepEqual(effect.before, { threads: 1, themeThreads: 0, share: 0 });
    assert.deepEqual(effect.after, { threads: 2, themeThreads: 2, share: 1 });
    assert.equal(effect.enoughData, false, "the window before has fewer threads than the minimum");
  });

  it("has no data for a rule older than the scan window", () => {
    const effect = ruleEffect({ theme: "n-mais-1", addedAt: "2025-06-01T00:00:00Z", since: "2026-01-01T00:00:00Z", until: "2026-12-01T00:00:00Z", threads });
    assert.equal(effect.windowDays, 0);
    assert.equal(effect.before.threads, 0);
    assert.equal(effect.enoughData, false);
  });
});

describe("rule classifier", () => {
  it("offers every theme, plus outro and nenhum", () => {
    const themeEnum: readonly string[] = RULE_OUTPUT_SCHEMA.properties.itens.items.properties.tema.enum;
    for (const slug of THEME_SLUGS) {
      assert.ok(RULE_SYSTEM_PROMPT.includes(`- ${slug}:`), slug);
      assert.ok(themeEnum.includes(slug), slug);
    }
    assert.ok(themeEnum.includes("outro"));
    assert.ok(themeEnum.includes("nenhum"));
  });

  it("calls claude -p isolated with the rules schema and maps short ids back", async () => {
    let call: { args: string[]; input: string; env: NodeJS.ProcessEnv } | undefined;
    const run: RunCommand = async (_bin, args, input, options) => {
      call = { args, input, env: options.env };
      const itens = [
        { id: "r1", tema: "spec-espelho-faltando", novo_rotulo: "ignored" },
        { id: "r2", tema: "nenhum", novo_rotulo: null },
        { id: "r3", tema: "outro", novo_rotulo: "commit-pequeno" },
        { id: "r9", tema: "n-mais-1", novo_rotulo: null },
        { id: "r4", tema: "inventado", novo_rotulo: null },
      ];
      return { code: 0, stdout: JSON.stringify({ is_error: false, structured_output: { itens } }), stderr: "" };
    };
    const classifier = createClaudeCodeRuleClassifier({ model: "haiku", run, env: { ANTHROPIC_API_KEY: "sk-x" } });
    const result = await classifier.classifyRules([
      { key: "k1", text: "Toda classe nova tem spec espelho.", file: "CLAUDE.md" },
      { key: "k2", text: "Rode npm test antes de abrir PR.", file: "AGENTS.md" },
      { key: "k3", text: "Commits pequenos, um assunto por commit.", file: "AGENTS.md" },
      { key: "k4", text: "Algo que o modelo erra.", file: "AGENTS.md" },
    ]);

    assert.equal(classifier.name, "claude-code:haiku");
    for (const flag of ["-p", "--safe-mode", "--no-session-persistence"]) assert.ok(call?.args.includes(flag), flag);
    assert.equal(call?.args[call.args.indexOf("--tools") + 1], "");
    assert.equal(call?.args[call.args.indexOf("--json-schema") + 1], JSON.stringify(RULE_OUTPUT_SCHEMA));
    assert.equal(call?.args[call.args.indexOf("--system-prompt") + 1], RULE_SYSTEM_PROMPT);
    assert.equal(call?.env.ANTHROPIC_API_KEY, undefined);
    assert.match(call?.input ?? "", /### id: r1\norigem: CLAUDE\.md\nregra:\n    Toda classe nova tem spec espelho\./);
    assert.deepEqual([...result], [
      ["k1", { theme: "spec-espelho-faltando", newLabel: null }],
      ["k2", { theme: null, newLabel: null }],
      ["k3", { theme: "outro", newLabel: "commit-pequeno" }],
    ]);
  });

  it("goes through codex exec with the rules schema when codex is the provider", async () => {
    let call: { args: string[]; input: string; env: NodeJS.ProcessEnv; schema: string } | undefined;
    const run: RunCommand = async (_bin, args, input, options) => {
      const flag = (name: string) => args[args.indexOf(name) + 1]!;
      call = { args, input, env: options.env, schema: readFileSync(flag("--output-schema"), "utf8") };
      writeFileSync(flag("--output-last-message"), JSON.stringify({ itens: [{ id: "r1", tema: "n-mais-1", novo_rotulo: null }] }));
      return { code: 0, stdout: "", stderr: "" };
    };
    const classifier = createCodexRuleClassifier({ model: "gpt-5.1", run, env: { OPENAI_API_KEY: "sk-x" } });
    const result = await classifier.classifyRules([{ key: "k1", text: "Sem N+1 em resolver.", file: "AGENTS.md" }]);

    assert.equal(classifier.name, "codex:gpt-5.1");
    assert.equal(call?.args[0], "exec");
    assert.equal(call?.args[call.args.indexOf("--sandbox") + 1], "read-only");
    assert.deepEqual(JSON.parse(call?.schema ?? "null"), JSON.parse(JSON.stringify(RULE_OUTPUT_SCHEMA)));
    assert.equal(call?.env.OPENAI_API_KEY, undefined);
    assert.ok(call?.input.startsWith(RULE_SYSTEM_PROMPT));
    assert.deepEqual([...result], [["k1", { theme: "n-mais-1", newLabel: null }]]);
    assert.equal(createRuleClassifier("claude", undefined, {}).name, "claude-code:sonnet");
    assert.equal(createRuleClassifier("codex", undefined, {}).name, "codex:default");
  });
});

describe("runScan with Regras do time", () => {
  const RULES_LOG = `commit 4444444aaaaaaabbbbbbbcccccccdddddddeeee 2026-06-01T00:00:00Z

diff --git a/AGENTS.md b/AGENTS.md
new file mode 100644
--- /dev/null
+++ b/AGENTS.md
@@ -0,0 +1,2 @@
+- Toda classe nova tem spec espelho.
+- Rode npm test antes de abrir PR.`;

  /** 20 classified threads before the rule (2 about mirror specs) and 20 after (5). */
  function threadNodes(): PullRequestNode["reviewThreads"]["nodes"] {
    const nodes: PullRequestNode["reviewThreads"]["nodes"] = [];
    const add = (id: string, day: string) => {
      const node = threadNode(id, [["bruno", "comentário"]]);
      for (const comment of node.comments.nodes) comment.createdAt = `${day}T12:00:00Z`;
      nodes.push(node);
    };
    for (let index = 0; index < 20; index += 1) add(index < 2 ? `SPEC-B${index}` : `STYLE-B${index}`, `2026-05-${String(index + 1).padStart(2, "0")}`);
    for (let index = 0; index < 20; index += 1) add(index < 5 ? `SPEC-A${index}` : `STYLE-A${index}`, `2026-06-${String(index + 2).padStart(2, "0")}`);
    return nodes;
  }

  const graphql = (async () => ({
    repository: { pullRequests: { pageInfo: { hasNextPage: false, endCursor: null }, nodes: [prNode(1, "2026-11-20T00:00:00Z", threadNodes())] } },
  })) as GraphQL;

  const classifier: Classifier = {
    name: "fake:model",
    async classify(batch) {
      return new Map(batch.map((item): [string, Classification] => [
        item.thread.id,
        { theme: item.thread.id.startsWith("SPEC") ? "spec-espelho-faltando" : "nomeacao-estilo", newLabel: null, verdict: "sem_resposta" },
      ]));
    },
  };

  function fakeRuleClassifier(): RuleClassifier & { calls: string[][] } {
    const calls: string[][] = [];
    return {
      name: "fake:model",
      calls,
      async classifyRules(batch) {
        calls.push(batch.map((rule) => rule.text));
        return new Map(batch.map((rule) => [rule.key, { theme: rule.text.includes("spec") ? "spec-espelho-faltando" : null, newLabel: null }]));
      },
    };
  }

  function fakeGit(origin: string, log = RULES_LOG): Git & { calls: Array<{ args: string[]; cwd: string }> } {
    const calls: Array<{ args: string[]; cwd: string }> = [];
    const run = (async (args: string[], cwd: string) => {
      calls.push({ args, cwd });
      if (args[0] === "rev-parse") return "/work/api";
      if (args[0] === "remote") return origin;
      if (args[0] === "log") return log;
      throw new Error(`unexpected git ${args.join(" ")}`);
    }) as Git & { calls: Array<{ args: string[]; cwd: string }> };
    run.calls = calls;
    return run;
  }

  const options = {
    repo: { owner: "acme", name: "api" },
    since: new Date("2026-01-01T00:00:00Z"),
    until: new Date("2026-12-01T00:00:00Z"),
    batchSize: 50,
    concurrency: 1,
    reclassify: false,
  };

  it("reports each rule with its theme and the theme share before and after it, and caches the mapping", async () => {
    const dir = await mkdtemp(join(tmpdir(), "apontiq-rules-"));
    try {
      const git = fakeGit("git@github.com:Acme/api.git\n");
      const ruleClassifier = fakeRuleClassifier();
      const deps = { graphql, classifier, cache: createCache(dir), log: () => {}, rules: { git, cwd: "/work/api/src", classifier: ruleClassifier } };
      const report = await runScan(options, deps);

      assert.ok(git.calls.some((call) => call.args[0] === "log" && call.cwd === "/work/api"), "git log runs at the repository root");
      assert.equal(report.teamRules?.available, true);
      if (!report.teamRules?.available) return;
      assert.equal(report.teamRules.windowDays, 60);
      assert.equal(report.teamRules.minThreads, 20);
      const [spec, npm] = report.teamRules.rules;
      assert.equal(spec?.text, "Toda classe nova tem spec espelho.");
      assert.equal(spec?.theme, "spec-espelho-faltando");
      assert.equal(spec?.file, "AGENTS.md");
      assert.equal(spec?.sha, "4444444");
      assert.equal(spec?.addedAt, "2026-06-01T00:00:00.000Z");
      assert.deepEqual(spec?.effect, {
        windowDays: 60,
        before: { threads: 20, themeThreads: 2, share: 0.1 },
        after: { threads: 20, themeThreads: 5, share: 0.25 },
        enoughData: true,
      });
      assert.equal(npm?.theme, null);
      assert.equal(npm?.effect, null, "a text that is not a rule about code has no effect");
      assert.deepEqual(rulesForTheme(report.teamRules.rules, "spec-espelho-faltando").map((rule) => rule.text), ["Toda classe nova tem spec espelho."]);

      const stored = JSON.parse(await readFile(join(dir, "rule-classifications.json"), "utf8"));
      assert.equal(Object.keys(stored).length, 2);
      assert.equal(Object.values<{ taxonomyVersion: number }>(stored)[0]?.taxonomyVersion, 1);

      ruleClassifier.calls.length = 0;
      const again = await runScan(options, deps);
      assert.deepEqual(ruleClassifier.calls, [], "cached rules are not sent again");
      assert.equal(again.teamRules?.available && again.teamRules.rules[0]?.theme, "spec-espelho-faltando");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("says a local clone is needed when the origin is another repository or there is no repository", async () => {
    const dir = await mkdtemp(join(tmpdir(), "apontiq-rules-"));
    try {
      const otherClone = fakeGit("https://github.com/acme/web.git");
      const outside: Git = async () => {
        throw new Error("fatal: not a git repository");
      };
      for (const git of [otherClone, outside]) {
        const report = await runScan(options, { graphql, classifier, cache: createCache(dir), log: () => {}, rules: { git, cwd: "/tmp", classifier: fakeRuleClassifier() } });
        assert.equal(report.teamRules?.available, false);
        assert.match(report.teamRules?.available === false ? report.teamRules.reason : "", /clone local de acme\/api/);
        assert.equal(report.classified, 40, "the rest of the scan goes on");
      }
      assert.ok(!otherClone.calls.some((call) => call.args[0] === "log"));
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("does not break when the repository has none of the rules files", async () => {
    const dir = await mkdtemp(join(tmpdir(), "apontiq-rules-"));
    try {
      const ruleClassifier = fakeRuleClassifier();
      const report = await runScan(options, { graphql, classifier, cache: createCache(dir), log: () => {}, rules: { git: fakeGit("git@github.com:acme/api.git", ""), cwd: "/work/api", classifier: ruleClassifier } });
      assert.deepEqual(report.teamRules?.available && report.teamRules.rules, []);
      assert.deepEqual(ruleClassifier.calls, []);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { extractRules, RULE_LOG_ARGS, RULE_PATHSPECS } from "../src/domain/team-rules.ts";
import type { Git } from "../src/git.ts";
import { loadTeamRules } from "../src/rules/load-team-rules.ts";

const AREA_RULE = `---
paths:
  - "src/main.ts"
  - "src/commands/**"
description: >
  Regras de saída da CLI, lidas quando o Claude abre um arquivo da área.
---

# Saída da CLI

- Erro para o usuário sai pela tabela de mensagens.
`;

function added(file: string, content: string, sha: string): string {
  const lines = content.replace(/\n$/, "").split("\n");
  return `commit ${sha}aaaaaaabbbbbbbcccccccdddddddeeee 2026-03-02T10:00:00Z\n\ndiff --git a/${file} b/${file}\nnew file mode 100644\n--- /dev/null\n+++ b/${file}\n@@ -0,0 +1,${lines.length} @@\n${lines.map((line) => `+${line}`).join("\n")}\n`;
}

describe("team rules from .claude/rules/", () => {
  it("asks git for the rules by area, nested folders included", () => {
    assert.ok(RULE_PATHSPECS.includes(":(glob).claude/rules/**/*.md"));
    assert.ok(RULE_LOG_ARGS.includes(":(glob).claude/rules/**/*.md"));
  });

  it("reads the rule and leaves the front matter out", () => {
    const rules = extractRules(added(".claude/rules/saida-da-cli.md", AREA_RULE, "1111111"));
    assert.deepEqual(
      rules.map((rule) => [rule.file, rule.text]),
      [[".claude/rules/saida-da-cli.md", "Erro para o usuário sai pela tabela de mensagens."]],
    );
  });

  it("leaves the front matter of a skill out too", () => {
    const skill = `---\nname: review\ndescription: >\n  Use esta skill quando for revisar um pull request do time.\n---\n\n- Comentário não afirma fato de outro arquivo sem spec.\n`;
    const rules = extractRules(added(".claude/skills/review/SKILL.md", skill, "2222222"));
    assert.deepEqual(rules.map((rule) => rule.text), ["Comentário não afirma fato de outro arquivo sem spec."]);
  });

  it("keeps reading a file whose first line is a rule, and one whose opening --- never closes", () => {
    const plain = extractRules(added("CLAUDE.md", "- Toda migration precisa ser reversível.\n", "3333333"));
    assert.deepEqual(plain.map((rule) => rule.text), ["Toda migration precisa ser reversível."]);
    const open = extractRules(added("CLAUDE.md", "---\n\n- Toda migration precisa ser reversível.\n", "4444444"));
    assert.deepEqual(open.map((rule) => rule.text), ["Toda migration precisa ser reversível."]);
  });

  it("skips a front matter with CRLF line endings, and an empty one", () => {
    const crlf = extractRules(added("CLAUDE.md", "---\r\npaths:\r\n  - \"src/main.ts\"\r\n---\r\n\r\n- Toda migration precisa ser reversível.\r\n", "6666666"));
    assert.deepEqual(crlf.map((rule) => rule.text), ["Toda migration precisa ser reversível."]);
    const empty = extractRules(added("CLAUDE.md", "---\n---\n\n- Toda migration precisa ser reversível.\n", "7777777"));
    assert.deepEqual(empty.map((rule) => rule.text), ["Toda migration precisa ser reversível."]);
  });

  it("loads the rule through the history the pathspec asks git for", async () => {
    const asked: string[][] = [];
    const git: Git = async (args) => {
      asked.push(args);
      if (args.join(" ") === "rev-parse --show-toplevel") return "/work/api";
      if (args.join(" ") === "remote get-url origin") return "git@github.com:acme/api.git";
      if (args.join(" ") === RULE_LOG_ARGS.join(" ")) return added(".claude/rules/api/erros.md", "- Toda rota nova devolve o erro no formato do envelope.\n", "5555555");
      throw new Error(`unexpected git ${args.join(" ")}`);
    };
    const loaded = await loadTeamRules(
      { repo: { owner: "acme", name: "api" }, cwd: "/work/api" },
      { git, classifier: null, cache: { loadRuleClassifications: async () => ({}), saveRuleClassifications: async () => {} }, log: () => {}, language: "en" },
    );
    assert.ok(loaded.available);
    assert.deepEqual(
      loaded.rules.map((rule) => [rule.file, rule.text]),
      [[".claude/rules/api/erros.md", "Toda rota nova devolve o erro no formato do envelope."]],
    );
    const log = asked.find((args) => args.includes("log"));
    assert.ok(log?.includes(":(glob).claude/rules/**/*.md"));
  });
});

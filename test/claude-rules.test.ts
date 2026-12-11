import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { extractRules, RULE_LOG_ARGS, RULE_PATHSPECS } from "../src/domain/team-rules.ts";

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

  it("finds a rule added under .claude/rules/ in a real history", () => {
    const root = mkdtempSync(join(tmpdir(), "apontiq-rules-"));
    const git = (...args: string[]) =>
      execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false", ...args], { cwd: root, encoding: "utf8" });
    const write = (file: string, content: string) => {
      mkdirSync(dirname(join(root, file)), { recursive: true });
      writeFileSync(join(root, file), content);
    };
    try {
      git("init", "-q");
      write(".claude/rules/saida-da-cli.md", AREA_RULE);
      write(".claude/rules/api/erros.md", "- Toda rota nova devolve o erro no formato do envelope.\n");
      write(".claude/rules/notas.txt", "- Este arquivo não é markdown, então fica fora.\n");
      write("docs/guia.md", "- Este arquivo fica fora das Regras do time.\n");
      git("add", "-A");
      git("commit", "-q", "-m", "rules");
      const rules = extractRules(git(...RULE_LOG_ARGS));
      assert.deepEqual(
        rules.map((rule) => [rule.file, rule.text]).sort(),
        [
          [".claude/rules/api/erros.md", "Toda rota nova devolve o erro no formato do envelope."],
          [".claude/rules/saida-da-cli.md", "Erro para o usuário sai pela tabela de mensagens."],
        ],
      );
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

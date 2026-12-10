import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { extractRules, RULE_LOG_ARGS } from "../src/domain/team-rules.ts";
import { parseRepoSlug } from "../src/github/repo.ts";
import { renderResolveMarkdown } from "../src/report/resolve-markdown.ts";
import type { ResolveBrief } from "../src/report/resolve.ts";

describe("rules log call", () => {
  it("fixes the diff prefixes and asks for unquoted paths", () => {
    assert.ok(RULE_LOG_ARGS.includes("--src-prefix=a/"));
    assert.ok(RULE_LOG_ARGS.includes("--dst-prefix=b/"));
    const config = RULE_LOG_ARGS.indexOf("core.quotePath=false");
    assert.equal(RULE_LOG_ARGS[config - 1], "-c");
    assert.ok(config < RULE_LOG_ARGS.indexOf("log"), "-c is a global option, so it comes before the subcommand");
  });

  it("reads the a/ and b/ header the fixed prefixes produce, accented path included", () => {
    const log = `commit 1111111aaaaaaabbbbbbbcccccccdddddddeeee 2026-03-02T10:00:00Z

diff --git a/docs/área/CLAUDE.md b/docs/área/CLAUDE.md
--- /dev/null
+++ b/docs/área/CLAUDE.md
@@ -0,0 +1,1 @@
+- Toda migration precisa ser reversível.
`;
    assert.deepEqual(extractRules(log).map((rule) => rule.file), ["docs/área/CLAUDE.md"]);
  });

  it("tracks the same rule in two files independently", () => {
    const text = "Toda migration precisa ser reversível.";
    const header = (sha: string, date: string) => `commit ${sha}aaaaaaabbbbbbbcccccccdddddddeeee ${date}\n\n`;
    const log =
      header("1111111", "2026-03-02T10:00:00Z") +
      `diff --git a/AGENTS.md b/AGENTS.md\n--- /dev/null\n+++ b/AGENTS.md\n@@ -0,0 +1,1 @@\n+- ${text}\n` +
      `diff --git a/CLAUDE.md b/CLAUDE.md\n--- /dev/null\n+++ b/CLAUDE.md\n@@ -0,0 +1,1 @@\n+- ${text}\n` +
      header("2222222", "2026-04-02T10:00:00Z") +
      `diff --git a/AGENTS.md b/AGENTS.md\n--- a/AGENTS.md\n+++ b/AGENTS.md\n@@ -1,1 +0,0 @@\n-- ${text}\n`;

    const rules = extractRules(log);
    assert.equal(rules.length, 2);
    const agents = rules.find((rule) => rule.file === "AGENTS.md")!;
    const claude = rules.find((rule) => rule.file === "CLAUDE.md")!;
    assert.equal(agents.removedAt, "2026-04-02T10:00:00.000Z");
    assert.equal(claude.removedAt, null, "still in force in the other file");
  });
});

describe("parseRepoSlug path safety", () => {
  it("rejects . and .. as owner or name", () => {
    for (const slug of ["../..", "../api", "acme/..", "./api", "acme/."]) {
      assert.throws(() => parseRepoSlug(slug), /Repositório inválido/, slug);
    }
    assert.deepEqual(parseRepoSlug("acme/api.v2"), { owner: "acme", name: "api.v2" });
  });
});

describe("resolve brief quoting", () => {
  it("quotes every line of a comment, whatever the line break", () => {
    const brief: ResolveBrief = {
      schemaVersion: 2,
      repo: "acme/api",
      pullRequest: { number: 7, title: "t", url: "https://github.com/acme/api/pull/7", state: "OPEN", author: "ana", headSha: "f00d", headRefName: "feat-x" },
      classifiers: [],
      summary: { items: 1, threads: 1, files: 1, graves: 0 },
      items: [
        {
          ids: ["a-1"], theme: null, grave: false, severity: null, path: "app/a.rb", line: 3,
          threads: [{
            id: "a-1", threadId: "T1", url: "https://github.com/acme/api/pull/7#discussion_r1", reviewer: "bot", reviewerKind: "bot", line: 3, originalLine: 3,
            comment: "primeira\rsegunda\u2028terceira\r\nquarta\u2029quinta\u0085sexta", replies: 0, severity: null, duplicateOf: null,
          }],
        },
      ],
    };
    const markdown = renderResolveMarkdown(brief, "pt-BR");
    assert.ok(markdown.includes("  > primeira\n  > segunda\n  > terceira\n  > quarta\n  > quinta\n  > sexta\n"), markdown);
    assert.doesNotMatch(markdown, /[\r\u2028\u2029\u0085]/);
  });
});

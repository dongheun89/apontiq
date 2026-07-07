import test from "node:test";
import assert from "node:assert/strict";
import { highlightCode, normalizeHighlightLanguage } from "../src/syntax-highlight.js";
import { renderReviewDoc } from "../src/render-review.js";

test("highlightCode highlights known languages after escaping code", () => {
  const html = highlightCode("def call\n  puts \"<x>\"\nend", "ruby");

  assert.match(html, /hl-keyword/);
  assert.match(html, /hl-string/);
  assert.match(html, /&lt;x&gt;/);
  assert.doesNotMatch(html, /"<x>"/);
});

test("highlightCode falls back to escaped plain text for unknown languages", () => {
  const html = highlightCode("<img src=x onerror=alert(1)>", "made-up-lang");

  assert.equal(html, "&lt;img src=x onerror=alert(1)&gt;");
  assert.doesNotMatch(html, /hl-token/);
});

test("normalizeHighlightLanguage maps supported aliases", () => {
  assert.equal(normalizeHighlightLanguage("rb"), "ruby");
  assert.equal(normalizeHighlightLanguage("tsx"), "typescript");
  assert.equal(normalizeHighlightLanguage("zsh"), "shell");
  assert.equal(normalizeHighlightLanguage("unknown"), "");
});

test("renderReviewDoc applies syntax highlight to suggestions without changing review data contract", () => {
  const data = {
    title: "Review de exemplo",
    findings: [
      {
        severity: "medium",
        title: "Sugestão Ruby",
        body: "Use um método menor.",
        suggestion: {
          language: "ruby",
          code: "def call\n  puts \"<x>\"\nend",
        },
      },
      {
        severity: "low",
        title: "Linguagem desconhecida",
        body: "Ainda deve escapar.",
        suggestion: {
          language: "unknown",
          code: "<script>alert(1)</script>",
        },
      },
    ],
  };

  const html = renderReviewDoc(data);
  assert.match(html, /language-ruby/);
  assert.match(html, /hl-keyword/);
  assert.match(html, /&lt;x&gt;/);
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.doesNotMatch(html, /<script>alert/);
});

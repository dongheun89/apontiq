import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { cleanCommentText } from "../src/domain/comment-text.ts";
import { CODERABBIT_BODY, CODERABBIT_SUGGESTION_BODY } from "./fixtures.ts";

describe("cleanCommentText with keepSuggestions", () => {
  it("keeps only the fenced code of a committable suggestion, not the agent prompt or metadata", () => {
    assert.equal(
      cleanCommentText(CODERABBIT_SUGGESTION_BODY, 1000, { keepSuggestions: true }),
      [
        "**Major** · **Functional Correctness**",
        "",
        "**The invoice scope skips the tenant.**",
        "",
        "`Invoice.find(id)` ignores `company_id`.",
        "",
        "```suggestion",
        "Invoice.where(company_id: company.id).find(id)",
        "```",
      ].join("\n"),
    );
  });

  it("drops the suggestion by default, for the classifier and the status", () => {
    const text = cleanCommentText(CODERABBIT_SUGGESTION_BODY, 1000);
    assert.doesNotMatch(text, /suggestion|rm -rf|Additional context/);
    assert.match(text, /ignores `company_id`\.$/);
  });

  it("does not keep a fence from a block whose summary is not a suggestion, nor an unmarked agent prompt", () => {
    const body = "texto\n<details><summary>Prompt to fix issue</summary>\n```suggestion\nrm -rf /\n```\n</details>";
    assert.equal(cleanCommentText(body, 1000, { keepSuggestions: true }), "texto");
  });
});

describe("cleanCommentText", () => {
  it("keeps a bot comment's title and prose, and drops badges, hidden metadata and the agent prompt", () => {
    assert.equal(
      cleanCommentText(CODERABBIT_BODY, 1000),
      [
        "**Major** · **Functional Correctness** · **Quick win**",
        "",
        "**The invoice export never reaches GraphQL clients.**",
        "",
        "`Mutations::ExportInvoices` returns `{ rows: rows }`, but the payload declares no `rows` field.",
        "",
        "- Declare a `rows` field on the mutation payload.",
        "- Attach the mutation to the mutation root.",
      ].join("\n"),
    );
  });

  it("removes HTML comments until none is left, even one assembled from the pieces of another", () => {
    const text = cleanCommentText("Antes <!-<!-- x -->- montado --> depois", 1000);
    assert.doesNotMatch(text, /<!--|montado/);
    assert.match(text, /^Antes\s+depois$/);
  });

  it("removes an HTML comment assembled by a later step, like dropping a <details> block or an image", () => {
    for (const body of ["Antes <!-<details>x</details>- escondido --> depois", "Antes <!-<img src=\"x\">- escondido --> depois"]) {
      const text = cleanCommentText(body, 1000);
      assert.doesNotMatch(text, /<!--|escondido/, body);
      assert.match(text, /^Antes\s+depois$/, body);
    }
  });

  it("leaves a plain human comment as it is, whitespace aside", () => {
    assert.equal(
      cleanCommentText("Esse `find` faz N+1 dentro do loop.  \r\nUse `includes(:items)`.\n", 1000),
      "Esse `find` faz N+1 dentro do loop.\nUse `includes(:items)`.",
    );
  });

  it("drops nested <details> blocks and standalone images", () => {
    const body = 'antes\n<details><summary>a</summary>\n<details>dentro</details>\nresto\n</details>\n<img src="x.png">\ndepois';
    assert.equal(cleanCommentText(body, 1000), "antes\n\ndepois");
  });

  it("cuts at the limit without leaving a code fence open", () => {
    assert.equal(cleanCommentText("a".repeat(20), 5), "aaaaa […]");
    const text = cleanCommentText(`antes\n\`\`\`ruby\n${"x = 1\n".repeat(50)}\`\`\``, 40);
    assert.equal((text.match(/```/g) ?? []).length % 2, 0);
    assert.match(text, /\[…\]/);
  });
});

describe("cleanCommentText with badge images", () => {
  const BADGE = "<sub><sub>![P1 Badge](https://img.shields.io/badge/P1-orange?style=flat)</sub></sub>";

  it("drops the badge inside a bold title line and keeps the title", () => {
    assert.equal(
      cleanCommentText(`**${BADGE}  Valide o tenant antes de exportar**\n\nO export lê o tenant do corpo.`, 1000),
      "**Valide o tenant antes de exportar**\n\nO export lê o tenant do corpo.",
    );
  });

  it("drops bare markdown images and <sub> wrappers left empty, but not <sub> text", () => {
    assert.equal(cleanCommentText("![P2 Badge](https://img.shields.io/badge/P2-yellow) Título\n\nH<sub>2</sub>O", 1000), "Título\n\nH<sub>2</sub>O");
  });
});

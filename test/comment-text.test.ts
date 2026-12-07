import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { cleanCommentText } from "../src/domain/comment-text.ts";
import { CODERABBIT_BODY } from "./fixtures.ts";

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

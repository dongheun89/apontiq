import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

const ROOT = new URL("../", import.meta.url);
const DOCS = ["README.md", "README.pt-BR.md", "site/github-action.md", "site/pt-BR/github-action.md"];
const { version } = JSON.parse(readFileSync(new URL("package.json", ROOT), "utf8")) as { version: string };

/** Every `douglaskurotaki/apontiq@<ref>` in the text, with the `# vX.Y.Z` comment that may follow it. */
function actionRefs(text: string): { ref: string; comment: string | undefined }[] {
  return [...text.matchAll(/douglaskurotaki\/apontiq@([^\s`'"]+)(?:[ \t]+#[ \t]*(\S+))?/g)].map((match) => ({
    ref: match[1]!,
    comment: match[2],
  }));
}

describe("Action examples in the docs", () => {
  for (const doc of DOCS) {
    it(`${doc} pins the Action to the package version or to a commit SHA`, () => {
      const refs = actionRefs(readFileSync(new URL(doc, ROOT), "utf8"));
      assert.ok(refs.length > 0, `${doc} has no douglaskurotaki/apontiq@<ref>`);
      for (const { ref, comment } of refs) {
        if (/^[0-9a-f]{40}$/.test(ref)) {
          assert.match(comment ?? "", /^v\d+\.\d+\.\d+$/, `${doc}: the SHA ${ref} needs a "# vX.Y.Z" comment`);
        } else {
          assert.equal(ref, `v${version}`, `${doc}: @${ref} must be the package version, v${version}`);
        }
      }
    });
  }
});

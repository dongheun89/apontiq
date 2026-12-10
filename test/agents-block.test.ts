import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { BLOCK_END, BLOCK_START, upsertMarkedBlock } from "../src/domain/agents-block.ts";

const BLOCK = `${BLOCK_START}\n## Apontiq\n\nRode o preflight.\n${BLOCK_END}`;

describe("upsertMarkedBlock", () => {
  it("creates the file with only the block when there is no file", () => {
    assert.equal(upsertMarkedBlock(null, BLOCK, "pt-BR"), `${BLOCK}\n`);
  });

  it("treats an empty file like a missing one", () => {
    assert.equal(upsertMarkedBlock("\n\n", BLOCK, "pt-BR"), `${BLOCK}\n`);
  });

  it("appends the block after the existing content, untouched", () => {
    const existing = "# Repository Guidelines\n\n- Use two spaces.\n";
    assert.equal(upsertMarkedBlock(existing, BLOCK, "pt-BR"), `# Repository Guidelines\n\n- Use two spaces.\n\n${BLOCK}\n`);
  });

  it("replaces an old block in place and keeps what is around it", () => {
    const existing = `# Guia\n\nAntes.\n\n${BLOCK_START}\nTexto antigo.\n${BLOCK_END}\n\n## Depois\n\nFim.\n`;
    assert.equal(upsertMarkedBlock(existing, BLOCK, "pt-BR"), `# Guia\n\nAntes.\n\n${BLOCK}\n\n## Depois\n\nFim.\n`);
  });

  it("is idempotent: a second upsert returns the same text", () => {
    const once = upsertMarkedBlock("# Guia\n", BLOCK, "pt-BR");
    assert.equal(upsertMarkedBlock(once, BLOCK, "pt-BR"), once);
  });

  for (const [name, existing] of [
    ["start without end", `# Guia\n\n${BLOCK_START}\nmeio\n`],
    ["end without start", `# Guia\n\nmeio\n${BLOCK_END}\n`],
    ["end before start", `${BLOCK_END}\nmeio\n${BLOCK_START}\n`],
    ["two blocks", `${BLOCK}\n\n${BLOCK}\n`],
  ] as const) {
    it(`refuses malformed markers (${name}) with a clear error`, () => {
      assert.throws(() => upsertMarkedBlock(existing, BLOCK, "pt-BR"), /marcadores do apontiq/);
    });
  }

  it("refuses malformed markers in English", () => {
    assert.throws(() => upsertMarkedBlock(`${BLOCK}\n\n${BLOCK}\n`, BLOCK, "en"), {
      message: `the apontiq markers are malformed (2 ${BLOCK_START}, 2 ${BLOCK_END}). Fix them by hand: leave one ${BLOCK_START} followed by one ${BLOCK_END}, or delete both, and run it again.`,
    });
  });
});

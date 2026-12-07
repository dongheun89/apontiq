import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { extractChangelogSection } from "../scripts/changelog-section.ts";

const CHANGELOG = `# Changelog

## [Não lançado]

### Adicionado

- Coisa nova.

## [0.2.0] - 2026-12-10

### Corrigido

- Bug.

## [0.1.0] - 2026-12-01

- Primeira versão.
`;

describe("extractChangelogSection", () => {
  it("returns only the body of the requested version", () => {
    assert.equal(extractChangelogSection(CHANGELOG, "0.2.0"), "### Corrigido\n\n- Bug.");
  });

  it("reads the last section until the end of the file", () => {
    assert.equal(extractChangelogSection(CHANGELOG, "0.1.0"), "- Primeira versão.");
  });

  it("does not match a version prefix", () => {
    assert.throws(() => extractChangelogSection(CHANGELOG, "0.2"), /0\.2/);
  });

  it("fails clearly when the version has no section", () => {
    assert.throws(() => extractChangelogSection(CHANGELOG, "9.9.9"), /não tem uma seção "## \[9\.9\.9\]"/);
  });

  it("fails when the section is empty", () => {
    assert.throws(() => extractChangelogSection("## [1.0.0]\n\n## [0.9.0]\n- x\n", "1.0.0"), /vazia/);
  });
});

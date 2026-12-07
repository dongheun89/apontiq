import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { findingShortId, findingStateOf, findingSummary, groupDuplicates } from "../src/domain/finding.ts";
import { CODERABBIT_BODY, comment, pullRequest, thread } from "./fixtures.ts";

const SHA = "a1b2c3d4e5f60718293a4b5c6d7e8f9012345678";

describe("findingStateOf", () => {
  const open = pullRequest(5, [], { state: "OPEN", mergedAt: null });
  const merged = pullRequest(5, []);

  it("is pendente on an open PR where a merged PR would say ignorado", () => {
    const t = thread([comment("coderabbitai", "N+1 aqui")]);
    assert.equal(findingStateOf(t, open), "pendente");
    assert.equal(findingStateOf(t, merged), "ignorado");
    assert.equal(findingStateOf(t, { ...open, state: "CLOSED" }), "pendente");
  });

  it("keeps the mechanical-first order of ADR-0005 on an open PR", () => {
    const fixed = thread([comment("bot", "N+1"), comment("ana", `feito em ${SHA.slice(0, 7)}`)]);
    assert.equal(findingStateOf(fixed, open, "recusa"), "corrigido");
    const refused = thread([comment("bot", "N+1"), comment("ana", "não vale, lote pequeno")]);
    assert.equal(findingStateOf(refused, open, "recusa"), "recusado");
    assert.equal(findingStateOf(thread([comment("bot", "x")], { isResolved: true }), open), "resolvido_sem_registro");
    assert.equal(findingStateOf(thread([comment("bot", "x")], { isOutdated: true }), open), "alterado_sem_registro");
    const ambiguous = thread([comment("bot", "x"), comment("ana", "hmm")]);
    assert.equal(findingStateOf(ambiguous, open, "ambigua"), "pendente");
  });
});

describe("groupDuplicates", () => {
  const at = (id: string, theme: string | null, path: string, line: number | null) => ({ id, theme, path, line });
  const ids = (groups: Array<Array<{ id: string }>>) => groups.map((group) => group.map((finding) => finding.id));

  it("groups same theme, same file and lines within 10", () => {
    const groups = groupDuplicates([
      at("a", "n-mais-1", "app/x.rb", 10),
      at("b", "n-mais-1", "app/x.rb", 20),
      at("c", "n-mais-1", "app/x.rb", 31),
    ]);
    assert.deepEqual(ids(groups), [["a", "b"], ["c"]]);
  });

  it("chains neighbours: a group holds every finding linked by a ±10 step", () => {
    const groups = groupDuplicates([
      at("a", "n-mais-1", "app/x.rb", 1),
      at("c", "n-mais-1", "app/x.rb", 19),
      at("b", "n-mais-1", "app/x.rb", 10),
    ]);
    assert.deepEqual(ids(groups), [["a", "c", "b"]]);
  });

  it("never groups different files, different themes or unclassified findings", () => {
    const groups = groupDuplicates([
      at("a", "n-mais-1", "app/x.rb", 10),
      at("b", "n-mais-1", "app/y.rb", 10),
      at("c", "sem-teto", "app/x.rb", 10),
      at("d", null, "app/x.rb", 10),
      at("e", null, "app/x.rb", 10),
    ]);
    assert.deepEqual(ids(groups), [["a"], ["b"], ["c"], ["d"], ["e"]]);
  });

  it("never groups a finding without a line (outdated or file-level)", () => {
    const groups = groupDuplicates([
      at("a", "nomeacao-estilo", "app/x.rb", null),
      at("b", "nomeacao-estilo", "app/x.rb", 3),
      at("c", "nomeacao-estilo", "app/x.rb", null),
    ]);
    assert.deepEqual(ids(groups), [["a"], ["b"], ["c"]]);
  });

  it("returns nothing for no findings", () => {
    assert.deepEqual(groupDuplicates([]), []);
  });
});

describe("findingShortId", () => {
  it("is a short, stable hex id derived from the thread node id", () => {
    const id = findingShortId("PRRT_kwDOQbR1as5k3Z9q");
    assert.match(id, /^[0-9a-f]{7}$/);
    assert.equal(findingShortId("PRRT_kwDOQbR1as5k3Z9q"), id);
    assert.notEqual(findingShortId("PRRT_kwDOQbR1as5k3Z9r"), id);
  });
});

describe("findingSummary", () => {
  it("prefers the bold title bots put under their badge line", () => {
    const body = "_⚠️ Potential issue_ | _🟠 Major_\n\n**Valide o `--since` antes de buscar.**\n\nTexto longo.";
    assert.equal(findingSummary(body), "Valide o `--since` antes de buscar.");
  });

  it("skips the badge line of a CodeRabbit comment and takes its bold title, not HTML", () => {
    assert.equal(findingSummary(CODERABBIT_BODY), "The invoice export never reaches GraphQL clients.");
  });

  it("takes the title of a bold line whose badge is a <sub> image", () => {
    const body = "**<sub><sub>![P1 Badge](https://img.shields.io/badge/P1-orange?style=flat)</sub></sub>  Valide o tenant antes de exportar**\n\nO export lê o tenant do corpo da requisição.";
    assert.equal(findingSummary(body), "Valide o tenant antes de exportar");
  });

  it("skips lines left with no text once badges are gone", () => {
    assert.equal(findingSummary('<img src="x.svg">\n\nUse `includes` aqui.'), "Use `includes` aqui.");
  });

  it("falls back to the first line with text, without markdown markers", () => {
    assert.equal(findingSummary("\n\n> N+1 aqui no loop\nmais"), "N+1 aqui no loop");
    assert.equal(findingSummary("## Falta teste"), "Falta teste");
    assert.equal(findingSummary(""), "");
  });

  it("cuts long lines", () => {
    const summary = findingSummary("x".repeat(300));
    assert.equal(summary.length, 120);
    assert.ok(summary.endsWith("…"));
  });
});

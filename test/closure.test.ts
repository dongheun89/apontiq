import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { citesPrCommit, closureOf, reviewerKind } from "../src/domain/closure.ts";
import { comment, thread } from "./fixtures.ts";

const SHAS = ["a1b2c3d4e5f60718293a4b5c6d7e8f9012345678"];

describe("reviewerKind", () => {
  it("tells bots, the PR author and peers apart", () => {
    assert.equal(reviewerKind(comment("coderabbitai", "x", { authorIsBot: true }), "ana"), "bot");
    assert.equal(reviewerKind(comment("renovate[bot]", "x"), "ana"), "bot");
    assert.equal(reviewerKind(comment("ana", "x"), "ana"), "self");
    assert.equal(reviewerKind(comment("bruno", "x"), "ana"), "peer");
  });
});

describe("citesPrCommit", () => {
  it("matches short SHAs, full SHAs and commit URLs of the PR", () => {
    assert.equal(citesPrCommit("Corrigido em a1b2c3d", SHAS), true);
    assert.equal(citesPrCommit("fixed: A1B2C3D4E5F60718293A4B5C6D7E8F9012345678", SHAS), true);
    assert.equal(citesPrCommit("https://github.com/acme/api/pull/1/commits/a1b2c3d4e5f6", SHAS), true);
  });

  it("ignores hex that is not a commit of the PR", () => {
    assert.equal(citesPrCommit("Corrigido em ffffff0", SHAS), false);
    assert.equal(citesPrCommit("cor #abc123 no css", SHAS), false);
  });
});

describe("closureOf", () => {
  it("is corrigido when a reply cites a PR commit, whatever the verdict", () => {
    const t = thread([comment("bot", "N+1 aqui"), comment("ana", "Feito em a1b2c3d")]);
    assert.equal(closureOf(t, SHAS, "ambigua"), "corrigido");
  });

  it("uses the verdict for replies without a SHA", () => {
    const t = thread([comment("bot", "N+1 aqui"), comment("ana", "não vou mudar, o lote é pequeno")]);
    assert.equal(closureOf(t, SHAS, "recusa"), "recusado");
    assert.equal(closureOf(t, SHAS, "aceite"), "corrigido");
  });

  it("falls back to the thread flags when nobody decided", () => {
    const opening = comment("bot", "N+1 aqui");
    assert.equal(closureOf(thread([opening], { isResolved: true }), SHAS), "resolvido_sem_registro");
    assert.equal(closureOf(thread([opening], { isOutdated: true }), SHAS), "alterado_sem_registro");
    assert.equal(closureOf(thread([opening]), SHAS), "ignorado");
    assert.equal(closureOf(thread([opening, comment("ana", "?")]), SHAS, "ambigua"), "ignorado");
  });

  it("ignores a verdict on a thread with no replies", () => {
    assert.equal(closureOf(thread([comment("bot", "N+1 aqui")]), SHAS, "aceite"), "ignorado");
  });
});

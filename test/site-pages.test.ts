import assert from "node:assert/strict";
import { existsSync, readdirSync } from "node:fs";
import { describe, it } from "node:test";
import { fileOf, oldAddress, PAGES, redirectHtml, translationOf } from "../site/.vitepress/pages.ts";

const SITE = new URL("../site/", import.meta.url);

function markdownFiles(dir: URL, prefix = ""): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.name === "node_modules" || entry.name.startsWith(".")) return [];
    if (entry.isDirectory()) return markdownFiles(new URL(`${entry.name}/`, dir), `${prefix}${entry.name}/`);
    return entry.name.endsWith(".md") ? [`${prefix}${entry.name}`] : [];
  });
}

describe("site pages", () => {
  it("has every page of the table in English and in pt-BR", () => {
    for (const page of PAGES) {
      assert.ok(existsSync(new URL(fileOf(page.en), SITE)), `missing English page site/${fileOf(page.en)}`);
      assert.ok(existsSync(new URL(fileOf(page.pt), SITE)), `missing pt-BR page site/${fileOf(page.pt)}`);
    }
  });

  it("has no page outside the table, so none lacks the other language", () => {
    const listed = new Set(PAGES.flatMap((page) => [fileOf(page.en), fileOf(page.pt)]));
    assert.deepEqual(markdownFiles(SITE).filter((file) => !listed.has(file)), []);
  });

  it("links each page to the same page in the other language, though the slugs differ", () => {
    assert.equal(translationOf("guide/getting-started.md", "pt"), "/pt-BR/guia/comecar");
    assert.equal(translationOf("pt-BR/guia/comecar.md", "en"), "/guide/getting-started");
    assert.equal(translationOf("commands/index.md", "pt"), "/pt-BR/comandos/");
    assert.equal(translationOf("pt-BR/index.md", "en"), "/");
    assert.equal(translationOf("index.md", "pt"), "/pt-BR/");
    assert.equal(translationOf("pt-BR/github-action.md", "en"), "/github-action");
    assert.equal(translationOf("pt-BR/rascunho.md", "en"), null);
  });

  it("keeps the old pt-BR address of each page whose English slug differs", () => {
    const scan = PAGES.find((page) => page.en === "/commands/scan")!;
    assert.equal(oldAddress(scan), "/comandos/scan");
    assert.equal(oldAddress(PAGES.find((page) => page.en === "/commands/")!), "/comandos/");
    for (const en of ["/", "/github-action", "/roadmap"]) {
      assert.equal(oldAddress(PAGES.find((page) => page.en === en)!), null, en);
    }
  });

  it("leaves no old address to a page created after pt-BR moved under /pt-BR/", () => {
    assert.equal(oldAddress(PAGES.find((page) => page.en === "/study")!), null);
  });

  it("sends an old address to the pt-BR page with the same anchor", () => {
    const html = redirectHtml("/pt-BR/guia/como-funciona");
    assert.match(html, /location\.replace\("\/pt-BR\/guia\/como-funciona" \+ location\.search \+ location\.hash\)/);
    assert.match(html, /http-equiv="refresh" content="0; url=\/pt-BR\/guia\/como-funciona"/);
  });
});

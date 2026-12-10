import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { PAGES } from "../site/.vitepress/pages.ts";

const ROOT = new URL("../", import.meta.url);
const README = { en: readFileSync(new URL("README.md", ROOT), "utf8"), pt: readFileSync(new URL("README.pt-BR.md", ROOT), "utf8") };

function outline(text: string): string[] {
  const lines = text.split("\n");
  let inFence = false;
  return lines.flatMap((line) => {
    if (/^\s*```/.test(line)) {
      inFence = !inFence;
      return inFence ? ["```"] : [];
    }
    const heading = !inFence && /^(#{1,6}) /.exec(line);
    return heading ? [heading[1]!] : [];
  });
}

function siteRoutes(text: string): string[] {
  return [...text.matchAll(/https:\/\/apontiq\.com(\/[^\s)"'#]*)/g)].map((match) => match[1]!);
}

describe("README", () => {
  it("has the same headings and code blocks, in the same order, in English and in pt-BR", () => {
    assert.deepEqual(outline(README.en), outline(README.pt));
  });

  it("links each README to the site pages in its own language", () => {
    const en = new Set(PAGES.map((page) => page.en));
    const pt = new Set(PAGES.map((page) => page.pt));
    for (const route of siteRoutes(README.en)) assert.ok(en.has(route), `README.md links ${route}, not an English page`);
    for (const route of siteRoutes(README.pt)) assert.ok(pt.has(route), `README.pt-BR.md links ${route}, not a pt-BR page`);
  });

  it("offers the other language at the top of each README", () => {
    assert.match(README.en.slice(0, 2000), /<a href="README\.pt-BR\.md">Português<\/a>/);
    assert.match(README.pt.slice(0, 2000), /<a href="README\.md">English<\/a>/);
  });
});

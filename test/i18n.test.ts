import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { en } from "../src/i18n/en.ts";
import { messagesFor, resolveLanguage } from "../src/i18n/language.ts";
import { ptBR } from "../src/i18n/pt-br.ts";
import { COMMANDS } from "../src/main.ts";

/** Every leaf of a message table as a dotted path, with the kind of value it holds. */
function leaves(table: object, prefix = ""): string[] {
  return Object.entries(table).flatMap(([key, value]) => {
    const path = `${prefix}${key}`;
    if (value !== null && typeof value === "object") return leaves(value, `${path}.`);
    return [`${path}: ${typeof value}`];
  });
}

function onlyIn(a: object, b: object): string[] {
  const other = new Set(leaves(b));
  return leaves(a).filter((leaf) => !other.has(leaf));
}

const flags = (help: string) => [...new Set(help.match(/--[a-z][\w-]*/g))].sort();

describe("resolveLanguage", () => {
  it("speaks English with no locale at all", () => {
    assert.equal(resolveLanguage({}), "en");
  });

  it("speaks pt-BR for any pt locale, in any case", () => {
    for (const value of ["pt_BR.UTF-8", "pt-BR", "pt", "pt_PT", "PT_br.utf8"]) {
      assert.equal(resolveLanguage({ LANG: value }), "pt-BR", value);
    }
  });

  it("speaks English for any other locale, C included", () => {
    for (const value of ["en_US.UTF-8", "C", "C.UTF-8", "POSIX", "fr_FR.UTF-8", "es"]) {
      assert.equal(resolveLanguage({ LANG: value }), "en", value);
    }
  });

  it("takes APONTIQ_LANG, then LC_ALL, then LC_MESSAGES, then LANG", () => {
    assert.equal(resolveLanguage({ APONTIQ_LANG: "en", LC_ALL: "pt_BR.UTF-8", LC_MESSAGES: "pt_BR.UTF-8", LANG: "pt_BR.UTF-8" }), "en");
    assert.equal(resolveLanguage({ APONTIQ_LANG: "pt-BR", LC_ALL: "C", LANG: "en_US.UTF-8" }), "pt-BR");
    assert.equal(resolveLanguage({ LC_ALL: "C", LC_MESSAGES: "pt_BR.UTF-8", LANG: "pt_BR.UTF-8" }), "en");
    assert.equal(resolveLanguage({ LC_MESSAGES: "pt_BR.UTF-8", LANG: "en_US.UTF-8" }), "pt-BR");
    assert.equal(resolveLanguage({ LC_MESSAGES: "en_US.UTF-8", LANG: "pt_BR.UTF-8" }), "en");
  });

  it("skips a variable that is set but empty", () => {
    assert.equal(resolveLanguage({ APONTIQ_LANG: "", LC_ALL: " ", LC_MESSAGES: "", LANG: "pt_BR.UTF-8" }), "pt-BR");
    assert.equal(resolveLanguage({ APONTIQ_LANG: "", LANG: "" }), "en");
  });
});

describe("message tables", () => {
  it("flags a key that only one table has", () => {
    assert.deepEqual(onlyIn({ a: { b: "x", c: () => "y" } }, { a: { b: "x" } }), ["a.c: function"]);
    assert.deepEqual(onlyIn({ a: { b: "x" } }, { a: { b: () => "x" } }), ["a.b: string"]);
  });

  it("has every key in English and in pt-BR, with the same kind of value", () => {
    assert.deepEqual(onlyIn(en, ptBR), [], "keys missing in pt-BR");
    assert.deepEqual(onlyIn(ptBR, en), [], "keys missing in English");
  });

  it("picks the table of the language", () => {
    assert.equal(messagesFor("en"), en);
    assert.equal(messagesFor("pt-BR"), ptBR);
  });

  it("has a summary and a help for every command, naming the same flags in both languages", () => {
    for (const { name } of COMMANDS) {
      for (const table of [en, ptBR]) {
        assert.ok(table.commands[name].summary.trim(), `${name} summary`);
        assert.match(table.commands[name].help, new RegExp(`^apontiq ${name}: `), `${name} help`);
      }
      assert.deepEqual(flags(en.commands[name].help), flags(ptBR.commands[name].help), `${name} flags`);
    }
  });
});

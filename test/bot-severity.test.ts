import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { botSeverity, highestSeverity, openingSeverity, severityMarker } from "../src/domain/bot-severity.ts";
import { comment } from "./fixtures.ts";

const CODEX_P0 = "**<sub><sub>![P0 Badge](https://img.shields.io/badge/P0-red?style=flat)</sub></sub>  Drop the tenant filter**\n\nThe query reads every account.";
const CODEX_P2 = "**<sub><sub>![P2 Badge](https://img.shields.io/badge/P2-yellow?style=flat)</sub></sub>  Name is unclear**\n\nRename it.";
const RABBIT_CRITICAL = '<!-- coderabbit-ai-generated:v1 -->\n\n**<picture><img src="https://example.test/critical-16.svg" alt=""></picture> Critical** · **Security**\n\n**Token logged in clear.**';
const RABBIT_MAJOR = '**<picture><img src="https://example.test/major-16.svg" alt=""></picture> Major** · **Functional Correctness** · **Quick win**\n\n**Payload lacks rows.**';
const RABBIT_OLD = "_⚠️ Potential issue_ | _🔴 Critical_\n\n**Unbounded loop.**";
const RABBIT_OLD_MINOR = "_⚠️ Potential issue_ | _🟡 Minor_\n\n**Typo.**";

describe("botSeverity", () => {
  it("reads the Codex badges P0 to P3", () => {
    assert.deepEqual(botSeverity(CODEX_P0), { level: "maxima", label: "máxima (P0)" });
    assert.deepEqual(botSeverity(CODEX_P2), { level: "media", label: "média (P2)" });
    assert.equal(botSeverity(CODEX_P2.replace(/P2/g, "P1"))?.level, "alta");
    assert.equal(botSeverity(CODEX_P2.replace(/P2/g, "P3"))?.level, "baixa");
  });

  it("reads the CodeRabbit bold line with a picture icon", () => {
    assert.deepEqual(botSeverity(RABBIT_CRITICAL), { level: "maxima", label: "máxima (Critical)" });
    assert.deepEqual(botSeverity(RABBIT_MAJOR), { level: "alta", label: "alta (Major)" });
    assert.equal(botSeverity(RABBIT_MAJOR.replace("Major", "Minor"))?.level, "media");
    assert.equal(botSeverity(RABBIT_MAJOR.replace("Major", "Trivial"))?.level, "baixa");
  });

  it("reads the older CodeRabbit italic line", () => {
    assert.deepEqual(botSeverity(RABBIT_OLD), { level: "maxima", label: "máxima (Critical)" });
    assert.deepEqual(botSeverity(RABBIT_OLD_MINOR), { level: "media", label: "média (Minor)" });
    assert.equal(botSeverity("_⚠️ Potential issue_ | _🟠 Major_\n\nx")?.level, "alta");
  });

  it("gives back what the bot wrote, apart from the pt-BR level of the label", () => {
    assert.equal(severityMarker(botSeverity(CODEX_P0)!), "P0");
    assert.equal(severityMarker(botSeverity(RABBIT_OLD_MINOR)!), "Minor");
    assert.equal(severityMarker(botSeverity(RABBIT_MAJOR)!), "Major");
  });

  it("returns null for a human comment, with or without the words", () => {
    assert.equal(botSeverity("Isso é Critical, corrija antes do merge."), null);
    assert.equal(botSeverity("**Major** problema aqui"), null);
    assert.equal(botSeverity(""), null);
  });

  it("does not read a severity left inside a comment assembled from the pieces of another", () => {
    assert.equal(botSeverity(`<!-<!-- -->- ${RABBIT_OLD} -->\n\n**Typo.**`), null);
  });

  it("ignores a severity quoted far below the header", () => {
    assert.equal(botSeverity(`**Typo**\n\n${"x".repeat(600)}\n\n${CODEX_P0}`), null);
  });
});

describe("openingSeverity", () => {
  it("trusts a bot's opening comment only", () => {
    const bot = comment("coderabbitai", RABBIT_CRITICAL, { authorIsBot: true });
    const human = comment("bruno", RABBIT_CRITICAL);
    assert.equal(openingSeverity(bot, "ana")?.level, "maxima");
    assert.equal(openingSeverity(human, "ana"), null);
  });
});

describe("highestSeverity", () => {
  it("takes the most severe, or null", () => {
    const [p0, p2] = [botSeverity(CODEX_P0), botSeverity(CODEX_P2)];
    assert.equal(highestSeverity([p2, null, p0])?.level, "maxima");
    assert.equal(highestSeverity([null]), null);
  });
});

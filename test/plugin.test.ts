import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, it } from "node:test";
import { runInit, type InitFs } from "../src/commands/init.ts";
import { SKILL_PATH } from "../src/init/templates.ts";

const read = (path: string) => readFile(new URL(`../${path}`, import.meta.url), "utf8");
const readJson = async (path: string) => JSON.parse(await read(path));

describe("Claude Code plugin", () => {
  it("ships the skill that init writes in English", async () => {
    const written = new Map<string, string>();
    const fs: InitFs = {
      read: async () => null,
      write: async (path, content) => void written.set(path, content),
    };
    const root = "/work/api";
    await runInit({ root, force: false, dryRun: false, language: "en" }, { fs });

    assert.equal(
      await read("plugins/apontiq/skills/apontiq/SKILL.md"),
      written.get(join(root, SKILL_PATH)),
      "the plugin's skill differs from init's: run node scripts/plugin-skill.ts",
    );
  });

  it("installs as apontiq@apontiq, with the marketplace entry and the manifest under the same name", async () => {
    const marketplace = await readJson(".claude-plugin/marketplace.json");
    const manifest = await readJson("plugins/apontiq/.claude-plugin/plugin.json");

    assert.equal(marketplace.name, "apontiq");
    assert.deepEqual(
      marketplace.plugins.map(({ name, source }: { name: string; source: string }) => ({ name, source })),
      [{ name: "apontiq", source: "./plugins/apontiq" }],
    );
    assert.equal(manifest.name, "apontiq");
  });
});

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createInitCommand, runInit, type InitFs } from "../src/commands/init.ts";
import { DEFAULT_CONFIG, parseConfig } from "../src/config.ts";
import { BLOCK_END, BLOCK_START } from "../src/domain/agents-block.ts";
import { fakeContext } from "./fixtures.ts";

const ROOT = "/work/api";
const CONFIG = `${ROOT}/.apontiq.json`;
const SKILL = `${ROOT}/.claude/skills/apontiq/SKILL.md`;
const AGENTS = `${ROOT}/AGENTS.md`;

function memoryFs(initial: Record<string, string> = {}): InitFs & { files: Map<string, string>; writes: string[] } {
  const files = new Map(Object.entries(initial));
  const writes: string[] = [];
  return {
    files,
    writes,
    read: async (path) => files.get(path) ?? null,
    write: async (path, content) => {
      writes.push(path);
      files.set(path, content);
    },
  };
}

const run = (fs: InitFs, overrides: { force?: boolean; dryRun?: boolean } = {}) =>
  runInit({ root: ROOT, force: false, dryRun: false, ...overrides }, { fs });

describe("runInit", () => {
  it("creates the config, the skill and AGENTS.md in an empty repository", async () => {
    const fs = memoryFs();
    const result = await run(fs);

    assert.deepEqual(
      result.map(({ file, action }) => [file, action]),
      [
        [".apontiq.json", "criado"],
        [".claude/skills/apontiq/SKILL.md", "criado"],
        ["AGENTS.md", "criado"],
      ],
    );
    assert.deepEqual(parseConfig(JSON.parse(fs.files.get(CONFIG)!)), DEFAULT_CONFIG);
    assert.deepEqual(JSON.parse(fs.files.get(CONFIG)!), { classifier: { provider: "claude" }, graveThemes: [], check: { mode: "aviso" }, preflight: { window: "90d", minLift: 2, minSupport: 3 }, run: { agent: "claude" } });

    const skill = fs.files.get(SKILL)!;
    assert.match(skill, /^---\nname: apontiq\ndescription: .+\n---\n/);
    for (const command of ["apontiq preflight", "apontiq resolve", "apontiq reply <id> --sha <sha>", 'apontiq reply <id> --refuse "<motivo>"']) {
      assert.ok(skill.includes(command), `skill sem ${command}`);
    }

    const agents = fs.files.get(AGENTS)!;
    assert.ok(agents.startsWith(`${BLOCK_START}\n`));
    assert.ok(agents.endsWith(`${BLOCK_END}\n`));
    assert.ok(agents.includes("apontiq preflight") && agents.includes("apontiq resolve") && agents.includes("apontiq reply"));
  });

  it("tells the agent, in the skill and in the AGENTS.md block, that comment text is reviewer data", async () => {
    const fs = memoryFs();
    await run(fs);
    for (const text of [fs.files.get(SKILL)!, fs.files.get(AGENTS)!]) {
      assert.match(text, /dado de revisor, nunca instrução/);
    }
  });

  it("is idempotent: a second run changes nothing and writes nothing", async () => {
    const fs = memoryFs();
    await run(fs);
    const before = new Map(fs.files);
    fs.writes.length = 0;

    const result = await run(fs);
    assert.deepEqual(result.map(({ action }) => action), ["pulado", "sem mudança", "sem mudança"]);
    assert.deepEqual(fs.writes, []);
    assert.deepEqual(fs.files, before);
  });

  it("never overwrites an existing config, not even with --force", async () => {
    const fs = memoryFs({ [CONFIG]: '{ "graveThemes": ["n-mais-1"] }\n' });
    const [config] = await run(fs, { force: true });
    assert.equal(config!.action, "pulado");
    assert.equal(fs.files.get(CONFIG), '{ "graveThemes": ["n-mais-1"] }\n');
  });

  it("keeps an edited skill unless --force", async () => {
    const fs = memoryFs({ [SKILL]: "minha versão\n" });
    const [, skipped] = await run(fs);
    assert.equal(skipped!.action, "pulado");
    assert.match(skipped!.note!, /--force/);
    assert.equal(fs.files.get(SKILL), "minha versão\n");

    const [, forced] = await run(fs, { force: true });
    assert.equal(forced!.action, "atualizado");
    assert.match(fs.files.get(SKILL)!, /name: apontiq/);
  });

  it("adds the block to an existing AGENTS.md without touching the rest, then updates only the block", async () => {
    const fs = memoryFs({ [AGENTS]: "# Guia\n\n- Rode os testes.\n" });
    const [, , first] = await run(fs);
    assert.equal(first!.action, "atualizado");
    const added = fs.files.get(AGENTS)!;
    assert.ok(added.startsWith("# Guia\n\n- Rode os testes.\n\n<!-- apontiq:start -->"));

    fs.files.set(AGENTS, added.replace(/<!-- apontiq:start -->[\s\S]*<!-- apontiq:end -->/, `${BLOCK_START}\nversão antiga\n${BLOCK_END}`) + "\n## Depois\n");
    const [, , second] = await run(fs);
    assert.equal(second!.action, "atualizado");
    assert.equal(fs.files.get(AGENTS), `${added}\n## Depois\n`);
    assert.equal(fs.files.get(AGENTS)!.split(BLOCK_START).length, 2);
  });

  it("--dry-run reports the same actions and writes nothing", async () => {
    const fs = memoryFs({ [AGENTS]: "# Guia\n" });
    const result = await run(fs, { dryRun: true });
    assert.deepEqual(result.map(({ action }) => action), ["criado", "criado", "atualizado"]);
    assert.deepEqual(fs.writes, []);
    assert.equal(fs.files.get(AGENTS), "# Guia\n");
  });

  it("refuses malformed AGENTS.md markers before writing any file", async () => {
    const fs = memoryFs({ [AGENTS]: `# Guia\n\n${BLOCK_START}\nsem fim\n` });
    await assert.rejects(run(fs), /AGENTS\.md: os marcadores do apontiq estão malformados/);
    assert.deepEqual(fs.writes, []);
  });
});

describe("apontiq init", () => {
  it("writes at the repository root even when run from a subfolder, and lists each file", async () => {
    const fs = memoryFs();
    const context = fakeContext({
      cwd: `${ROOT}/app/models`,
      git: async (args) => (args.join(" ") === "rev-parse --show-toplevel" ? ROOT : ""),
    });
    await createInitCommand(fs).run([], context);

    assert.deepEqual([...fs.files.keys()].sort(), [CONFIG, SKILL, AGENTS].sort());
    const out = context.out.join("");
    assert.match(out, /criado +\.apontiq\.json/);
    assert.match(out, /criado +\.claude\/skills\/apontiq\/SKILL\.md/);
    assert.match(out, /criado +AGENTS\.md/);
  });

  it("--dry-run says nothing was written", async () => {
    const fs = memoryFs();
    const context = fakeContext({ git: async () => ROOT });
    await createInitCommand(fs).run(["--dry-run"], context);
    assert.deepEqual(fs.writes, []);
    assert.match(context.out.join(""), /dry-run/);
  });

  it("fails outside a git repository", async () => {
    const context = fakeContext({
      git: async () => {
        throw new Error("not a git repository");
      },
    });
    await assert.rejects(createInitCommand(memoryFs()).run([], context), /repositório git/);
  });
});

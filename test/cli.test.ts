import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { describe, it } from "node:test";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const CLI = new URL("../src/cli.ts", import.meta.url).pathname;

async function cli(...args: string[]) {
  try {
    const { stdout, stderr } = await execFileAsync(process.execPath, ["--disable-warning=ExperimentalWarning", CLI, ...args]);
    return { code: 0, stdout, stderr };
  } catch (error) {
    const failure = error as { code: number; stdout: string; stderr: string };
    return { code: failure.code, stdout: failure.stdout, stderr: failure.stderr };
  }
}

describe("cli", () => {
  it("prints help and version", async () => {
    const help = await cli("--help");
    assert.equal(help.code, 0);
    assert.match(help.stdout, /apontiq <comando> \[opções\]/);
    assert.match(help.stdout, /\n  scan +diagnóstico de review/);
    assert.match((await cli("scan", "--help")).stdout, /--since <janela>/);
    assert.match((await cli("--version")).stdout, /^\d+\.\d+\.\d+\n$/);
  });

  it("rejects unknown commands and bad flags before touching the network", async () => {
    const unknown = await cli("deploy");
    assert.equal(unknown.code, 2);
    assert.match(unknown.stderr, /comando desconhecido "deploy"/);

    const badRepo = await cli("scan", "--repo", "nope");
    assert.equal(badRepo.code, 1);
    assert.match(badRepo.stderr, /Repositório inválido/);
  });
});

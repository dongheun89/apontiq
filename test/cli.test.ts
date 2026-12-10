import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { describe, it } from "node:test";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const CLI = new URL("../src/cli.ts", import.meta.url).pathname;

/** Runs the CLI with only the locale variables in `locale`, so the developer's own locale never leaks in. */
async function cliIn(locale: Record<string, string>, ...args: string[]) {
  const { APONTIQ_LANG, LC_ALL, LC_MESSAGES, LANG, ...env } = process.env;
  try {
    const { stdout, stderr } = await execFileAsync(process.execPath, ["--disable-warning=ExperimentalWarning", CLI, ...args], { env: { ...env, ...locale } });
    return { code: 0, stdout, stderr };
  } catch (error) {
    const failure = error as { code: number; stdout: string; stderr: string };
    return { code: failure.code, stdout: failure.stdout, stderr: failure.stderr };
  }
}

const cli = (...args: string[]) => cliIn({ LANG: "pt_BR.UTF-8" }, ...args);
const english = (...args: string[]) => cliIn({}, ...args);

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

    const bogus = await cli("scan", "--bogus");
    assert.equal(bogus.code, 1);
    assert.match(bogus.stderr, /Opção desconhecida: --bogus\. Veja apontiq scan --help\./);
    assert.doesNotMatch(bogus.stderr, /Unknown option/);

    const missingValue = await cli("scan", "--repo");
    assert.match(missingValue.stderr, /A opção --repo precisa de um valor\. Veja apontiq scan --help\./);

    const extra = await cli("scan", "sobra");
    assert.match(extra.stderr, /Argumento inesperado: sobra\. Veja apontiq scan --help\./);

    const badRepo = await cli("scan", "--repo", "nope");
    assert.equal(badRepo.code, 1);
    assert.match(badRepo.stderr, /Repositório inválido/);
  });

  it("speaks English without a pt locale", async () => {
    const help = await english("--help");
    assert.equal(help.code, 0);
    assert.match(help.stdout, /apontiq <command> \[options\]/);
    assert.match(help.stdout, /\n  scan +review diagnosis from merged PRs/);
    assert.doesNotMatch(help.stdout, /Uso:|Comandos:/);
    assert.match((await english("scan", "--help")).stdout, /--since <window>/);
    assert.match((await english("--version")).stdout, /^\d+\.\d+\.\d+\n$/);

    const unknown = await english("deploy");
    assert.equal(unknown.code, 2);
    assert.equal(unknown.stderr, 'apontiq: unknown command "deploy". See apontiq --help.\n');

    const bogus = await english("scan", "--bogus");
    assert.equal(bogus.code, 1);
    assert.equal(bogus.stderr, "apontiq: Unknown option: --bogus. See apontiq scan --help.\n");
    assert.match((await english("scan", "--repo")).stderr, /Option --repo needs a value\. See apontiq scan --help\./);
    assert.match((await english("scan", "sobra")).stderr, /Unexpected argument: sobra\. See apontiq scan --help\./);
  });

  it("lets APONTIQ_LANG override the system locale", async () => {
    assert.match((await cliIn({ APONTIQ_LANG: "en", LANG: "pt_BR.UTF-8" }, "--help")).stdout, /Usage:/);
    assert.match((await cliIn({ APONTIQ_LANG: "pt-BR", LANG: "en_US.UTF-8" }, "--help")).stdout, /Uso:/);
  });
});

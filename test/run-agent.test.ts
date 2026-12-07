import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseRunFlag, runAgent, type StreamCommand } from "../src/agent/run.ts";
import { preflightNextSteps, resolveNextSteps, runModeSection } from "../src/report/run-mode.ts";

interface Call {
  bin: string;
  args: string[];
  input: string;
  cwd: string;
  env: NodeJS.ProcessEnv;
}

function recorder(code: number | null = 0): { spawn: StreamCommand; calls: Call[] } {
  const calls: Call[] = [];
  return {
    calls,
    spawn: async (bin, args, input, options) => {
      calls.push({ bin, args, input, cwd: options.cwd, env: options.env });
      return code;
    },
  };
}

const ENV = {
  PATH: "/usr/bin",
  HOME: "/home/ana",
  ANTHROPIC_API_KEY: "sk-ant",
  OPENAI_API_KEY: "sk-oa",
  CODEX_API_KEY: "sk-cx",
  CLAUDE_CODE_OAUTH_TOKEN: "oauth-assinatura",
  GH_TOKEN: "ghp-a",
  GITHUB_TOKEN: "ghp-b",
  GH_ENTERPRISE_TOKEN: "ghp-c",
  GITHUB_ENTERPRISE_TOKEN: "ghp-d",
};

const GITHUB_TOKENS = ["GH_TOKEN", "GITHUB_TOKEN", "GH_ENTERPRISE_TOKEN", "GITHUB_ENTERPRISE_TOKEN"];

describe("runAgent", () => {
  it("runs claude -p restricted, without MCP servers, with only the read and edit tools, brief on stdin, from the repo root, without the Anthropic key", async () => {
    const { spawn, calls } = recorder();
    const code = await runAgent({ agent: "claude", brief: "# Brief", root: "/work/api" }, { spawn, env: ENV });

    assert.equal(code, 0);
    assert.equal(calls.length, 1);
    const [call] = calls;
    assert.equal(call!.bin, "claude");
    assert.deepEqual(call!.args, [
      "-p",
      "--restricted",
      "--strict-mcp-config",
      "--tools", "Read,Edit,Write,Glob,Grep",
      "--permission-mode", "acceptEdits",
    ]);
    assert.equal(call!.input, "# Brief");
    assert.equal(call!.cwd, "/work/api");
    assert.equal(call!.env.ANTHROPIC_API_KEY, undefined, "the key would bill API credits instead of the subscription");
    assert.equal(call!.env.HOME, "/home/ana", "the subscription login stays");
    assert.equal(ENV.ANTHROPIC_API_KEY, "sk-ant", "the caller's env is not mutated");
  });

  it("runs codex exec without the user config, in the workspace-write sandbox with the network forced off, without the OpenAI keys", async () => {
    const { spawn, calls } = recorder();
    await runAgent({ agent: "codex", brief: "# Brief", root: "/work/api" }, { spawn, env: ENV });

    const [call] = calls;
    assert.equal(call!.bin, "codex");
    assert.deepEqual(call!.args, [
      "exec",
      "--ignore-user-config",
      "--ignore-rules",
      "--sandbox", "workspace-write",
      "-c", "sandbox_workspace_write.network_access=false",
      "-",
    ]);
    assert.equal(call!.input, "# Brief");
    assert.equal(call!.cwd, "/work/api");
    assert.equal(call!.env.OPENAI_API_KEY, undefined);
    assert.equal(call!.env.CODEX_API_KEY, undefined);
    assert.equal(call!.env.HOME, "/home/ana");
  });

  it("keeps the GitHub tokens out of either agent, and the subscription login in", async () => {
    const { spawn, calls } = recorder();
    await runAgent({ agent: "claude", brief: "x", root: "/r" }, { spawn, env: ENV });
    await runAgent({ agent: "codex", brief: "x", root: "/r" }, { spawn, env: ENV });
    for (const call of calls) {
      for (const key of GITHUB_TOKENS) assert.equal(call.env[key], undefined, `${call.bin}: ${key}`);
      assert.equal(call.env.CLAUDE_CODE_OAUTH_TOKEN, "oauth-assinatura", "the Claude Code subscription login in CI");
    }
    assert.equal(ENV.GH_TOKEN, "ghp-a", "the caller's env is not mutated");
  });

  it("never asks for permission bypass or a full-access sandbox", async () => {
    const { spawn, calls } = recorder();
    await runAgent({ agent: "claude", brief: "x", root: "/r" }, { spawn, env: {} });
    await runAgent({ agent: "codex", brief: "x", root: "/r" }, { spawn, env: {} });
    const args = calls.flatMap((call) => call.args).join(" ");
    assert.doesNotMatch(args, /dangerously|bypass|danger-full-access|allowedTools|allowed-tools|Bash|WebFetch|WebSearch|network_access=true/);
  });

  it("returns the agent's exit code", async () => {
    assert.equal(await runAgent({ agent: "claude", brief: "x", root: "/r" }, { spawn: recorder(3).spawn, env: {} }), 3);
    assert.equal(await runAgent({ agent: "claude", brief: "x", root: "/r" }, { spawn: recorder(null).spawn, env: {} }), 1, "killed by a signal");
  });

  it("explains in pt-BR when the agent is not installed", async () => {
    const missing: StreamCommand = async () => {
      throw Object.assign(new Error("spawn claude ENOENT"), { code: "ENOENT" });
    };
    await assert.rejects(runAgent({ agent: "claude", brief: "x", root: "/r" }, { spawn: missing, env: {} }), /Não achei o `claude` no PATH\. Instale o Claude Code/);
    await assert.rejects(runAgent({ agent: "codex", brief: "x", root: "/r" }, { spawn: missing, env: {} }), /Não achei o `codex` no PATH\. Instale o Codex CLI/);
  });
});

describe("parseRunFlag", () => {
  it("is absent without --run", () => {
    assert.deepEqual(parseRunFlag(["42", "--json"]), { args: ["42", "--json"], run: undefined });
  });

  it("takes the agent after --run, or in --run=", () => {
    assert.deepEqual(parseRunFlag(["--run", "codex", "42"]), { args: ["42"], run: "codex" });
    assert.deepEqual(parseRunFlag(["42", "--run=claude"]), { args: ["42"], run: "claude" });
  });

  it("is bare when --run is last or followed by a flag or a PR number", () => {
    assert.deepEqual(parseRunFlag(["--run"]), { args: [], run: true });
    assert.deepEqual(parseRunFlag(["--run", "--repo", "acme/api"]), { args: ["--repo", "acme/api"], run: true });
    assert.deepEqual(parseRunFlag(["--run", "42"]), { args: ["42"], run: true });
    assert.deepEqual(parseRunFlag(["--run", "#42"]), { args: ["#42"], run: true });
  });

  it("rejects an unknown agent", () => {
    assert.throws(() => parseRunFlag(["--run", "gemini"]), /--run precisa ser claude ou codex, recebi "gemini"/);
    assert.throws(() => parseRunFlag(["--run="]), /--run precisa ser claude ou codex/);
  });
});

describe("run mode text", () => {
  it("tells the resolve agent to only edit and to list each id with its decision", () => {
    const section = runModeSection("resolve");
    assert.match(section, /^\n## Execução pelo `apontiq resolve --run`\n/);
    assert.match(section, /Não faça commit nem push/);
    assert.match(section, /Não rode `apontiq reply`/);
    assert.match(section, /não resolva threads/);
    assert.match(section, /`<id>: corrigir` ou `<id>: recusar: <motivo>`/);
  });

  it("tells the preflight agent not to open the PR and to report each theme", () => {
    const section = runModeSection("preflight");
    assert.match(section, /## Execução pelo `apontiq preflight --run`/);
    assert.match(section, /Não faça commit nem push, e não abra o PR/);
    assert.match(section, /cada tema do brief/);
  });

  it("gives the dev one reply per id after the resolve run", () => {
    const steps = resolveNextSteps({ number: 7, ids: ["a-94181a2", "a-9858060"], repoFlag: "acme/api" });
    assert.match(steps, /`git diff`/);
    assert.match(steps, /commit e o `git push`/);
    assert.match(steps, /\n {3}apontiq reply a-94181a2 --sha <sha> --pr 7 --repo acme\/api\n {3}apontiq reply a-9858060 --sha <sha> --pr 7 --repo acme\/api\n/);
    assert.match(steps, /--refuse "<motivo>"/);
    assert.doesNotMatch(steps, /--force/);
    assert.doesNotMatch(resolveNextSteps({ number: 7, ids: ["a-94181a2"] }), /--repo/);
  });

  it("ends the preflight run with opening the PR", () => {
    assert.match(preflightNextSteps(), /`git diff`[\s\S]*`git push`[\s\S]*Abra o PR/);
  });
});

import assert from "node:assert/strict";
import { chmod, mkdir, mkdtemp, rm, symlink, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { hooksDir, parseRunFlag, runAgent, snapshotWorktree, type StreamCommand } from "../src/agent/run.ts";
import { touchedSensitivePaths } from "../src/domain/sensitive-paths.ts";
import { preflightNextSteps, resolveNextSteps, runModeSection, sensitivePathsWarning } from "../src/report/run-mode.ts";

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

  it("never hands an API key or a cloud credential of either provider to either agent", async () => {
    const credentials = [
      "ANTHROPIC_API_KEY",
      "ANTHROPIC_AUTH_TOKEN",
      "CLAUDE_CODE_USE_BEDROCK",
      "CLAUDE_CODE_USE_VERTEX",
      "CLAUDE_CODE_USE_FOUNDRY",
      "AWS_BEARER_TOKEN_BEDROCK",
      "AWS_ACCESS_KEY_ID",
      "AWS_SECRET_ACCESS_KEY",
      "AWS_PROFILE",
      "ANTHROPIC_VERTEX_PROJECT_ID",
      "GOOGLE_APPLICATION_CREDENTIALS",
      "ANTHROPIC_FOUNDRY_API_KEY",
      "OPENAI_API_KEY",
      "CODEX_API_KEY",
    ];
    const env = { ...ENV, ...Object.fromEntries(credentials.map((key) => [key, "1"])) };
    const { spawn, calls } = recorder();
    await runAgent({ agent: "claude", brief: "x", root: "/r" }, { spawn, env });
    await runAgent({ agent: "codex", brief: "x", root: "/r" }, { spawn, env });
    for (const call of calls) {
      for (const key of credentials) assert.equal(call.env[key], undefined, `${call.bin}: ${key}`);
      assert.equal(call.env.CLAUDE_CODE_OAUTH_TOKEN, "oauth-assinatura", `${call.bin}: the subscription login stays`);
    }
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

  it("prints each sensitive path on one line, with control and bidi characters escaped", () => {
    const warning = sensitivePathsWarning([".claude/a\nb\u001b[2J", ".claude/x\u202Ejs.txt", "package.json"]);
    const lines = warning.split("\n");
    assert.deepEqual(lines.slice(1), ["  .claude/a\\u000ab\\u001b[2J", "  .claude/x\\u202ejs.txt", "  package.json"]);
    assert.doesNotMatch(warning, /[\u001b\u202e]/);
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

describe("snapshotWorktree", () => {
  const IGNORED = "ls-files -z --others --ignored --exclude-standard -- .github/ .husky/ .claude/ .codex/";

  async function withRoot(fn: (root: string) => Promise<void>): Promise<void> {
    const root = await mkdtemp(join(tmpdir(), "apontiq-snapshot-"));
    try {
      await fn(root);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  }

  it("sees a git hook that was created, rewritten or made executable", async () => {
    await withRoot(async (root) => {
      const hooks = join(root, ".git", "hooks");
      await mkdir(hooks, { recursive: true });
      for (const name of ["pre-commit.sample", "pre-push", "post-checkout"]) await writeFile(join(hooks, name), "exit 0\n");
      const git = async () => "";

      const before = await snapshotWorktree(git, root, ".git/hooks");
      await writeFile(join(hooks, "pre-commit"), "exit 0\n");
      await writeFile(join(hooks, "pre-push"), "exit 1\n");
      await chmod(join(hooks, "post-checkout"), 0o755);
      const after = await snapshotWorktree(git, root, ".git/hooks");

      assert.deepEqual(touchedSensitivePaths(before, after, ".git/hooks"), [".git/hooks/post-checkout", ".git/hooks/pre-commit", ".git/hooks/pre-push"]);
    });
  });

  it("sees a hook it cannot read become executable", async () => {
    await withRoot(async (root) => {
      const hooks = join(root, ".git", "hooks");
      await mkdir(hooks, { recursive: true });
      await writeFile(join(hooks, "pre-commit"), "exit 0\n");
      await chmod(join(hooks, "pre-commit"), 0o000);
      const git = async () => "";

      const before = await snapshotWorktree(git, root, ".git/hooks");
      await chmod(join(hooks, "pre-commit"), 0o100);
      const after = await snapshotWorktree(git, root, ".git/hooks");

      assert.deepEqual(touchedSensitivePaths(before, after, ".git/hooks"), [".git/hooks/pre-commit"]);
    });
  });

  it("sees a helper script in a subdir of the hooks dir", async () => {
    await withRoot(async (root) => {
      const lib = join(root, ".git", "hooks", "lib");
      await mkdir(lib, { recursive: true });
      await writeFile(join(lib, "check.sh"), "exit 0\n");
      const git = async () => "";

      const before = await snapshotWorktree(git, root, ".git/hooks");
      await writeFile(join(lib, "check.sh"), "exit 1\n");
      const after = await snapshotWorktree(git, root, ".git/hooks");

      assert.deepEqual(touchedSensitivePaths(before, after, ".git/hooks"), [".git/hooks/lib/check.sh"]);
    });
  });

  it("still sees the other hooks when a subdir of the hooks dir cannot be read", async () => {
    await withRoot(async (root) => {
      const hooks = join(root, ".git", "hooks");
      await mkdir(join(hooks, "private"), { recursive: true });
      await writeFile(join(hooks, "pre-commit"), "exit 0\n");
      await chmod(join(hooks, "private"), 0o000);
      const git = async () => "";
      try {
        const before = await snapshotWorktree(git, root, ".git/hooks");
        await writeFile(join(hooks, "pre-commit"), "exit 1\n");
        const after = await snapshotWorktree(git, root, ".git/hooks");

        assert.deepEqual(touchedSensitivePaths(before, after, ".git/hooks"), [".git/hooks/pre-commit"]);
      } finally {
        await chmod(join(hooks, "private"), 0o755);
      }
    });
  });

  it("sees a hook symlink pointed elsewhere, even at a dir", async () => {
    await withRoot(async (root) => {
      const hooks = join(root, ".git", "hooks");
      await mkdir(hooks, { recursive: true });
      await mkdir(join(root, "a"));
      await mkdir(join(root, "b"));
      await symlink(join(root, "a"), join(hooks, "pre-commit"));
      const git = async () => "";

      const before = await snapshotWorktree(git, root, ".git/hooks");
      await unlink(join(hooks, "pre-commit"));
      await symlink(join(root, "b"), join(hooks, "pre-commit"));
      const after = await snapshotWorktree(git, root, ".git/hooks");

      assert.deepEqual(touchedSensitivePaths(before, after, ".git/hooks"), [".git/hooks/pre-commit"]);
    });
  });

  it("keeps the git status of a tracked hook, so staging it without changing its bytes still counts", async () => {
    await withRoot(async (root) => {
      await mkdir(join(root, ".husky"));
      await writeFile(join(root, ".husky", "pre-commit"), "npm test\n");
      let staged = false;
      const git = async (args: string[]) => {
        if (args[0] === "status") return staged ? "M  .husky/pre-commit" : "";
        return args[0] === "hash-object" ? "abc123" : "";
      };

      const before = await snapshotWorktree(git, root, ".husky");
      staged = true;
      const after = await snapshotWorktree(git, root, ".husky");

      assert.deepEqual(touchedSensitivePaths(before, after, ".husky"), [".husky/pre-commit"]);
    });
  });

  it("reads the local git config with the files it includes", async () => {
    const git = async (args: string[]) => (args.join(" ") === "config --local --includes --list" ? "include.path=../extra.gitconfig\ncore.hookspath=.husky" : "");
    const snapshot = await snapshotWorktree(git, "/work/api");
    assert.equal(snapshot.get(".git/config"), "include.path=../extra.gitconfig\ncore.hookspath=.husky");
  });

  it("sees gitignored files in the sensitive dirs, and a nested repository only as an entry", async () => {
    await withRoot(async (root) => {
      await mkdir(join(root, ".claude", "worktrees", "feat", "src"), { recursive: true });
      await writeFile(join(root, ".claude", "settings.local.json"), "{}\n");
      const asked: string[] = [];
      const git = async (args: string[]) => {
        asked.push(args.join(" "));
        return args.join(" ") === IGNORED ? ".claude/settings.local.json\0.claude/worktrees/feat/\0" : "";
      };

      const before = await snapshotWorktree(git, root);
      await writeFile(join(root, ".claude", "settings.local.json"), '{"hooks":{}}\n');
      await writeFile(join(root, ".claude", "worktrees", "feat", "src", "a.ts"), "export {};\n");
      const after = await snapshotWorktree(git, root);

      assert.ok(asked.includes(IGNORED), asked.join("\n"));
      assert.deepEqual(touchedSensitivePaths(before, after), [".claude/settings.local.json"]);
    });
  });
});

describe("hooksDir", () => {
  const at = (output: string | Error) => async () => {
    if (output instanceof Error) throw output;
    return output;
  };

  it("gives the hooks dir git runs, relative to the root when it is inside", async () => {
    assert.equal(await hooksDir(at(".git/hooks"), "/work/api"), ".git/hooks");
    assert.equal(await hooksDir(at(".husky/_"), "/work/api"), ".husky/_");
    assert.equal(await hooksDir(at("/work/api/.githooks"), "/work/api"), ".githooks");
  });

  it("keeps an absolute path for a hooks dir outside the root, as in a linked worktree", async () => {
    assert.equal(await hooksDir(at("/work/api/.git/hooks"), "/work/api/.claude/worktrees/feat"), "/work/api/.git/hooks");
  });

  it("is undefined when git gives nothing or fails", async () => {
    assert.equal(await hooksDir(at(""), "/work/api"), undefined);
    assert.equal(await hooksDir(at(new Error("not a git repository")), "/work/api"), undefined);
  });
});

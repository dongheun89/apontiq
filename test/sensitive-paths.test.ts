import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isSensitivePath, porcelainPaths, touchedSensitivePaths } from "../src/domain/sensitive-paths.ts";

describe("isSensitivePath", () => {
  it("flags what runs code or changes permissions on the dev's next commit, push or install", () => {
    for (const path of [
      ".git/config",
      ".git/hooks/pre-commit",
      ".github/workflows/ci.yml",
      ".husky/pre-commit",
      ".claude/settings.json",
      ".codex/config.toml",
      "package.json",
      "packages/web/package.json",
      "package-lock.json",
      "yarn.lock",
      "pnpm-lock.yaml",
      "bun.lock",
      "bun.lockb",
      "npm-shrinkwrap.json",
    ]) {
      assert.equal(isSensitivePath(path), true, path);
    }
  });

  it("leaves ordinary code alone", () => {
    for (const path of ["app/models/invoice.rb", "src/github.ts", "docs/.github-notes.md", "my-package.json", "lib/.claude-ish/x.ts"]) {
      assert.equal(isSensitivePath(path), false, path);
    }
  });
});

describe("porcelainPaths", () => {
  it("reads the path of each status line, both sides of a rename, quotes removed", () => {
    const status = [" M app/a.rb", "?? .husky/pre-commit", "R  old.rb -> new.rb", 'A  "dir with space/x.rb"'].join("\n");
    assert.deepEqual(porcelainPaths(status), [
      ["app/a.rb", " M app/a.rb"],
      [".husky/pre-commit", "?? .husky/pre-commit"],
      ["old.rb", "R  old.rb -> new.rb"],
      ["new.rb", "R  old.rb -> new.rb"],
      ["dir with space/x.rb", 'A  "dir with space/x.rb"'],
    ]);
    assert.deepEqual(porcelainPaths(""), []);
  });
});

describe("touchedSensitivePaths", () => {
  it("lists sensitive paths that appeared, vanished or changed, sorted, ignoring the rest", () => {
    const before = new Map([
      ["app/a.rb", " M"],
      ["package.json", " M abc"],
      [".github/workflows/ci.yml", " M 111"],
      [".git/config", "core.bare=false"],
    ]);
    const after = new Map([
      ["app/a.rb", " M"],
      ["app/b.rb", "??"],
      ["package.json", " M def"],
      [".github/workflows/ci.yml", " M 111"],
      [".husky/pre-commit", "??"],
      [".git/config", "core.bare=false\ncore.hookspath=.husky"],
    ]);
    assert.deepEqual(touchedSensitivePaths(before, after), [".git/config", ".husky/pre-commit", "package.json"]);
    assert.deepEqual(touchedSensitivePaths(after, before), [".git/config", ".husky/pre-commit", "package.json"], "a removed file counts too");
    assert.deepEqual(touchedSensitivePaths(before, before), []);
  });

  it("flags any file in the hooks dir git runs, even outside the sensitive dirs", () => {
    const before = new Map([[".githooks/pre-push", "100755 aaa"]]);
    const after = new Map([
      [".githooks/pre-push", "100755 bbb"],
      [".githooks-notes/todo.md", "?? .githooks-notes/todo.md"],
    ]);
    assert.deepEqual(touchedSensitivePaths(before, after, ".githooks"), [".githooks/pre-push"]);
    assert.deepEqual(touchedSensitivePaths(before, after), [], "without core.hooksPath, .githooks/ is ordinary code");
  });
});

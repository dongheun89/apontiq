import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseSince } from "../src/domain/since.ts";
import { parseGitHubRemote, parseRepoSlug } from "../src/github/repo.ts";
import { cacheDir } from "../src/store/cache.ts";

const NOW = new Date("2026-12-06T15:00:00Z");

describe("parseSince", () => {
  it("accepts days, weeks, months and ISO dates", () => {
    assert.equal(parseSince("90d", NOW).toISOString(), "2026-09-07T15:00:00.000Z");
    assert.equal(parseSince("2w", NOW).toISOString(), "2026-11-22T15:00:00.000Z");
    assert.equal(parseSince("6m", NOW).toISOString(), "2026-06-06T15:00:00.000Z");
    assert.equal(parseSince("2026-01-31", NOW).toISOString(), "2026-01-31T00:00:00.000Z");
  });

  it("rejects anything else", () => {
    assert.throws(() => parseSince("6 meses", NOW), /--since inválido/);
    assert.throws(() => parseSince("2026-13-45", NOW), /--since inválido/);
  });
});

describe("repo parsing", () => {
  it("reads owner/name slugs", () => {
    assert.deepEqual(parseRepoSlug("acme/api.v2"), { owner: "acme", name: "api.v2" });
    assert.throws(() => parseRepoSlug("acme"), /dono\/nome/);
  });

  it("reads SSH and HTTPS GitHub remotes", () => {
    assert.deepEqual(parseGitHubRemote("git@github.com:acme/api.git\n"), { owner: "acme", name: "api" });
    assert.deepEqual(parseGitHubRemote("https://github.com/acme/api"), { owner: "acme", name: "api" });
    assert.deepEqual(parseGitHubRemote("ssh://git@github.com/acme/api.git"), { owner: "acme", name: "api" });
    assert.equal(parseGitHubRemote("git@gitlab.com:acme/api.git"), null);
  });
});

describe("cacheDir", () => {
  it("lives outside the repository, under XDG_CACHE_HOME or ~/.cache", () => {
    const repo = { owner: "acme", name: "api" };
    assert.equal(cacheDir(repo, {}, "/home/ana"), "/home/ana/.cache/apontiq/acme/api");
    assert.equal(cacheDir(repo, { XDG_CACHE_HOME: "/xdg" }, "/home/ana"), "/xdg/apontiq/acme/api");
    assert.equal(cacheDir(repo, { APONTIQ_CACHE_DIR: "/tmp/q" }, "/home/ana"), "/tmp/q/acme/api");
  });
});

describe("parseSince with years", () => {
  it("accepts 1y and 2y", () => {
    assert.equal(parseSince("1y", NOW).toISOString(), "2025-12-06T15:00:00.000Z");
    assert.equal(parseSince("2y", NOW, "--window").toISOString(), "2024-12-06T15:00:00.000Z");
  });
});

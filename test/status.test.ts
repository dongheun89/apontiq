import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import type { Classifier } from "../src/classify/classifier.ts";
import { postClosureStatus, runStatus } from "../src/commands/status.ts";
import { findingShortId } from "../src/domain/finding.ts";
import type { Classification } from "../src/domain/types.ts";
import type { GraphQL } from "../src/github/graphql.ts";
import { createRest, type Rest } from "../src/github/rest.ts";
import { commitStatusPayload } from "../src/report/commit-status.ts";
import type { PullRequestNode } from "../src/github/pull-requests.ts";
import { main } from "../src/main.ts";
import { renderStatusMarkdown } from "../src/report/status-markdown.ts";
import { createCache } from "../src/store/cache.ts";
import { TAXONOMY_VERSION } from "../src/domain/taxonomy.ts";
import { CODERABBIT_BODY, fakeContext, prNode, threadNode } from "./fixtures.ts";

const REPO = { owner: "acme", name: "api" };
const SHA = "a1b2c3d4e5f60718293a4b5c6d7e8f9012345678";

type Node = PullRequestNode["reviewThreads"]["nodes"][number];

function at(node: Node, path: string, line: number | null, createdAt: string, flags: Partial<Node> = {}): Node {
  return {
    ...node,
    path,
    line,
    ...flags,
    comments: { ...node.comments, nodes: node.comments.nodes.map((c, i) => ({ ...c, createdAt: i === 0 ? createdAt : c.createdAt })) },
  };
}

/** An open PR #7 with one thread per closure path, plus a duplicate pair. */
function openPr(): PullRequestNode {
  return {
    ...prNode(7, "2026-12-01T00:00:00Z", [
      at(threadNode("T_FIXED", [["coderabbitai", "**N+1 no loop**", "Bot"], ["ana", `feito em ${SHA.slice(0, 7)}`]]), "app/a.rb", 5, "2026-12-01T01:00:00Z"),
      at(threadNode("T_STYLE", [["bruno", "nome ruim"]]), "app/b.rb", 3, "2026-12-01T02:00:00Z"),
      at(threadNode("T_TENANT", [["coderabbitai", "**Vaza dado de outro tenant**", "Bot"]]), "app/c.rb", 40, "2026-12-01T03:00:00Z"),
      at(threadNode("T_TENANT_DUP", [["bruno", "esse escopo deixa ver conta alheia"]]), "app/c.rb", 46, "2026-12-01T00:30:00Z"),
      at(threadNode("T_LIMIT", [["bruno", "sem limite"]]), "app/d.rb", 9, "2026-12-01T04:00:00Z"),
      at(threadNode("T_RESOLVED", [["bruno", "log faltando"]]), "app/e.rb", 1, "2026-12-01T05:00:00Z", { isResolved: true, originalLine: 2 }),
      // Outdated: GitHub drops `line`; `originalLine` still places it next to the tenant pair.
      at(threadNode("T_TENANT_OLD", [["bruno", "mesmo vazamento, versão anterior"]]), "app/c.rb", null, "2026-12-01T06:00:00Z", { isOutdated: true, originalLine: 44 }),
    ]),
    state: "OPEN",
    mergedAt: null,
  };
}

function fakeGraphQL(node: PullRequestNode): GraphQL {
  return (async (_query: string, variables: Record<string, unknown>) => {
    assert.equal(variables.number, node.number);
    return { repository: { pullRequest: node } };
  }) as GraphQL;
}

const THEMES: Record<string, Classification> = {
  T_FIXED: { theme: "n-mais-1", newLabel: null, verdict: "aceite" },
  T_STYLE: { theme: "nomeacao-estilo", newLabel: null, verdict: "sem_resposta" },
  T_TENANT: { theme: "autorizacao-tenant", newLabel: null, verdict: "sem_resposta" },
  T_TENANT_DUP: { theme: "autorizacao-tenant", newLabel: null, verdict: "sem_resposta" },
  T_TENANT_OLD: { theme: "autorizacao-tenant", newLabel: null, verdict: "sem_resposta" },
  T_LIMIT: { theme: "sem-teto", newLabel: null, verdict: "sem_resposta" },
  T_RESOLVED: { theme: "log-metrica", newLabel: null, verdict: "sem_resposta" },
  T_BOT_FIXED: { theme: "logica-incorreta", newLabel: null, verdict: "aceite" },
  T_BOT_DUP: { theme: "logica-incorreta", newLabel: null, verdict: "sem_resposta" },
};

function fakeClassifier(calls: string[][]): Classifier {
  return {
    name: "fake:model",
    async classify(batch) {
      calls.push(batch.map((item) => item.thread.id));
      return new Map(batch.map((item) => [item.thread.id, THEMES[item.thread.id]!]));
    },
  };
}

async function withCacheDir(fn: (dir: string) => Promise<void>): Promise<void> {
  const dir = await mkdtemp(join(tmpdir(), "apontiq-status-"));
  try {
    await fn(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

const OPTIONS = { repo: REPO, number: 7, batchSize: 30, concurrency: 2, graveThemes: ["sem-teto"], language: "pt-BR" as const };

describe("runStatus", () => {
  it("lists every finding with state, theme, grave flag and duplicates, pending graves first", async () => {
    await withCacheDir(async (dir) => {
      const calls: string[][] = [];
      const report = await runStatus(OPTIONS, { graphql: fakeGraphQL(openPr()), classifier: fakeClassifier(calls), cache: createCache(dir), log: () => {} });

      assert.equal(report.repo, "acme/api");
      assert.equal(report.pullRequest.number, 7);
      assert.equal(report.pullRequest.state, "OPEN");
      // The three tenant threads are one finding, pending while two of them are.
      assert.deepEqual(report.summary, {
        threads: 7,
        findings: 5,
        classified: 7,
        byState: { pendente: 3, ignorado: 0, corrigido: 1, recusado: 0, resolvido_sem_registro: 1, alterado_sem_registro: 0 },
        pending: 3,
        decided: 2,
        gravePending: 2,
        duplicateGroups: 1,
      });

      assert.deepEqual(
        report.findings.map((finding) => finding.threadId),
        ["T_TENANT_DUP", "T_TENANT", "T_TENANT_OLD", "T_LIMIT", "T_STYLE", "T_FIXED", "T_RESOLVED"],
      );
      const [leader, duplicate] = report.findings;
      assert.equal(leader!.duplicateOf, null, "the oldest thread leads the group");
      assert.equal(duplicate!.duplicateOf, leader!.id);
      assert.equal(duplicate!.id, findingShortId("T_TENANT"));
      assert.equal(duplicate!.grave, true);
      assert.equal(duplicate!.summary, "Vaza dado de outro tenant");
      assert.equal(duplicate!.reviewer, "coderabbitai");
      assert.equal(duplicate!.reviewerKind, "bot");
      assert.equal(duplicate!.url, "https://github.com/acme/api/pull/1#T_TENANT");
      assert.equal(duplicate!.path, "app/c.rb");
      assert.equal(duplicate!.line, 40);

      const resolved = report.findings.find((finding) => finding.threadId === "T_RESOLVED")!;
      assert.equal(resolved.originalLine, 2);

      const style = report.findings.find((finding) => finding.threadId === "T_STYLE")!;
      assert.equal(style.grave, false);
      assert.equal(style.state, "pendente");
    });
  });

  it("classifies only threads the per-repo cache lacks", async () => {
    await withCacheDir(async (dir) => {
      const calls: string[][] = [];
      const deps = { graphql: fakeGraphQL(openPr()), classifier: fakeClassifier(calls), cache: createCache(dir), log: () => {} };
      await runStatus(OPTIONS, deps);
      assert.equal(calls.flat().length, 7);

      calls.length = 0;
      const second = await runStatus(OPTIONS, deps);
      assert.deepEqual(calls, [], "second run hits the cache only");
      assert.equal(second.summary.classified, 7);
      assert.deepEqual(second.classifiers, ["fake:model"]);
    });
  });

  it("works without a classifier, from the mechanical signals alone", async () => {
    await withCacheDir(async (dir) => {
      const report = await runStatus(OPTIONS, { graphql: fakeGraphQL(openPr()), classifier: null, cache: createCache(dir), log: () => {} });
      assert.equal(report.summary.classified, 0);
      assert.equal(report.summary.gravePending, 0);
      assert.equal(report.summary.duplicateGroups, 0, "no theme, no duplicate");
      assert.equal(report.summary.byState.corrigido, 1, "a cited SHA needs no classifier");
      assert.ok(report.findings.every((finding) => finding.theme === null));
    });
  });

  it("says ignorado, not pendente, once the PR is merged", async () => {
    await withCacheDir(async (dir) => {
      const merged = { ...openPr(), state: "MERGED" as const, mergedAt: "2026-12-02T00:00:00Z" };
      const logs: string[] = [];
      const report = await runStatus(OPTIONS, { graphql: fakeGraphQL(merged), classifier: fakeClassifier([]), cache: createCache(dir), log: (line) => logs.push(line) });
      assert.equal(report.summary.byState.pendente, 0);
      assert.equal(report.summary.byState.ignorado, 3);
      assert.equal(report.summary.pending, 3);
      assert.equal(report.summary.gravePending, 2);
      assert.match(logs.join("\n"), /PR #7 está mergeado/);
    });
  });
});

describe("renderStatusMarkdown", () => {
  it("opens with the counts, then pending graves with links, duplicates nested, decided ones compact", async () => {
    await withCacheDir(async (dir) => {
      const report = await runStatus(OPTIONS, { graphql: fakeGraphQL(openPr()), classifier: fakeClassifier([]), cache: createCache(dir), log: () => {} });
      const markdown = renderStatusMarkdown(report);
      const lines = markdown.split("\n");

      assert.equal(lines[0], "# Achados do PR #7: PR 7");
      assert.equal(lines[4], "5 achados em 7 threads: 3 pendentes (2 graves) · 2 decididos (1 corrigido, 1 resolvido sem registro) · 1 grupo de duplicatas");

      const pending = markdown.indexOf("## Pendentes (3)");
      const decided = markdown.indexOf("## Decididos (2)");
      assert.ok(pending > 0 && decided > pending);

      const tenant = `[${findingShortId("T_TENANT_DUP")}](https://github.com/acme/api/pull/1#T_TENANT_DUP)`;
      const tenantLine = lines.findIndex((line) => line.includes(tenant));
      assert.match(lines[tenantLine]!, /^- \*\*GRAVE\*\* · `autorizacao-tenant` · `app\/c\.rb:46` · bruno \(colega\) · /);
      assert.equal(lines[tenantLine + 1], "  esse escopo deixa ver conta alheia");
      assert.match(lines[tenantLine + 2]!, /^  - duplicata: `app\/c\.rb:40` · coderabbitai \(bot\) · pendente · \[/);
      assert.match(lines[tenantLine + 3]!, /^  - duplicata: `app\/c\.rb:44` \(desatualizada\) · bruno \(colega\) · alterado sem registro · \[/);

      const styleLine = lines.findIndex((line) => line.includes("`nomeacao-estilo`"));
      const limitLine = lines.findIndex((line) => line.includes("`sem-teto`"));
      assert.ok(tenantLine < limitLine && limitLine < styleLine, "graves on top of the pending list");

      assert.match(markdown.slice(decided), /\n- corrigido · `n-mais-1` · `app\/a\.rb:5` · coderabbitai \(bot\) · \[/);
    });
  });

  it("shows the group's state on a duplicate group line and each member's own state on its line", async () => {
    await withCacheDir(async (dir) => {
      const node = {
        ...prNode(7, "2026-12-01T00:00:00Z", [
          at(threadNode("T_BOT_FIXED", [["coderabbitai", CODERABBIT_BODY, "Bot"], ["ana", `feito em ${SHA.slice(0, 7)}`]]), "app/graphql/mutations/export_invoices.rb", 12, "2026-12-01T01:00:00Z"),
          at(threadNode("T_BOT_DUP", [["bruno", "o payload não expõe `rows`"]]), "app/graphql/mutations/export_invoices.rb", 14, "2026-12-01T02:00:00Z"),
        ]),
        state: "OPEN" as const,
        mergedAt: null,
      };
      const report = await runStatus(OPTIONS, { graphql: fakeGraphQL(node), classifier: fakeClassifier([]), cache: createCache(dir), log: () => {} });
      const lines = renderStatusMarkdown(report).split("\n");

      const head = lines.findIndex((line) => line.includes(`[${findingShortId("T_BOT_FIXED")}]`));
      assert.ok(head > lines.indexOf("## Pendentes (1)"), "a group with a pending member is pending");
      assert.match(lines[head]!, /^- `logica-incorreta` · severidade alta \(Major\) · `app\/graphql\/mutations\/export_invoices\.rb:12` · coderabbitai \(bot\) · corrigido · \[/);
      assert.equal(lines[head + 1], "  The invoice export never reaches GraphQL clients.");
      assert.match(lines[head + 2]!, /^  - duplicata: `app\/graphql\/mutations\/export_invoices\.rb:14` · bruno \(colega\) · pendente · \[/);
      assert.ok(!lines[head]!.startsWith("- corrigido"), "the leader's own state does not label the group");
    });
  });

  it("carries the group state on every finding of a duplicate group, as the markdown computes it", async () => {
    await withCacheDir(async (dir) => {
      const node = {
        ...prNode(7, "2026-12-01T00:00:00Z", [
          at(threadNode("T_BOT_FIXED", [["coderabbitai", CODERABBIT_BODY, "Bot"], ["ana", `feito em ${SHA.slice(0, 7)}`]]), "app/graphql/mutations/export_invoices.rb", 12, "2026-12-01T01:00:00Z"),
          at(threadNode("T_BOT_DUP", [["bruno", "o payload não expõe `rows`"]]), "app/graphql/mutations/export_invoices.rb", 14, "2026-12-01T02:00:00Z"),
        ]),
        state: "OPEN" as const,
        mergedAt: null,
      };
      const report = await runStatus(OPTIONS, { graphql: fakeGraphQL(node), classifier: fakeClassifier([]), cache: createCache(dir), log: () => {} });
      const leader = report.findings.find((finding) => finding.id === findingShortId("T_BOT_FIXED"))!;
      const duplicate = report.findings.find((finding) => finding.id === findingShortId("T_BOT_DUP"))!;
      assert.equal(leader.state, "corrigido");
      assert.equal(leader.groupState, "pendente", "one undecided member keeps the group pending");
      assert.equal(duplicate.groupState, "pendente");
      for (const finding of report.findings.filter((f) => f.duplicateOf === null && f.id !== leader.id)) {
        assert.equal(finding.groupState, finding.state, "a finding on its own is its own group");
      }
      assert.equal(JSON.parse(JSON.stringify(report)).schemaVersion, 2);
    });
  });

  it("says so when the PR has no findings", () => {
    const empty = renderStatusMarkdown({
      schemaVersion: 2,
      repo: "acme/api",
      pullRequest: { number: 3, title: "t", url: "u", state: "OPEN", author: "ana", headSha: SHA },
      classifiers: [],
      summary: {
        threads: 0,
        findings: 0,
        classified: 0,
        byState: { pendente: 0, ignorado: 0, corrigido: 0, recusado: 0, resolvido_sem_registro: 0, alterado_sem_registro: 0 },
        pending: 0,
        decided: 0,
        gravePending: 0,
        duplicateGroups: 0,
      },
      findings: [],
    });
    assert.match(empty, /Nenhum achado neste PR\./);
  });
});

describe("apontiq status (CLI)", () => {
  function context(dir: string, graphql: GraphQL, git: (args: string[]) => Promise<string> = async () => "") {
    return fakeContext({
      env: { APONTIQ_CACHE_DIR: dir },
      git: async (args: string[]) => {
        if (args.includes("--show-toplevel")) throw new Error("not a repo");
        return git(args);
      },
      graphql: async () => graphql,
    });
  }

  it("prints the JSON report for the PR given as argument", async () => {
    await withCacheDir(async (dir) => {
      const ctx = context(dir, fakeGraphQL(openPr()));
      assert.equal(await main(["status", "7", "--repo", "acme/api", "--no-classify", "--json"], ctx), 0, ctx.logs.join("\n"));
      const report = JSON.parse(ctx.out.join(""));
      assert.equal(report.schemaVersion, 2);
      assert.equal(report.pullRequest.number, 7);
      assert.match(report.findings[0].id, /^a-[0-9a-f]{7}$/);
      assert.equal(report.findings.length, 7);
    });
  });

  it("uses the open PR of the current branch without an argument", async () => {
    await withCacheDir(async (dir) => {
      const pr = openPr();
      const graphql = (async (query: string, variables: Record<string, unknown>) => {
        if (variables.branch !== undefined) {
          assert.equal(variables.branch, "feature-7");
          return { repository: { pullRequests: { nodes: [{ number: 7 }] } } };
        }
        return { repository: { pullRequest: pr } };
      }) as GraphQL;
      const ctx = context(dir, graphql, async () => "feature-7");
      assert.equal(await main(["status", "--repo", "acme/api", "--no-classify"], ctx), 0, ctx.logs.join("\n"));
      assert.match(ctx.out.join(""), /^# Achados do PR #7/);
    });
  });

  it("reads the config from --config-file (the Action's base-branch config) instead of the repository", async () => {
    await withCacheDir(async (dir) => {
      const file = join(dir, "config.json");
      await writeFile(file, JSON.stringify({ check: { mode: "talvez" } }));
      const ctx = context(dir, fakeGraphQL(openPr()));
      assert.equal(await main(["status", "7", "--repo", "acme/api", "--no-classify", "--config-file", file], ctx), 1);
      assert.match(ctx.logs.join("\n"), /"check.mode" precisa ser/);
      await writeFile(file, "{}");
      const ok = context(dir, fakeGraphQL(openPr()));
      assert.equal(await main(["status", "7", "--repo", "acme/api", "--no-classify", "--config-file", file], ok), 0, ok.logs.join("\n"));
    });
  });

  it("explains in pt-BR when the branch has no open PR", async () => {
    await withCacheDir(async (dir) => {
      const graphql = (async () => ({ repository: { pullRequests: { nodes: [] } } })) as GraphQL;
      const ctx = context(dir, graphql, async () => "sem-pr");
      assert.equal(await main(["status", "--repo", "acme/api", "--no-classify"], ctx), 1);
      assert.match(ctx.logs.join("\n"), /Nenhum PR aberto para a branch "sem-pr"/);
    });
  });
});

describe("commitStatusPayload", () => {
  it("fails with a pending grave and counts it in the pt-BR description", () => {
    assert.deepEqual(commitStatusPayload({ gravePending: 2, pending: 5, decided: 8 }), {
      state: "failure",
      description: "2 graves pendentes · 5 pendentes · 8 decididos",
    });
    assert.equal(commitStatusPayload({ gravePending: 1, pending: 1, decided: 1 }).description, "1 grave pendente · 1 pendente · 1 decidido");
  });

  it("succeeds without pending graves, even with other findings pending", () => {
    assert.deepEqual(commitStatusPayload({ gravePending: 0, pending: 3, decided: 0 }), { state: "success", description: "3 pendentes · 0 decididos" });
  });

  it("never exceeds the 140 characters the API accepts", () => {
    const big = commitStatusPayload({ gravePending: 10 ** 150, pending: 1, decided: 1 });
    assert.ok(big.description.length <= 140);
  });

  it("fails closed with threads left without a theme, saying how many first", () => {
    assert.deepEqual(commitStatusPayload({ gravePending: 0, pending: 3, decided: 2 }, { unthemed: 2 }), {
      state: "failure",
      description: "2 threads sem tema · 3 pendentes · 2 decididos",
    });
    assert.equal(commitStatusPayload({ gravePending: 1, pending: 1, decided: 0 }, { unthemed: 1 }).description, "1 thread sem tema · 1 grave pendente · 1 pendente · 0 decididos");
    assert.deepEqual(commitStatusPayload({ gravePending: 0, pending: 1, decided: 0 }, { unthemed: 0 }).state, "success");
  });
});

describe("postClosureStatus", () => {
  it("posts failure when a classification batch failed and left a thread without a theme", async () => {
    await withCacheDir(async (dir) => {
      const failsLater: Classifier = {
        name: "fake:model",
        async classify(batch) {
          if (batch.some((item) => item.thread.id === "T_STYLE")) throw new Error("timeout");
          return new Map(batch.map((item) => [item.thread.id, THEMES[item.thread.id]!]));
        },
      };
      const logs: string[] = [];
      const report = await runStatus(
        { ...OPTIONS, batchSize: 1, concurrency: 1 },
        { graphql: fakeGraphQL(openPr()), classifier: failsLater, cache: createCache(dir), log: (line) => logs.push(line) },
      );
      assert.match(logs.join("\n"), /lote \d+ falhou/);
      assert.equal(report.summary.classified, 6);

      const calls: unknown[] = [];
      const rest = (async (_method: string, _path: string, body?: unknown) => void calls.push(body)) as Rest;
      const posted = await postClosureStatus(report, { rest }, { dryRun: false, classifierRan: true });
      assert.equal(posted.state, "failure");
      assert.equal(posted.unthemed, 1);
      assert.match(posted.description, /^1 thread sem tema · /);
      assert.equal((calls[0] as { state: string }).state, "failure");
    });
  });

  it("keeps the counts alone without a classifier (--no-classify)", async () => {
    await withCacheDir(async (dir) => {
      const report = await runStatus(OPTIONS, { graphql: fakeGraphQL(openPr()), classifier: null, cache: createCache(dir), log: () => {} });
      const posted = await postClosureStatus(report, { rest: (async () => ({})) as Rest }, { dryRun: true, classifierRan: false });
      assert.equal(posted.state, "success");
      assert.equal(posted.unthemed, 0);
      assert.doesNotMatch(posted.description, /sem tema/);
    });
  });
});

describe("apontiq status --post", () => {
  interface Call {
    method: string;
    path: string;
    body: unknown;
  }

  function postContext(dir: string, node: PullRequestNode, calls: Call[]) {
    return fakeContext({
      env: { APONTIQ_CACHE_DIR: dir },
      git: async (args: string[]) => {
        if (args.includes("--show-toplevel")) throw new Error("not a repo");
        return "";
      },
      graphql: async () => fakeGraphQL(node),
      rest: async () =>
        (async (method: string, path: string, body?: unknown) => {
          calls.push({ method, path, body });
          return {};
        }) as Rest,
    });
  }

  const ARGS = ["status", "7", "--repo", "acme/api", "--no-classify", "--post"];

  it("counts a duplicate group once and posts the status on the head SHA", async () => {
    await withCacheDir(async (dir) => {
      const calls: Call[] = [];
      const ctx = postContext(dir, openPr(), calls);
      await createCache(join(dir, "acme", "api")).saveClassifications(
        Object.fromEntries(Object.entries(THEMES).map(([id, c]) => [id, { ...c, classifier: "fake:model", taxonomyVersion: TAXONOMY_VERSION, classifiedAt: "2026-12-01T00:00:00Z" }])),
      );
      assert.equal(await main(ARGS, ctx), 0, ctx.logs.join("\n"));
      assert.deepEqual(calls, [
        {
          method: "POST",
          path: `/repos/acme/api/statuses/${SHA}`,
          body: {
            state: "failure",
            context: "apontiq/fechamento",
            description: "1 grave pendente · 3 pendentes · 2 decididos",
            target_url: "https://github.com/acme/api/pull/7",
          },
        },
      ]);
      assert.match(ctx.out.join(""), /Status publicado em a1b2c3d: apontiq\/fechamento · failure · 1 grave pendente · 3 pendentes · 2 decididos/);
    });
  });

  it("counts the same in the header, the sections, --json and the --post description", async () => {
    await withCacheDir(async (dir) => {
      await createCache(join(dir, "acme", "api")).saveClassifications(
        Object.fromEntries(Object.entries(THEMES).map(([id, c]) => [id, { ...c, classifier: "fake:model", taxonomyVersion: TAXONOMY_VERSION, classifiedAt: "2026-12-01T00:00:00Z" }])),
      );
      const markdown = postContext(dir, openPr(), []);
      assert.equal(await main([...ARGS, "--dry-run"], markdown), 0, markdown.logs.join("\n"));
      const out = markdown.out.join("");
      assert.match(out, /\n5 achados em 7 threads: 3 pendentes \(1 grave\) · 2 decididos \(1 corrigido, 1 resolvido sem registro\) · 1 grupo de duplicatas\n/);
      assert.match(out, /\n## Pendentes \(3\)\n/);
      assert.match(out, /\n## Decididos \(2\)\n/);
      assert.match(out, /apontiq\/fechamento · failure · 1 grave pendente · 3 pendentes · 2 decididos/);

      const json = postContext(dir, openPr(), []);
      assert.equal(await main([...ARGS, "--dry-run", "--json"], json), 0, json.logs.join("\n"));
      const { summary } = JSON.parse(json.out.join(""));
      assert.deepEqual([summary.findings, summary.pending, summary.decided, summary.gravePending], [5, 3, 2, 1]);
    });
  });

  it("--dry-run prints the payload and calls nothing", async () => {
    await withCacheDir(async (dir) => {
      const calls: Call[] = [];
      const ctx = postContext(dir, openPr(), calls);
      assert.equal(await main([...ARGS, "--dry-run"], ctx), 0, ctx.logs.join("\n"));
      assert.deepEqual(calls, []);
      assert.match(ctx.out.join(""), /Status que seria publicado \(--dry-run\) em a1b2c3d: apontiq\/fechamento · success/);
    });
  });

  it("--dry-run alone is an error", async () => {
    await withCacheDir(async (dir) => {
      const ctx = postContext(dir, openPr(), []);
      assert.equal(await main(["status", "7", "--repo", "acme/api", "--dry-run"], ctx), 1);
      assert.match(ctx.logs.join("\n"), /--dry-run só vale junto com --post/);
    });
  });

  it("refuses a merged or closed PR before classifying or posting", async () => {
    await withCacheDir(async (dir) => {
      for (const [state, text] of [["MERGED", /está mergeado/], ["CLOSED", /está fechado sem merge/]] as const) {
        const calls: Call[] = [];
        const ctx = postContext(dir, { ...openPr(), state, mergedAt: state === "MERGED" ? "2026-12-02T00:00:00Z" : null }, calls);
        assert.equal(await main(ARGS, ctx), 1);
        assert.match(ctx.logs.join("\n"), text);
        assert.match(ctx.logs.join("\n"), /não há o que proteger/);
        assert.deepEqual(calls, []);
      }
    });
  });
});

describe("createRest", () => {
  it("posts JSON with the token and retries on 5xx", async () => {
    const seen: Array<{ url: string; init: RequestInit }> = [];
    const responses = [new Response("boom", { status: 502 }), new Response(JSON.stringify({ id: 1 }), { status: 201 })];
    const rest = createRest("tok", {
      fetch: (async (url: string, init: RequestInit) => {
        seen.push({ url, init });
        return responses.shift()!;
      }) as unknown as typeof fetch,
      sleep: async () => {},
    });
    assert.deepEqual(await rest("POST", "/repos/acme/api/statuses/abc", { state: "success" }), { id: 1 });
    assert.equal(seen.length, 2);
    assert.equal(seen[1]!.url, "https://api.github.com/repos/acme/api/statuses/abc");
    assert.equal((seen[1]!.init.headers as Record<string, string>).authorization, "bearer tok");
    assert.equal(seen[1]!.init.body, JSON.stringify({ state: "success" }));
  });

  it("fails on 4xx without retrying", async () => {
    let calls = 0;
    const rest = createRest("tok", {
      fetch: (async () => {
        calls += 1;
        return new Response("nope", { status: 422 });
      }) as unknown as typeof fetch,
      sleep: async () => {},
    });
    await assert.rejects(rest("POST", "/x", {}), /422/);
    assert.equal(calls, 1);
  });
});

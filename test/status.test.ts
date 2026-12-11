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
import { PULL_REQUEST_QUERY, SAME_HEAD_QUERY, type HeadPullRequestNode, type PullRequestNode } from "../src/github/pull-requests.ts";
import { messagesFor, type Language } from "../src/i18n/language.ts";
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
  return (async (query: string, variables: Record<string, unknown>) => {
    assert.equal(variables.number, node.number);
    if (query === SAME_HEAD_QUERY) {
      assert.equal(variables.sha, node.headRefOid.toLowerCase(), "read again for the SHA that receives the status");
      return { repository: { object: node.headCommit?.nodes[0]?.commit ?? null, pullRequest: { headRef: node.headRef ?? null } } };
    }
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
      const markdown = renderStatusMarkdown(report, "pt-BR");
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
      const lines = renderStatusMarkdown(report, "pt-BR").split("\n");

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
      pullRequest: { number: 3, title: "t", url: "u", state: "OPEN", author: "ana", headSha: SHA, sameHeadPullRequests: [] },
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
    }, "pt-BR");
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
    assert.deepEqual(commitStatusPayload({ gravePending: 2, pending: 5, decided: 8 }, "pt-BR"), {
      state: "failure",
      description: "2 graves pendentes · 5 pendentes · 8 decididos",
    });
    assert.equal(commitStatusPayload({ gravePending: 1, pending: 1, decided: 1 }, "pt-BR").description, "1 grave pendente · 1 pendente · 1 decidido");
  });

  it("succeeds without pending graves, even with other findings pending", () => {
    assert.deepEqual(commitStatusPayload({ gravePending: 0, pending: 3, decided: 0 }, "pt-BR"), { state: "success", description: "3 pendentes · 0 decididos" });
  });

  it("never exceeds the 140 characters the API accepts", () => {
    const big = commitStatusPayload({ gravePending: 10 ** 150, pending: 1, decided: 1 }, "pt-BR");
    assert.ok(big.description.length <= 140);
  });

  it("fails closed with threads left without a theme, saying how many first", () => {
    assert.deepEqual(commitStatusPayload({ gravePending: 0, pending: 3, decided: 2 }, "pt-BR", { unthemed: 2 }), {
      state: "failure",
      description: "2 threads sem tema · 3 pendentes · 2 decididos",
    });
    assert.equal(commitStatusPayload({ gravePending: 1, pending: 1, decided: 0 }, "pt-BR", { unthemed: 1 }).description, "1 thread sem tema · 1 grave pendente · 1 pendente · 0 decididos");
    assert.deepEqual(commitStatusPayload({ gravePending: 0, pending: 1, decided: 0 }, "pt-BR", { unthemed: 0 }).state, "success");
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
      const posted = await postClosureStatus(report, { rest, graphql: fakeGraphQL(openPr()) }, { dryRun: false, classifierRan: true, language: "pt-BR" });
      assert.equal(posted.state, "failure");
      assert.equal(posted.unthemed, 1);
      assert.match(posted.description, /^1 thread sem tema · /);
      assert.equal((calls[0] as { state: string }).state, "failure");
    });
  });

  it("keeps the counts alone without a classifier (--no-classify)", async () => {
    await withCacheDir(async (dir) => {
      const report = await runStatus(OPTIONS, { graphql: fakeGraphQL(openPr()), classifier: null, cache: createCache(dir), log: () => {} });
      const posted = await postClosureStatus(report, { rest: (async () => ({})) as Rest, graphql: fakeGraphQL(openPr()) }, { dryRun: true, classifierRan: false, language: "pt-BR" });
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

const STACKED_SHA = "c0ffeec0ffeec0ffeec0ffeec0ffeec0ffeec0ff";

const openOn = (number: number, headRefOid = SHA): HeadPullRequestNode => ({ number, state: "OPEN", headRefOid, baseRepository: { nameWithOwner: "acme/api" } });

/** `node` with the PRs GitHub lists next to its head commit. */
function sharingHead(node: PullRequestNode, others: HeadPullRequestNode[]): PullRequestNode {
  const list = { pageInfo: { hasNextPage: false, endCursor: null }, nodes: [openOn(node.number), ...others] };
  return { ...node, headCommit: { nodes: [{ commit: { id: "C_HEAD", associatedPullRequests: list } }] }, headRef: null };
}

describe("status with another open PR on the same head commit", () => {
  function sameHeadContext(dir: string, node: PullRequestNode, language: Language = "pt-BR", posted: unknown[] = []) {
    return fakeContext({
      language,
      env: { APONTIQ_CACHE_DIR: dir },
      git: async (args: string[]) => {
        if (args.includes("--show-toplevel")) throw new Error("not a repo");
        return "";
      },
      graphql: async () => fakeGraphQL(node),
      rest: async () => (async (_method: string, _path: string, body?: unknown) => void posted.push(body)) as Rest,
    });
  }

  const POST = ["status", "7", "--repo", "acme/api", "--no-classify", "--post"];

  it("posts failure with the other PR first in the description, even without a pending severe finding", async () => {
    await withCacheDir(async (dir) => {
      const alone: unknown[] = [];
      assert.equal(await main(POST, sameHeadContext(dir, openPr(), "pt-BR", alone)), 0);
      assert.deepEqual(alone, [{ state: "success", context: "apontiq/fechamento", description: "4 pendentes · 3 decididos", target_url: "https://github.com/acme/api/pull/7" }]);

      const posted: unknown[] = [];
      const ctx = sameHeadContext(dir, sharingHead(openPr(), [openOn(8)]), "pt-BR", posted);
      assert.equal(await main(POST, ctx), 1, ctx.logs.join("\n"));
      assert.deepEqual(posted, [
        {
          state: "failure",
          context: "apontiq/fechamento",
          description: "outro PR aberto tem este mesmo commit · PR #8 · 4 pendentes · 3 decididos",
          target_url: "https://github.com/acme/api/pull/7",
        },
      ]);
      assert.match(ctx.out.join(""), /Status publicado em a1b2c3d: apontiq\/fechamento · failure · outro PR aberto tem este mesmo commit · PR #8 · /);
      assert.match(ctx.logs.join("\n"), /^Outro PR aberto, #8, tem este mesmo commit de cabeça\. .*Feche o outro PR ou faça este apontar para um commit de cabeça diferente, e rode de novo\.$/m);
    });
  });

  it("fails --dry-run the same way, and says so for every other PR", async () => {
    await withCacheDir(async (dir) => {
      const ctx = sameHeadContext(dir, sharingHead(openPr(), [openOn(9), openOn(8)]));
      assert.equal(await main([...POST, "--dry-run"], ctx), 1, ctx.logs.join("\n"));
      assert.match(ctx.out.join(""), /\(--dry-run\) em a1b2c3d: apontiq\/fechamento · failure · 2 outros PRs abertos têm este mesmo commit · PRs #8, #9 · 4 pendentes/);
      assert.match(ctx.logs.join("\n"), /^Outros PRs abertos, #8 e #9, têm este mesmo commit de cabeça\. .*Feche os outros PRs ou faça este apontar para um commit de cabeça diferente/m);
    });
  });

  it("does not count an open PR that only contains the commit, with its head further on (a stacked branch)", async () => {
    await withCacheDir(async (dir) => {
      const posted: unknown[] = [];
      const ctx = sameHeadContext(dir, sharingHead(openPr(), [openOn(9, STACKED_SHA)]), "pt-BR", posted);
      assert.equal(await main(POST, ctx), 0, ctx.logs.join("\n"));
      assert.equal((posted[0] as { state: string }).state, "success");
      assert.doesNotMatch(ctx.out.join("") + ctx.logs.join("\n"), /#9/);
    });
  });

  it("warns in the report without --post, and lists the other PRs in --json under the same schemaVersion", async () => {
    await withCacheDir(async (dir) => {
      const node = sharingHead(openPr(), [openOn(8)]);
      const markdown = sameHeadContext(dir, node);
      assert.equal(await main(["status", "7", "--repo", "acme/api", "--no-classify"], markdown), 0, markdown.logs.join("\n"));
      const lines = markdown.out.join("").split("\n");
      assert.equal(
        lines[4],
        "_Outro PR aberto, #8, tem este mesmo commit de cabeça: o `apontiq/fechamento` é do commit, não do PR, então o `--post` publica failure até o outro PR fechar ou este ter um commit de cabeça diferente._",
      );

      const json = sameHeadContext(dir, node);
      assert.equal(await main(["status", "7", "--repo", "acme/api", "--no-classify", "--json"], json), 0, json.logs.join("\n"));
      const report = JSON.parse(json.out.join(""));
      assert.equal(report.schemaVersion, 2);
      assert.deepEqual(report.pullRequest.sameHeadPullRequests, [8]);

      const alone = sameHeadContext(dir, openPr());
      assert.equal(await main(["status", "7", "--repo", "acme/api", "--no-classify", "--json"], alone), 0);
      assert.deepEqual(JSON.parse(alone.out.join("")).pullRequest.sameHeadPullRequests, []);
    });
  });

  it("reads the other PRs again right before posting, so a PR opened or closed during the classification counts", async () => {
    await withCacheDir(async (dir) => {
      /** The PR as read first, and the PRs GitHub lists next to its head commit when the status is about to go out. */
      const run = async (first: PullRequestNode, atPost: HeadPullRequestNode[]) => {
        const posted: unknown[] = [];
        const ctx = sameHeadContext(dir, first, "pt-BR", posted);
        ctx.graphql = async () =>
          (async (query: string) =>
            query === SAME_HEAD_QUERY
              ? { repository: { object: sharingHead(openPr(), atPost).headCommit!.nodes[0]!.commit, pullRequest: { headRef: null } } }
              : { repository: { pullRequest: first } }) as GraphQL;
        return { code: await main(POST, ctx), posted: posted as Array<{ state: string; description: string }>, ctx };
      };

      const opened = await run(openPr(), [openOn(8)]);
      assert.equal(opened.code, 1);
      assert.equal(opened.posted[0]!.state, "failure");
      assert.match(opened.posted[0]!.description, /^outro PR aberto tem este mesmo commit · PR #8 · /);
      assert.match(opened.ctx.logs.join("\n"), /^Outro PR aberto, #8, tem este mesmo commit de cabeça\./m);

      const closed = await run(sharingHead(openPr(), [openOn(8)]), []);
      assert.equal(closed.code, 0, closed.ctx.logs.join("\n"));
      assert.deepEqual(closed.posted[0], { state: "success", context: "apontiq/fechamento", description: "4 pendentes · 3 decididos", target_url: "https://github.com/acme/api/pull/7" });
    });
  });

  it("publishes failure, and exits with 1, when the other PRs cannot be read again before posting", async () => {
    await withCacheDir(async (dir) => {
      const run = async (language: Language, atPost: (query: string) => unknown) => {
        const posted: unknown[] = [];
        const ctx = sameHeadContext(dir, openPr(), language, posted);
        ctx.graphql = async () =>
          (async (query: string) => (query === PULL_REQUEST_QUERY ? { repository: { pullRequest: openPr() } } : atPost(query))) as GraphQL;
        return { code: await main(POST, ctx), posted: posted as Array<{ state: string; description: string }>, logs: ctx.logs.join("\n") };
      };

      const refused = await run("pt-BR", () => Promise.reject(new Error("GitHub respondeu 502")));
      assert.equal(refused.code, 1);
      assert.deepEqual(refused.posted.map(({ state, description }) => [state, description]), [["failure", "não deu para conferir os outros PRs com este commit · 4 pendentes · 3 decididos"]]);
      assert.match(refused.logs, /^Não deu para conferir os outros PRs abertos com este commit de cabeça \(GitHub respondeu 502\), então o status é failure\. Rode de novo\.$/m);

      const list = (hasNextPage: boolean) => ({ pageInfo: { hasNextPage, endCursor: hasNextPage ? "c-1" : null }, nodes: [openOn(7)] });
      const cut = await run("en", (query) =>
        query === SAME_HEAD_QUERY ? { repository: { object: { id: "C_HEAD", associatedPullRequests: list(true) }, pullRequest: { headRef: null } } } : { node: null },
      );
      assert.equal(cut.code, 1);
      assert.deepEqual(cut.posted.map(({ state, description }) => [state, description]), [["failure", "could not check the other PRs with this commit · 4 pending · 3 decided"]]);
      assert.match(cut.logs, /^Could not check the other open PRs with this head commit \(GitHub stopped returning the PRs on the head commit of PR #7\.\), so the status is failure\. Run it again\.$/m);
    });
  });

  it("still ends with the POST's own error when that fails too", async () => {
    await withCacheDir(async (dir) => {
      const ctx = sameHeadContext(dir, openPr());
      ctx.graphql = async () =>
        (async (query: string) => (query === PULL_REQUEST_QUERY ? { repository: { pullRequest: openPr() } } : Promise.reject(new Error("GitHub respondeu 502")))) as GraphQL;
      ctx.rest = async () => (async () => Promise.reject(new Error("GitHub respondeu 403"))) as Rest;
      assert.equal(await main(POST, ctx), 1);
      assert.equal(ctx.logs.at(-1), "apontiq: GitHub respondeu 403");
    });
  });

  it("warns on a PR without findings too, and only while the PR is open", async () => {
    await withCacheDir(async (dir) => {
      const empty = sameHeadContext(dir, sharingHead({ ...prNode(7, "2026-12-01T00:00:00Z"), state: "OPEN", mergedAt: null }, [openOn(8)]));
      assert.equal(await main(["status", "7", "--repo", "acme/api", "--no-classify"], empty), 0, empty.logs.join("\n"));
      assert.match(empty.out.join(""), /\n_Outro PR aberto, #8, tem este mesmo commit de cabeça: .*\n\nNenhum achado neste PR\.\n/);

      const merged = sameHeadContext(dir, sharingHead(prNode(7, "2026-12-01T00:00:00Z"), [openOn(8)]));
      assert.equal(await main(["status", "7", "--repo", "acme/api", "--no-classify"], merged), 0, merged.logs.join("\n"));
      assert.doesNotMatch(merged.out.join(""), /#8/);
    });
  });

  it("says it in English: description, report and failure", async () => {
    await withCacheDir(async (dir) => {
      const posted: unknown[] = [];
      const ctx = sameHeadContext(dir, sharingHead(openPr(), [openOn(8)]), "en", posted);
      assert.equal(await main(POST, ctx), 1, ctx.logs.join("\n"));
      assert.equal((posted[0] as { description: string }).description, "another open PR has this same commit · PR #8 · 4 pending · 3 decided");
      assert.match(
        ctx.out.join(""),
        /\n_Another open PR, #8, has this same head commit: `apontiq\/fechamento` belongs to the commit, not to the PR, so `--post` publishes failure until the other PR closes or this one has a different head commit\._\n/,
      );
      assert.match(ctx.logs.join("\n"), /^Another open PR, #8, has this same head commit\. .*Close the other PR or make this one point to a different head commit, and run it again\.$/m);
    });
  });

  it("builds the description with every cause first, then the other PRs, then the counts, in both languages", () => {
    assert.deepEqual(commitStatusPayload({ gravePending: 0, pending: 0, decided: 0 }, "pt-BR", { sameHead: [8] }), {
      state: "failure",
      description: "outro PR aberto tem este mesmo commit · PR #8 · 0 pendentes · 0 decididos",
    });
    assert.equal(
      commitStatusPayload({ gravePending: 1, pending: 2, decided: 0 }, "en", { sameHead: [8, 9, 10], unthemed: 1 }).description,
      "3 other open PRs have this same commit · 1 thread without a theme · PRs #8, #9, #10 · 1 severe pending · 2 pending · 0 decided",
    );
    assert.equal(
      commitStatusPayload({ gravePending: 0, pending: 1, decided: 0 }, "pt-BR", { sameHead: [8, 9], unthemed: 2 }).description,
      "2 outros PRs abertos têm este mesmo commit · 2 threads sem tema · PRs #8, #9 · 1 pendente · 0 decididos",
    );
    assert.equal(commitStatusPayload({ gravePending: 0, pending: 1, decided: 0 }, "pt-BR", { sameHead: [] }).state, "success");
  });

  it("keeps the cause first and the description within 140 characters with large numbers", () => {
    const most = Number.MAX_SAFE_INTEGER;
    for (const [language, cause] of [["en", "another open PR has this same commit"], ["pt-BR", "outro PR aberto tem este mesmo commit"]] as const) {
      const { state, description } = commitStatusPayload({ gravePending: most, pending: most, decided: most }, language, { sameHead: [999999], unthemed: most });
      assert.equal(state, "failure");
      assert.ok(description.length <= 140, `${language}: ${description.length} characters`);
      assert.ok(description.startsWith(`${cause} · `), description);
    }
  });

  it("keeps both causes and the counts with twenty six-digit PRs, showing only whole PR numbers and how many did not fit", () => {
    const prs = Array.from({ length: 20 }, (_, index) => 100001 + index);
    for (const [language, causes, counts] of [
      ["en", "20 other open PRs have this same commit · 1 thread without a theme · PRs #100001, ", " · 1 pending · 0 decided"],
      ["pt-BR", "20 outros PRs abertos têm este mesmo commit · 1 thread sem tema · PRs #100001, ", " · 1 pendente · 0 decididos"],
    ] as const) {
      const { state, description } = commitStatusPayload({ gravePending: 0, pending: 1, decided: 0 }, language, { sameHead: prs, unthemed: 1 });
      assert.equal(state, "failure");
      assert.ok(description.length <= 140, `${language}: ${description.length} characters`);
      assert.ok(description.startsWith(causes), description);
      assert.ok(description.endsWith(counts), description);
      const shown = [...description.matchAll(/#(\d+)/g)].map((match) => Number(match[1]));
      assert.deepEqual(shown, prs.slice(0, shown.length), `${language}: only whole numbers, in order: ${description}`);
      assert.match(description, new RegExp(` \\+${prs.length - shown.length} · `), `${language}: says how many did not fit: ${description}`);
    }
  });
});

describe("status in English", () => {
  function englishContext(dir: string, node: PullRequestNode, language: Language = "en") {
    return fakeContext({
      language,
      env: { APONTIQ_CACHE_DIR: dir },
      git: async (args: string[]) => {
        if (args.includes("--show-toplevel")) throw new Error("not a repo");
        return "";
      },
      graphql: async () => fakeGraphQL(node),
      rest: async () => (async () => ({})) as Rest,
    });
  }

  async function cacheThemes(dir: string): Promise<void> {
    await createCache(join(dir, "acme", "api")).saveClassifications(
      Object.fromEntries(Object.entries(THEMES).map(([id, c]) => [id, { ...c, classifier: "fake:model", taxonomyVersion: TAXONOMY_VERSION, classifiedAt: "2026-12-01T00:00:00Z" }])),
    );
  }

  it("renders the findings, states, labels and sections in English", async () => {
    await withCacheDir(async (dir) => {
      const report = await runStatus({ ...OPTIONS, language: "en" }, { graphql: fakeGraphQL(openPr()), classifier: fakeClassifier([]), cache: createCache(dir), log: () => {} });
      const markdown = renderStatusMarkdown(report, "en");
      const lines = markdown.split("\n");

      assert.equal(lines[0], "# Findings on PR #7: PR 7");
      assert.equal(lines[2], "https://github.com/acme/api/pull/7 · open · by ana");
      assert.equal(lines[4], "5 findings in 7 threads: 3 pending (2 severe) · 2 decided (1 fixed, 1 resolved without a record) · 1 duplicate group");
      assert.equal(lines[6], "Themes by fake:model.");
      assert.ok(markdown.indexOf("## Pending (3)") > 0 && markdown.indexOf("## Decided (2)") > markdown.indexOf("## Pending (3)"));

      const tenantLine = lines.findIndex((line) => line.includes(`[${findingShortId("T_TENANT_DUP")}]`));
      assert.match(lines[tenantLine]!, /^- \*\*SEVERE\*\* · `autorizacao-tenant` · `app\/c\.rb:46` · bruno \(peer\) · \[/);
      assert.match(lines[tenantLine + 2]!, /^  - duplicate: `app\/c\.rb:40` · coderabbitai \(bot\) · pending · \[/);
      assert.match(lines[tenantLine + 3]!, /^  - duplicate: `app\/c\.rb:44` \(outdated\) · bruno \(peer\) · changed without a record · \[/);
      assert.match(markdown, /\n- fixed · `n-mais-1` · `app\/a\.rb:5` · coderabbitai \(bot\) · \[/);
      assert.doesNotMatch(markdown, /Achados|pendente|colega|GRAVE|duplicata|desatualizada/);
    });
  });

  it("writes the bot severity, a missing theme, a merged PR and an empty PR in English", async () => {
    await withCacheDir(async (dir) => {
      const node = {
        ...prNode(7, "2026-12-01T00:00:00Z", [
          at(threadNode("T_BOT_FIXED", [["coderabbitai", CODERABBIT_BODY, "Bot"]]), "app/x.rb", 12, "2026-12-01T01:00:00Z"),
          at(threadNode("T_NEW", [["bruno", "nome ruim"]]), "app/y.rb", 3, "2026-12-01T02:00:00Z"),
        ]),
        state: "MERGED" as const,
      };
      const logs: string[] = [];
      const report = await runStatus({ ...OPTIONS, language: "en" }, { graphql: fakeGraphQL(node), classifier: null, cache: createCache(dir), log: (line) => logs.push(line) });
      assert.deepEqual(logs, ["Fetching PR #7 of acme/api…", "PR #7 is merged: findings without a decision show as ignored."]);

      const markdown = renderStatusMarkdown(report, "en");
      assert.match(markdown, /· merged · by ana/);
      assert.match(markdown, /\n2 findings in 2 threads: 2 ignored\n/);
      assert.match(markdown, /\n_2 threads without a theme: without a classification there is no severe mark and no duplicate\._\n/);
      assert.match(markdown, /\n## Ignored at merge \(2\)\n/);
      assert.match(markdown, /- _no theme_ · severity high \(Major\) · `app\/x\.rb:12` · coderabbitai \(bot\) · \[/);

      const empty = renderStatusMarkdown({ ...report, summary: { ...report.summary, threads: 0, findings: 0 }, findings: [] }, "en");
      assert.match(empty, /\nNo findings on this PR\.\n/);
    });
  });

  it("builds the commit status description in English, the failure cause first", () => {
    assert.deepEqual(commitStatusPayload({ gravePending: 2, pending: 5, decided: 8 }, "en"), { state: "failure", description: "2 severe pending · 5 pending · 8 decided" });
    assert.deepEqual(commitStatusPayload({ gravePending: 0, pending: 1, decided: 1 }, "en"), { state: "success", description: "1 pending · 1 decided" });
    assert.deepEqual(commitStatusPayload({ gravePending: 1, pending: 1, decided: 0 }, "en", { unthemed: 1 }), {
      state: "failure",
      description: "1 thread without a theme · 1 severe pending · 1 pending · 0 decided",
    });
    assert.equal(commitStatusPayload({ gravePending: 0, pending: 3, decided: 2 }, "en", { unthemed: 2 }).description, "2 threads without a theme · 3 pending · 2 decided");
  });

  it("fits the longest description in 140 characters in both languages, keeping every count and the cause first", () => {
    const most = Number.MAX_SAFE_INTEGER;
    for (const [language, cause] of [["en", "threads without a theme"], ["pt-BR", "threads sem tema"]] as const) {
      const { state, description } = commitStatusPayload({ gravePending: most, pending: most, decided: most }, language, { unthemed: most });
      assert.equal(state, "failure");
      assert.ok(description.length <= 140, `${language}: ${description.length} characters`);
      assert.ok(description.startsWith(`${most} ${cause} · `), description);
      assert.equal(description.split(" · ").length, 4, `${language}: no count was cut: ${description}`);
    }
  });

  it("posts the English description and confirms in English, under the same context and state", async () => {
    await withCacheDir(async (dir) => {
      await cacheThemes(dir);
      const calls: unknown[] = [];
      const ctx = englishContext(dir, openPr());
      ctx.rest = async () => (async (_method: string, _path: string, body?: unknown) => void calls.push(body)) as Rest;
      assert.equal(await main(["status", "7", "--repo", "acme/api", "--no-classify", "--post"], ctx), 0, ctx.logs.join("\n"));
      assert.deepEqual(calls, [
        { state: "failure", context: "apontiq/fechamento", description: "1 severe pending · 3 pending · 2 decided", target_url: "https://github.com/acme/api/pull/7" },
      ]);
      assert.match(ctx.out.join(""), /\nStatus published on a1b2c3d: apontiq\/fechamento · failure · 1 severe pending · 3 pending · 2 decided\n/);

      const dryRun = englishContext(dir, openPr());
      assert.equal(await main(["status", "7", "--repo", "acme/api", "--no-classify", "--post", "--dry-run"], dryRun), 0);
      assert.match(dryRun.out.join(""), /Status that would be published \(--dry-run\) on a1b2c3d: apontiq\/fechamento · failure · 1 severe pending/);
    });
  });

  it("warns in English about threads without a theme, and fails closed when the classifier left one", async () => {
    await withCacheDir(async (dir) => {
      const unclassified = englishContext(dir, openPr());
      assert.equal(await main(["status", "7", "--repo", "acme/api", "--no-classify", "--post", "--dry-run"], unclassified), 0);
      assert.ok(unclassified.logs.includes("7 threads without a theme: the status may underestimate the severe findings."), unclassified.logs.join("\n"));

      const report = await runStatus(
        { ...OPTIONS, language: "en", batchSize: 1, concurrency: 1 },
        {
          graphql: fakeGraphQL(openPr()),
          classifier: {
            name: "fake:model",
            async classify(batch) {
              if (batch.some((item) => item.thread.id === "T_STYLE")) throw new Error("timeout");
              return new Map(batch.map((item) => [item.thread.id, THEMES[item.thread.id]!]));
            },
          },
          cache: createCache(join(dir, "other")),
          log: () => {},
        },
      );
      const posted = await postClosureStatus(report, { rest: (async () => ({})) as Rest, graphql: fakeGraphQL(openPr()) }, { dryRun: true, classifierRan: true, language: "en" });
      assert.equal(posted.state, "failure");
      assert.equal(posted.context, "apontiq/fechamento");
      assert.match(posted.description, /^1 thread without a theme · /);
    });
  });

  it("explains the failure for threads left without a theme in each language", () => {
    assert.equal(
      messagesFor("en").status.unthemedFailure(1),
      "1 thread was left without a theme, so the status is failure: without a theme there is no knowing whether it is severe. Run it again to classify only what is missing.",
    );
    assert.match(messagesFor("en").status.unthemedFailure(2), /^2 threads were left without a theme, so the status is failure/);
    assert.equal(
      messagesFor("pt-BR").status.unthemedFailure(1),
      "1 thread ficou sem tema, então o status é failure: sem tema não se sabe se há grave. Rode de novo para classificar só o que faltou.",
    );
    assert.match(messagesFor("pt-BR").status.unthemedFailure(2), /^2 threads ficaram sem tema/);
  });

  it("errors in English", async () => {
    await withCacheDir(async (dir) => {
      const dryRunAlone = englishContext(dir, openPr());
      assert.equal(await main(["status", "7", "--repo", "acme/api", "--dry-run"], dryRunAlone), 1);
      assert.equal(dryRunAlone.logs.at(-1), "apontiq: --dry-run only works with --post.");

      const twoPrs = englishContext(dir, openPr());
      assert.equal(await main(["status", "7", "8", "--repo", "acme/api"], twoPrs), 1);
      assert.equal(twoPrs.logs.at(-1), "apontiq: Pass at most one PR number.");

      for (const [state, text] of [["MERGED", "merged"], ["CLOSED", "closed without merge"]] as const) {
        const ctx = englishContext(dir, { ...openPr(), state, mergedAt: state === "MERGED" ? "2026-12-02T00:00:00Z" : null });
        assert.equal(await main(["status", "7", "--repo", "acme/api", "--no-classify", "--post"], ctx), 1);
        assert.equal(ctx.logs.at(-1), `apontiq: PR #7 is ${text}: there is nothing to protect, so the apontiq/fechamento status was not published.`);
      }
    });
  });

  it("keeps --json byte-identical across languages, while the --post confirmation follows the language", async () => {
    await withCacheDir(async (dir) => {
      await cacheThemes(dir);
      const runs = new Map<Language, ReturnType<typeof englishContext>>();
      for (const language of ["en", "pt-BR"] as const) {
        const ctx = englishContext(dir, openPr(), language);
        assert.equal(await main(["status", "7", "--repo", "acme/api", "--no-classify", "--json", "--post", "--dry-run"], ctx), 0, ctx.logs.join("\n"));
        runs.set(language, ctx);
      }
      const en = runs.get("en")!;
      const ptBR = runs.get("pt-BR")!;
      assert.equal(en.out.join(""), ptBR.out.join(""));
      assert.equal(JSON.parse(en.out.join("")).schemaVersion, 2);
      assert.match(en.logs.at(-1)!, /^Status that would be published \(--dry-run\) on a1b2c3d: apontiq\/fechamento · failure · 1 severe pending/);
      assert.match(ptBR.logs.at(-1)!, /^Status que seria publicado \(--dry-run\) em a1b2c3d: apontiq\/fechamento · failure · 1 grave pendente/);
    });
  });

  it("logs the PR fetch of resolve in English too", async () => {
    await withCacheDir(async (dir) => {
      const ctx = englishContext(dir, { ...openPr(), state: "CLOSED" });
      assert.equal(await main(["resolve", "7", "--repo", "acme/api", "--no-classify"], ctx), 0, ctx.logs.join("\n"));
      assert.deepEqual(ctx.logs.slice(0, 2), ["Fetching PR #7 of acme/api…", "PR #7 is closed without merge."]);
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

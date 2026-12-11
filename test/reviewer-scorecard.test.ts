import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { TAXONOMY_VERSION } from "../src/domain/taxonomy.ts";
import type { Classification, ThreadComment } from "../src/domain/types.ts";
import type { GraphQL } from "../src/github/graphql.ts";
import { main } from "../src/main.ts";
import { buildReport, toRows, type ReviewerScore } from "../src/report/aggregate.ts";
import { renderMarkdown } from "../src/report/markdown.ts";
import { cacheDir, createCache, type CachedClassification } from "../src/store/cache.ts";
import { comment, fakeContext, prNode, pullRequest, thread, threadNode } from "./fixtures.ts";

const bot = (login: string, body: string, overrides: Partial<ThreadComment> = {}): ThreadComment => comment(login, body, { authorIsBot: true, ...overrides });

const resolvedChanged = thread([bot("coderabbitai", "N+1 no loop")], { isResolved: true, isOutdated: true });
const resolvedUnchanged = thread([bot("coderabbitai", "nome ruim")], { isResolved: true });
const ignoredGrave = thread([bot("coderabbitai", "vaza entre tenants")]);
const botReplies = thread([bot("coderabbitai", "falta validar a entrada"), bot("coderabbitai", "Obrigado pela correção!"), bot("github-actions", "Corrigido.")]);
const copilotFixed = thread([bot("copilot-pull-request-reviewer", "falta timeout"), comment("ana", "corrigido em a1b2c3d")]);
const peerChanged = thread([comment("bruno", "log faltando")], { isOutdated: true });
const peerRefused = thread([comment("ana", "renomeia"), comment("carla", "mantive, é o termo do domínio")]);
const selfIgnored = thread([comment("carla", "falta cobrir o caso vazio")]);

const prs = [
  pullRequest(7, [resolvedChanged, resolvedUnchanged, ignoredGrave, copilotFixed, peerChanged]),
  pullRequest(8, [botReplies, peerRefused, selfIgnored], { author: "carla" }),
];

const classifications = new Map<string, Classification>([
  [resolvedChanged.id, { theme: "n-mais-1", newLabel: null, verdict: "sem_resposta" }],
  [resolvedUnchanged.id, { theme: "nomeacao-estilo", newLabel: null, verdict: "sem_resposta" }],
  [ignoredGrave.id, { theme: "autorizacao-tenant", newLabel: null, verdict: "sem_resposta" }],
  [botReplies.id, { theme: "validacao-entrada", newLabel: null, verdict: "aceite" }],
  [copilotFixed.id, { theme: "timeout-retry-externo", newLabel: null, verdict: "aceite" }],
  [peerChanged.id, { theme: "log-metrica", newLabel: null, verdict: "sem_resposta" }],
  [peerRefused.id, { theme: "nomeacao-estilo", newLabel: null, verdict: "recusa" }],
  [selfIgnored.id, { theme: "spec-caso-faltando", newLabel: null, verdict: "sem_resposta" }],
]);

function report(withClassifier: boolean) {
  return buildReport({
    repo: "acme/api",
    since: new Date("2026-06-06T00:00:00Z"),
    until: new Date("2026-12-06T00:00:00Z"),
    prs,
    rows: toRows(prs, withClassifier ? classifications : new Map()),
    classifiers: withClassifier ? ["claude-code:sonnet"] : [],
  });
}

function section(markdown: string): string {
  const start = markdown.indexOf("## Placar dos revisores");
  assert.ok(start >= 0, "the report has the scorecard section");
  const end = markdown.indexOf("\n## ", start + 1);
  return markdown.slice(start, end < 0 ? undefined : end);
}

function score(reviewer: string | null, kind: ReviewerScore["kind"]): ReviewerScore {
  const found = report(true).reviewerScorecard.find((row) => row.reviewer === reviewer && row.kind === kind);
  assert.ok(found, `row for ${reviewer ?? kind}`);
  return found;
}

describe("reviewer scorecard", () => {
  it("gives each bot its own row by login and groups people without naming them", () => {
    const rows = report(true).reviewerScorecard.map((row) => [row.reviewer, row.kind, row.findings, row.prs]);
    assert.deepEqual(rows, [
      ["coderabbitai[bot]", "bot", 4, 2],
      [null, "peer", 2, 2],
      ["copilot-pull-request-reviewer[bot]", "bot", 1, 1],
      [null, "self", 1, 1],
    ]);

    const table = section(renderMarkdown(report(true), "pt-BR"));
    assert.match(table, /\| `coderabbitai\[bot\]` \| 4 \| 2 \|/);
    assert.match(table, /\| `copilot-pull-request-reviewer\[bot\]` \| 1 \| 1 \|/);
    assert.match(table, /\| Colegas \| 2 \| 2 \|/);
    assert.match(table, /\| Autor do PR \(self-review\) \| 1 \| 1 \|/);
    for (const person of ["ana", "bruno", "carla"]) assert.doesNotMatch(table, new RegExp(`\\b${person}\\b`));
    const json = JSON.stringify(report(true).reviewerScorecard);
    for (const person of ["ana", "bruno", "carla"]) assert.doesNotMatch(json, new RegExp(`\\b${person}\\b`));
  });

  it("splits each row into closure shares that add up to all its findings", () => {
    for (const row of report(true).reviewerScorecard) {
      const { closure } = row;
      assert.equal(closure.total, row.findings);
      assert.equal(row.resolvedChangedLine + row.resolvedUnchanged, closure.resolvido_sem_registro);
      const parts = closure.corrigido + closure.recusado + row.resolvedChangedLine + row.resolvedUnchanged + closure.alterado_sem_registro + closure.ignorado;
      assert.equal(parts, row.findings, `${row.reviewer ?? row.kind}`);
      assert.equal(row.changedCode, closure.corrigido + row.resolvedChangedLine + closure.alterado_sem_registro);
    }

    const table = section(renderMarkdown(report(true), "pt-BR"));
    assert.match(
      table,
      /\| Revisor \| Achados \| PRs \| Corrigido \| Recusado \| Resolvido, linha alterada \| Resolvido, sem mudança \| Alterado sem registro \| Ignorado \| Mudou o código \| Tema grave \| Graves ignorados \|/,
    );
    assert.match(table, /\| `coderabbitai\[bot\]` \| 4 \| 2 \| 0% \| 0% \| 25% \| 25% \| 0% \| 50% \| 25% \| 50% \| 100% \|/);
    assert.match(table, /\| Colegas \| 2 \| 2 \| 0% \| 50% \| 0% \| 0% \| 50% \| 0% \| 50% \| 0% \| — \|/);
    assert.match(table, /\| `copilot-pull-request-reviewer\[bot\]` \| 1 \| 1 \| 100% \| 0% \| 0% \| 0% \| 0% \| 0% \| 100% \| 0% \| — \|/);
    assert.match(table, /sinal, não prova/);
  });

  it("counts a resolved thread whose line changed as changed code, and a resolved one with the line intact as not", () => {
    const coderabbit = score("coderabbitai[bot]", "bot");
    assert.deepEqual([coderabbit.closure.corrigido, coderabbit.resolvedChangedLine, coderabbit.resolvedUnchanged, coderabbit.closure.alterado_sem_registro], [0, 1, 1, 0]);
    assert.equal(coderabbit.changedCode, 1);
  });

  it("splits resolved threads by whether the line changed", () => {
    const coderabbit = score("coderabbitai[bot]", "bot");
    assert.equal(coderabbit.closure.resolvido_sem_registro, 2);
    assert.equal(coderabbit.resolvedChangedLine, 1, "resolved and outdated");
    assert.equal(coderabbit.resolvedUnchanged, 1, "resolved with the line intact");

    const lone = [pullRequest(9, [thread([bot("coderabbitai", "x")], { isResolved: true, isOutdated: true })])];
    const only = buildReport({ repo: "acme/api", since: new Date(), until: new Date(), prs: lone, rows: toRows(lone, new Map()), classifiers: [] });
    assert.deepEqual([only.reviewerScorecard[0]!.resolvedChangedLine, only.reviewerScorecard[0]!.resolvedUnchanged], [1, 0]);
  });

  it("does not count bot replies, from the reviewer itself or another bot, as anyone's answer", () => {
    const full = report(true);
    assert.equal(full.closureByKind.bot.corrigido, 2, "the closure section still reads the bot replies through the verdict");

    const coderabbit = score("coderabbitai[bot]", "bot");
    assert.equal(coderabbit.closure.corrigido, 0);
    assert.equal(coderabbit.closure.ignorado, 2);
    assert.match(section(renderMarkdown(full, "pt-BR")), /Respostas de bots, do próprio revisor ou de outro, não contam como resposta/);
  });

  it("reads the verdict over people's replies alone, so a bot's 'corrigido' after a person's 'vou verificar' fixes nothing", () => {
    const mixed = thread([bot("coderabbitai", "vaza entre tenants"), comment("bruno", "vou verificar"), bot("github-actions", "Corrigido.")]);
    const own = [pullRequest(9, [mixed])];
    const rows = toRows(own, new Map([[mixed.id, { theme: "autorizacao-tenant", newLabel: null, verdict: "aceite", peopleVerdict: "ambigua" }]]));
    assert.equal(rows[0]!.closure, "corrigido", "the closure section still reads the bot reply through the full verdict (ADR-0008)");
    assert.equal(rows[0]!.closureWithoutBotReplies, "ignorado");

    const placar = buildReport({ repo: "acme/api", since: new Date(), until: new Date(), prs: own, rows, classifiers: ["claude-code:sonnet"] }).reviewerScorecard[0]!;
    assert.deepEqual([placar.closure.corrigido, placar.changedCode, placar.graveIgnored], [0, 0, 1]);
  });

  it("decides by the flags where bots and people replied but the classification has no people-only verdict, and by the full one where no bot replied", () => {
    const mixed = thread([bot("coderabbitai", "falta timeout"), comment("bruno", "vou verificar"), bot("github-actions", "Corrigido.")], { isOutdated: true });
    const people = thread([bot("coderabbitai", "falta retry"), comment("bruno", "não vou aplicar, o cliente já faz retry")]);
    const own = [pullRequest(9, [mixed, people])];
    const rows = toRows(
      own,
      new Map<string, Classification>([
        [mixed.id, { theme: "timeout-retry-externo", newLabel: null, verdict: "aceite" }],
        [people.id, { theme: "timeout-retry-externo", newLabel: null, verdict: "recusa", peopleVerdict: "ambigua" }],
      ]),
    );
    assert.deepEqual(rows.map((row) => [row.closure, row.closureWithoutBotReplies]), [
      ["corrigido", "alterado_sem_registro"],
      ["recusado", "recusado"],
    ]);
  });

  it("shows the grave shares only with a classifier", () => {
    const coderabbit = score("coderabbitai[bot]", "bot");
    assert.deepEqual([coderabbit.classified, coderabbit.grave, coderabbit.graveIgnored], [4, 2, 2]);

    const bare = report(false);
    assert.deepEqual(bare.reviewerScorecard.map((row) => row.classified), [0, 0, 0, 0]);
    assert.deepEqual(bare.reviewerScorecard.map((row) => [row.repeats, row.unique]), [[0, 0], [0, 0], [0, 0], [0, 0]]);
    const table = section(renderMarkdown(bare, "pt-BR"));
    assert.doesNotMatch(table, /Tema grave|Graves ignorados|Repete|Único/);
    assert.match(
      table,
      /\| Revisor \| Achados \| PRs \| Corrigido \| Recusado \| Resolvido, linha alterada \| Resolvido, sem mudança \| Alterado sem registro \| Sem resposta \| Com resposta, sem veredito \| Mudou o código \|\n/,
    );
    assert.match(table, /\| `coderabbitai\[bot\]` \| 4 \| 2 \| 0% \| 0% \| 25% \| 25% \| 0% \| 50% \| 0% \| 25% \|\n/);
    assert.match(table, /\| Colegas \| 2 \| 2 \| 0% \| 0% \| 0% \| 0% \| 50% \| 0% \| 50% \| 50% \|\n/);
    assert.match(table, /fatias de tema grave, de graves ignorados, de repete e de único dependem do classificador/);
  });

  it("splits on its own when only the people-only verdict is missing", () => {
    const mixed = thread([bot("coderabbitai", "falta timeout"), comment("ana", "vou verificar"), bot("coderabbitai", "Corrigido.")]);
    const legacyPrs = [pullRequest(7, [mixed])];
    const legacy = new Map<string, Classification>([[mixed.id, { theme: "timeout-retry-externo", newLabel: null, verdict: "ambigua" }]]);
    const legacyReport = buildReport({ repo: "acme/api", since: new Date(), until: new Date(), prs: legacyPrs, rows: toRows(legacyPrs, legacy), classifiers: ["old:model"] });
    assert.equal(legacyReport.withoutVerdict, 0);
    assert.equal(legacyReport.reviewerScorecard[0]!.closure.repliedWithoutVerdict, 1);

    const markdown = renderMarkdown(legacyReport, "pt-BR");
    assert.match(markdown, /\| Alterado sem registro \| Ignorado \|\n/, "the closure table has every verdict it reads");
    const table = section(markdown);
    assert.match(table, /\| Alterado sem registro \| Sem resposta \| Com resposta, sem veredito \| Mudou o código \|/);
    assert.match(table, /\| `coderabbitai\[bot\]` \| 1 \| 1 \| 0% \| 0% \| 0% \| 0% \| 0% \| 0% \| 100% \| 0% \|/);
    assert.match(table, /\*\*Com resposta, sem veredito\*\*: /);
  });

  it("counts every classified finding as unique when no other reviewer pointed at the same spot", () => {
    for (const row of report(true).reviewerScorecard) {
      assert.deepEqual([row.repeats, row.unique], [0, row.classified], `${row.reviewer ?? row.kind}`);
    }
    const table = section(renderMarkdown(report(true), "pt-BR"));
    assert.match(table, /\| Tema grave \| Graves ignorados \| Repete \| Único \|\n/);
    assert.match(table, /\| `coderabbitai\[bot\]` \| 4 \| 2 \| .* \| 50% \| 100% \| 0% \| 100% \|\n/);
  });

  it("is left out when the window has no review threads", () => {
    const quiet = [pullRequest(9, [])];
    const empty = buildReport({ repo: "acme/api", since: new Date(), until: new Date(), prs: quiet, rows: toRows(quiet, new Map()), classifiers: [] });
    assert.deepEqual(empty.reviewerScorecard, []);
    assert.doesNotMatch(renderMarkdown(empty, "pt-BR"), /Placar dos revisores/);
  });
});

describe("reviewer scorecard: repetition between reviewers", () => {
  const at = (time: string) => ({ createdAt: `2026-11-01T${time}:00Z` });
  const spot = (line: number) => ({ path: "app/clients/billing_client.rb", line, originalLine: line });
  const timeout = (id: string) => [id, { theme: "timeout-retry-externo", newLabel: null, verdict: "sem_resposta" }] as const;

  function scorecard(pulls: ReturnType<typeof pullRequest>[], classified: ReadonlyArray<readonly [string, Classification]>) {
    const rows = toRows(pulls, new Map(classified));
    return buildReport({ repo: "acme/api", since: new Date(), until: new Date(), prs: pulls, rows, classifiers: ["claude-code:sonnet"] });
  }

  function byRow(scan: ReturnType<typeof scorecard>) {
    return Object.fromEntries(scan.reviewerScorecard.map((row) => [row.reviewer ?? row.kind, [row.findings, row.repeats, row.unique]]));
  }

  it("marks the reviewer who points at the same spot later as repeating, not the one who opened it first", () => {
    const first = thread([bot("coderabbitai", "chamada externa sem timeout", at("12:00"))], spot(10));
    const later = thread([bot("copilot-pull-request-reviewer", "falta timeout na chamada", at("12:30"))], spot(12));
    const scan = scorecard([pullRequest(9, [first, later])], [timeout(first.id), timeout(later.id)]);

    assert.deepEqual(byRow(scan), { "coderabbitai[bot]": [1, 0, 0], "copilot-pull-request-reviewer[bot]": [1, 1, 0] });
    const table = section(renderMarkdown(scan, "pt-BR"));
    assert.match(table, /\| `coderabbitai\[bot\]` \| 1 \| 1 \| .* \| 0% \| 0% \|\n/);
    assert.match(table, /\| `copilot-pull-request-reviewer\[bot\]` \| 1 \| 1 \| .* \| 100% \| 0% \|\n/);
    assert.match(table, /\*\*Repete\*\*: /);
  });

  it("counts neither as repeating nor as unique two reviewers who point at the same spot at the same instant", () => {
    const one = thread([bot("coderabbitai", "chamada externa sem timeout", at("12:00"))], spot(10));
    const other = thread([bot("copilot-pull-request-reviewer", "falta timeout na chamada", at("12:00"))], spot(12));
    const scan = scorecard([pullRequest(9, [one, other])], [timeout(one.id), timeout(other.id)]);

    assert.deepEqual(byRow(scan), { "coderabbitai[bot]": [1, 0, 0], "copilot-pull-request-reviewer[bot]": [1, 0, 0] });
  });

  it("does not count a bot pointing twice at the same spot as a repetition", () => {
    const once = thread([bot("coderabbitai", "chamada externa sem timeout", at("12:00"))], spot(10));
    const twice = thread([bot("coderabbitai", "de novo: chamada sem timeout", at("12:30"))], spot(14));
    const scan = scorecard([pullRequest(9, [once, twice])], [timeout(once.id), timeout(twice.id)]);

    assert.deepEqual(byRow(scan), { "coderabbitai[bot]": [2, 0, 2] });
  });

  it("counts a peer repeating another peer, though both land in the same row", () => {
    const ana = thread([comment("ana", "falta timeout aqui", at("12:00"))], spot(10));
    const bruno = thread([comment("bruno", "sem timeout essa chamada trava", at("12:30"))], spot(12));
    const scan = scorecard([pullRequest(9, [ana, bruno], { author: "carla" })], [timeout(ana.id), timeout(bruno.id)]);

    assert.deepEqual(byRow(scan), { peer: [2, 1, 0] });
  });

  it("compares findings within one PR only", () => {
    const here = thread([bot("coderabbitai", "chamada externa sem timeout", at("12:00"))], spot(10));
    const there = thread([bot("copilot-pull-request-reviewer", "falta timeout na chamada", at("12:30"))], spot(10));
    const scan = scorecard([pullRequest(9, [here]), pullRequest(10, [there])], [timeout(here.id), timeout(there.id)]);

    assert.deepEqual(byRow(scan), { "coderabbitai[bot]": [1, 0, 1], "copilot-pull-request-reviewer[bot]": [1, 0, 1] });
  });

  it("finds an outdated thread's repetition by the line it was opened on", () => {
    const first = thread([bot("coderabbitai", "chamada externa sem timeout", at("12:00"))], { ...spot(10), line: null, isOutdated: true });
    const later = thread([bot("copilot-pull-request-reviewer", "falta timeout na chamada", at("12:30"))], spot(12));
    const scan = scorecard([pullRequest(9, [first, later])], [timeout(first.id), timeout(later.id)]);

    assert.deepEqual(byRow(scan), { "coderabbitai[bot]": [1, 0, 0], "copilot-pull-request-reviewer[bot]": [1, 1, 0] });
  });
});

describe("apontiq scan --json", () => {
  it("carries the reviewer scorecard in its own field", async () => {
    const dir = await mkdtemp(join(tmpdir(), "apontiq-scorecard-"));
    try {
      const fixed = threadNode("T1", [["coderabbitai", "N+1 no loop", "Bot"]]);
      fixed.isResolved = true;
      fixed.isOutdated = true;
      const node = prNode(2, "2026-11-20T00:00:00Z", [fixed, threadNode("T2", [["bruno", "nome ruim"]])]);
      const graphql = (async () => ({
        repository: { pullRequests: { pageInfo: { hasNextPage: false, endCursor: null }, nodes: [node] } },
      })) as unknown as GraphQL;
      const ctx = fakeContext({
        env: { APONTIQ_CACHE_DIR: dir },
        git: async (args: string[]) => {
          if (args.includes("--show-toplevel")) throw new Error("not a repo");
          return "";
        },
        graphql: async () => graphql,
      });

      assert.equal(await main(["scan", "--repo", "acme/api", "--no-classify", "--json"], ctx), 0, ctx.logs.join("\n"));
      const json = JSON.parse(ctx.out.join(""));
      assert.deepEqual(
        json.reviewerScorecard.map((row: ReviewerScore) => [row.reviewer, row.kind, row.findings, row.resolvedChangedLine, row.repeats, row.unique]),
        [
          ["coderabbitai[bot]", "bot", 1, 1, 0, 0],
          [null, "peer", 1, 0, 0, 0],
        ],
      );
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("with --no-classify, reads a cache entry from before the people-only verdict without crediting a bot's 'corrigido' to anyone", async () => {
    const dir = await mkdtemp(join(tmpdir(), "apontiq-scorecard-"));
    try {
      const mixed = threadNode("T1", [["coderabbitai", "N+1 no loop", "Bot"], ["bruno", "vou verificar"], ["github-actions", "Corrigido.", "Bot"]]);
      const node = prNode(2, "2026-11-20T00:00:00Z", [mixed]);
      const graphql = (async () => ({
        repository: { pullRequests: { pageInfo: { hasNextPage: false, endCursor: null }, nodes: [node] } },
      })) as unknown as GraphQL;
      const old: CachedClassification = { theme: "n-mais-1", newLabel: null, verdict: "aceite", classifier: "old:model", taxonomyVersion: TAXONOMY_VERSION, classifiedAt: "2026-11-21T00:00:00.000Z", replies: "2:2026-11-01T00:00:00Z" };
      await createCache(cacheDir({ owner: "acme", name: "api" }, { APONTIQ_CACHE_DIR: dir })).saveClassifications({ T1: old });
      const ctx = fakeContext({
        env: { APONTIQ_CACHE_DIR: dir },
        git: async (args: string[]) => {
          if (args.includes("--show-toplevel")) throw new Error("not a repo");
          return "";
        },
        graphql: async () => graphql,
      });

      assert.equal(await main(["scan", "--repo", "acme/api", "--no-classify", "--json"], ctx), 0, ctx.logs.join("\n"));
      const json = JSON.parse(ctx.out.join(""));
      assert.equal(json.closure.corrigido, 1, "the closure section keeps the cached full verdict");
      assert.deepEqual([json.reviewerScorecard[0].closure.corrigido, json.reviewerScorecard[0].closure.ignorado], [0, 1]);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

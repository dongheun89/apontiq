import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildReport, pathPrefix, pathPriors, toRows, type FindingRow } from "../src/report/aggregate.ts";
import { renderScanJson } from "../src/report/json.ts";
import { percent, renderMarkdown } from "../src/report/markdown.ts";
import type { Classification } from "../src/domain/types.ts";
import type { TeamRuleReport } from "../src/report/team-rules.ts";
import { comment, pullRequest, thread } from "./fixtures.ts";

function row(path: string, theme: string | null, overrides: Partial<FindingRow> = {}): FindingRow {
  return {
    pr: 1,
    prUrl: "u",
    threadUrl: "t",
    path,
    kind: "bot",
    reviewer: "coderabbitai",
    outdated: false,
    closure: "ignorado",
    closureWithoutBotReplies: "ignorado",
    theme,
    newLabel: null,
    ...overrides,
  };
}

describe("pathPrefix", () => {
  it("cuts the directory to the given depth", () => {
    assert.equal(pathPrefix("app/graphql/types/user/x.rb", 3), "app/graphql/types");
    assert.equal(pathPrefix("db/migrate/2026_add.rb", 3), "db/migrate");
    assert.equal(pathPrefix("Gemfile", 3), "(raiz)");
  });
});

describe("pathPriors", () => {
  it("keeps themes over-represented under a path, with enough support", () => {
    const rows = [
      ...Array.from({ length: 8 }, () => row("db/migrate/a.rb", "migration-schema")),
      ...Array.from({ length: 2 }, () => row("db/migrate/a.rb", "nomeacao-estilo")),
      ...Array.from({ length: 30 }, () => row("app/models/a.rb", "nomeacao-estilo")),
      ...Array.from({ length: 10 }, () => row("app/models/a.rb", "logica-incorreta")),
    ];
    const priors = pathPriors(rows);
    assert.equal(priors.length, 1);
    assert.equal(priors[0]!.prefix, "db/migrate");
    assert.equal(priors[0]!.theme, "migration-schema");
    assert.equal(priors[0]!.share, 0.8);
    assert.equal(priors[0]!.lift, 0.8 / (8 / 50));
  });

  it("skips small paths and unclassified rows", () => {
    assert.deepEqual(pathPriors(Array.from({ length: 9 }, () => row("db/migrate/a.rb", "migration-schema"))), []);
    assert.deepEqual(pathPriors([row("db/migrate/a.rb", null)]), []);
  });
});

describe("buildReport + renderMarkdown", () => {
  const ignoredGrave = thread([comment("coderabbitai", "vaza entre tenants", { authorIsBot: true })], { path: "app/graphql/mutations/x.rb" });
  const fixed = thread([comment("bruno", "N+1"), comment("ana", "feito em a1b2c3d")]);
  const refused = thread([comment("ana", "nome ruim"), comment("ana", "mantive, é o termo do domínio")]);
  const unclassified = thread([comment("bruno", "?")], { isResolved: true });
  const prs = [pullRequest(7, [ignoredGrave, fixed]), pullRequest(8, [refused, unclassified]), pullRequest(9, [])];
  const classifications = new Map<string, Classification>([
    [ignoredGrave.id, { theme: "autorizacao-tenant", newLabel: null, verdict: "sem_resposta" }],
    [fixed.id, { theme: "n-mais-1", newLabel: null, verdict: "ambigua" }],
    [refused.id, { theme: "outro", newLabel: "termo-dominio", verdict: "recusa" }],
  ]);
  const report = buildReport({
    repo: "acme/api",
    since: new Date("2026-06-06T00:00:00Z"),
    until: new Date("2026-12-06T00:00:00Z"),
    prs,
    rows: toRows(prs, classifications),
    classifiers: ["claude-code:sonnet"],
  });

  it("counts closure per reviewer kind", () => {
    assert.equal(report.threads, 4);
    assert.equal(report.classified, 3);
    assert.equal(report.pullRequestsWithThreads, 2);
    assert.deepEqual(
      { ...report.closure },
      { total: 4, corrigido: 1, recusado: 1, resolvido_sem_registro: 1, alterado_sem_registro: 0, ignorado: 1 },
    );
    assert.equal(report.closureByKind.bot.ignorado, 1);
    assert.equal(report.closureByKind.peer.corrigido, 1);
    assert.equal(report.closureByKind.self.recusado, 1);
  });

  it("flags grave findings left ignored and collects new labels", () => {
    assert.deepEqual(report.graveIgnored, { threads: 1, graveThreads: 1, prs: [{ number: 7, url: "https://github.com/acme/api/pull/7" }] });
    assert.deepEqual(report.newLabels, [{ label: "termo-dominio", threads: 1 }]);
    assert.equal(report.themes.find((theme) => theme.theme === "autorizacao-tenant")?.grave, true);
  });

  it("renders the sections in pt-BR", () => {
    const markdown = renderMarkdown(report, "pt-BR");
    assert.match(markdown, /^# Diagnóstico de review: acme\/api/);
    assert.match(markdown, /PRs mergeados criados de 06\/06\/2026 a 06\/12\/2026/);
    assert.match(markdown, /\| Classificadas \| 3, com claude-code:sonnet \|/);
    assert.match(markdown, /\| \*\*Total\*\* \| 4 \| 25% \| 25% \| 25% \| 0% \| 25% \|/);
    assert.match(markdown, /\*\*Achados graves ignorados:\*\* 1 de 1 \(100%\), em 1 PR: \[#7\]/);
    assert.match(markdown, /\| autorizacao-tenant \(grave\) \| 1 \|/);
    assert.match(markdown, /`termo-dominio` \(1\)/);
    assert.match(markdown, /Nenhum caminho com volume suficiente/);
  });

  it("stops after closure when nothing is classified", () => {
    const bare = buildReport({ repo: "acme/api", since: new Date(), until: new Date(), prs, rows: toRows(prs, new Map()), classifiers: [] });
    const markdown = renderMarkdown(bare, "pt-BR");
    assert.match(markdown, /Sem classificação/);
    assert.doesNotMatch(markdown, /## Temas/);
  });

  it("says the window has no review threads instead of blaming --no-classify", () => {
    const quiet = [pullRequest(9, [])];
    const empty = buildReport({ repo: "acme/api", since: new Date(), until: new Date(), prs: quiet, rows: toRows(quiet, new Map()), classifiers: [] });
    const markdown = renderMarkdown(empty, "pt-BR");
    assert.match(markdown, /Nenhuma thread de review/);
    assert.doesNotMatch(markdown, /--no-classify/);
  });
});

describe("renderMarkdown: Regras do time", () => {
  const base = buildReport({ repo: "acme/api", since: new Date("2026-01-01"), until: new Date("2026-12-01"), prs: [], rows: [], classifiers: [] });
  const rule = (overrides: Partial<TeamRuleReport>): TeamRuleReport => ({
    text: "Toda classe nova tem spec espelho.",
    file: "AGENTS.md",
    sha: "4444444",
    addedAt: "2026-06-01T00:00:00.000Z",
    removedAt: null,
    removedSha: null,
    fileDeleted: false,
    theme: "spec-espelho-faltando",
    newLabel: null,
    classified: true,
    effect: null,
    ...overrides,
  });
  const enough = {
    windowDays: 60,
    before: { threads: 20, themeThreads: 2, share: 0.1 },
    after: { threads: 20, themeThreads: 5, share: 0.25 },
    enoughData: true,
  };

  it("adds the section last, with the before/after evidence per rule", () => {
    const markdown = renderMarkdown({
      ...base,
      teamRules: {
        available: true,
        windowDays: 60,
        minThreads: 20,
        rules: [
          rule({ effect: enough }),
          rule({ text: "Rode npm test antes de abrir PR.", theme: null }),
          rule({ text: "Sem N+1 em resolver.", theme: "n-mais-1", removedAt: "2026-09-10T00:00:00.000Z", effect: { ...enough, enoughData: false } }),
        ],
        deletedFiles: [],
        unclassifiedInWindow: 0,
      },
    }, "pt-BR");
    const section = markdown.slice(markdown.indexOf("## Regras do time"));
    assert.ok(markdown.indexOf("## Regras do time") > markdown.indexOf("## Fechamento"));
    assert.match(section, /3 regras \(1 removida depois\), 2 ligadas a um tema/);
    assert.match(section, /pelo menos 20 threads classificadas em cada janela/);
    assert.match(section, /- A regra "Toda classe nova tem spec espelho\." entrou em 01\/06\/2026 \(AGENTS\.md, 4444444\); o tema spec-espelho-faltando passou de 10% \(2 de 20 threads\) para 25% \(5 de 20\), em 60 dias antes e depois\./);
    assert.doesNotMatch(section, /Sem N\+1/);
    assert.match(section, /1 regra ligada a tema ficou de fora por falta de threads/);
  });

  it("groups removals caused by a deleted rules file, and counts only in-window rules as missing a theme", () => {
    const gone = (text: string) => rule({ text, removedAt: "2026-09-30T00:00:00.000Z", removedSha: "9999999", fileDeleted: true, theme: null, classified: false });
    const markdown = renderMarkdown({
      ...base,
      teamRules: {
        available: true,
        windowDays: 60,
        minThreads: 20,
        rules: [gone("a regra um"), gone("a regra dois")],
        deletedFiles: [{ file: "AGENTS.md", removedAt: "2026-09-30T00:00:00.000Z", rules: 2 }],
        unclassifiedInWindow: 0,
      },
    }, "pt-BR");
    assert.match(markdown, /- AGENTS\.md removido em 30\/09\/2026: 2 regras/);
    assert.doesNotMatch(markdown, /sem tema/);
  });

  it("says when no rule has enough data", () => {
    const markdown = renderMarkdown({ ...base, teamRules: { available: true, windowDays: 60, minThreads: 20, rules: [rule({ effect: { ...enough, enoughData: false } })], deletedFiles: [], unclassifiedInWindow: 0 } }, "pt-BR");
    assert.match(markdown, /Nenhuma regra com dados suficientes: cada janela precisa de pelo menos 20 threads classificadas/);
  });

  it("explains when the history is not available or has no rules", () => {
    assert.match(renderMarkdown({ ...base, teamRules: { available: false, reason: "no-local-clone", repo: "acme/api" } }, "pt-BR"), /## Regras do time\n\n_As Regras do time vêm do histórico git [^\n]*: rode o scan dentro de um clone local de acme\/api\._/);
    assert.match(renderMarkdown({ ...base, teamRules: { available: true, windowDays: 60, minThreads: 20, rules: [], deletedFiles: [], unclassifiedInWindow: 0 } }, "pt-BR"), /Nenhuma regra encontrada no histórico/);
    assert.doesNotMatch(renderMarkdown(base, "pt-BR"), /Regras do time/);
  });
});

describe("percent", () => {
  it("uses one decimal below 10% and a pt-BR comma", () => {
    assert.equal(percent(1, 30, "pt-BR"), "3,3%");
    assert.equal(percent(1, 3, "pt-BR"), "33%");
    assert.equal(percent(0, 0, "pt-BR"), "—");
  });
});

describe("scan JSON and Markdown percentage parity", () => {
  it("rounds a 10-of-16 share to 63% in both formats and keeps the exact JSON share", () => {
    const report = buildReport({
      repo: "acme/api", since: new Date("2026-06-01"), until: new Date("2026-12-10"), prs: [], classifiers: [],
      rows: [
        ...Array.from({ length: 10 }, () => row("src/a.ts", "nomeacao-estilo")),
        ...Array.from({ length: 6 }, () => row("src/b.ts", "logica-incorreta", { closure: "corrigido", closureWithoutBotReplies: "corrigido" })),
      ],
    });
    const json = JSON.parse(renderScanJson(report));
    assert.equal(json.themes[0].share, 0.625);
    assert.equal(json.themes[0].percent, 63);
    assert.equal(json.closure.ignorado, 10, "the counts stay as they were");
    assert.equal(json.closurePercentages.ignorado, 63);
    assert.equal(json.closurePercentages.corrigido, 38);
    assert.equal(json.closureByKindPercentages.peer.ignorado, null, "no sample");
    assert.equal(json.reviewerScorecard[0].percentages.ignorado, 63);
    assert.equal(json.reviewerScorecard[0].percentages.changedCode, 38);
    for (const language of ["en", "pt-BR"] as const) {
      const markdown = renderMarkdown(report, language);
      assert.match(markdown, /\| nomeacao-estilo \| 10 \| 63% \|/);
      assert.match(markdown, /\| \*\*Total\*\* \| 16 \| 38% \| 0% \| 0% \| 0% \| 63% \|/);
    }
  });

  it("keeps one decimal below 10% in both formats", () => {
    const report = buildReport({
      repo: "acme/api", since: new Date("2026-06-01"), until: new Date("2026-12-10"), prs: [], classifiers: [],
      rows: [row("src/a.ts", "nomeacao-estilo", { closure: "corrigido" }), ...Array.from({ length: 29 }, () => row("src/a.ts", "nomeacao-estilo"))],
    });
    assert.equal(JSON.parse(renderScanJson(report)).closurePercentages.corrigido, 3.3);
    assert.match(renderMarkdown(report, "en"), /\| \*\*Total\*\* \| 30 \| 3\.3% \|/);
    assert.match(renderMarkdown(report, "pt-BR"), /\| \*\*Total\*\* \| 30 \| 3,3% \|/);
  });
});

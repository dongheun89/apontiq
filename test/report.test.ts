import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildReport, pathPrefix, pathPriors, toRows, type FindingRow } from "../src/report/aggregate.ts";
import { percent, renderMarkdown } from "../src/report/markdown.ts";
import type { Classification } from "../src/domain/types.ts";
import { comment, pullRequest, thread } from "./fixtures.ts";

function row(path: string, theme: string | null, overrides: Partial<FindingRow> = {}): FindingRow {
  return { pr: 1, prUrl: "u", threadUrl: "t", path, kind: "bot", closure: "ignorado", theme, newLabel: null, ...overrides };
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
    const markdown = renderMarkdown(report);
    assert.match(markdown, /^# Diagnóstico de review: acme\/api/);
    assert.match(markdown, /PRs mergeados criados de 06\/06\/2026 a 06\/12\/2026/);
    assert.match(markdown, /\| Classificadas \| 3, com claude-code:sonnet \|/);
    assert.match(markdown, /\| \*\*Total\*\* \| 4 \| 25% \| 25% \| 25% \| 0% \| 25% \|/);
    assert.match(markdown, /\*\*Achados graves ignorados:\*\* 1 de 1 \(100%\), em 1 PRs: \[#7\]/);
    assert.match(markdown, /\| autorizacao-tenant \(grave\) \| 1 \|/);
    assert.match(markdown, /`termo-dominio` \(1\)/);
    assert.match(markdown, /Nenhum caminho com volume suficiente/);
  });

  it("stops after closure when nothing is classified", () => {
    const bare = buildReport({ repo: "acme/api", since: new Date(), until: new Date(), prs, rows: toRows(prs, new Map()), classifiers: [] });
    const markdown = renderMarkdown(bare);
    assert.match(markdown, /Sem classificação/);
    assert.doesNotMatch(markdown, /## Temas/);
  });
});

describe("percent", () => {
  it("uses one decimal below 10% and a pt-BR comma", () => {
    assert.equal(percent(1, 30), "3,3%");
    assert.equal(percent(1, 3), "33%");
    assert.equal(percent(0, 0), "—");
  });
});

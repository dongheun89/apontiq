import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { matchPreflightRun, measurePreflight, type MeasuredRun } from "../src/domain/preflight-measure.ts";
import { buildReport, toRows } from "../src/report/aggregate.ts";
import { renderMarkdown } from "../src/report/markdown.ts";
import { renderPreflight } from "../src/report/preflight-markdown.ts";
import { comment, pullRequest, thread } from "./fixtures.ts";

function run(overrides: Partial<MeasuredRun> = {}): MeasuredRun {
  return {
    at: "2026-11-01T09:00:00Z",
    branch: "feature-1",
    headSha: "0000000000000000000000000000000000000000",
    themes: ["migration-schema"],
    predictions: [{ theme: "migration-schema", prefix: "db/migrate" }],
    ...overrides,
  };
}

describe("matchPreflightRun", () => {
  it("matches by head branch name and keeps the latest run before the merge", () => {
    const pr = pullRequest(1, [], { headRefName: "feature-1", mergedAt: "2026-11-02T10:00:00Z" });
    const early = run({ at: "2026-11-01T09:00:00Z" });
    const latest = run({ at: "2026-11-02T09:00:00Z" });
    const afterMerge = run({ at: "2026-11-03T09:00:00Z" });
    assert.equal(matchPreflightRun(pr, [latest, afterMerge, early]), latest);
  });

  it("matches by a head SHA that is one of the PR's commits, even after a rename", () => {
    const pr = pullRequest(1, [], { headRefName: "renamed", commitShas: ["abc123", "def456"] });
    const bySha = run({ branch: "old-name", headSha: "DEF456" });
    assert.equal(matchPreflightRun(pr, [bySha]), bySha);
  });

  it("ignores runs of other branches, detached runs without a known SHA and unmerged PRs", () => {
    const pr = pullRequest(1, [], { headRefName: "feature-1", commitShas: ["abc123"] });
    assert.equal(matchPreflightRun(pr, [run({ branch: "other" }), run({ branch: null })]), null);
    assert.equal(matchPreflightRun({ ...pr, mergedAt: null }, [run()]), null);
  });
});

describe("measurePreflight", () => {
  const row = (pr: number, path: string, theme: string | null) => ({ pr, path, theme });

  it("compares predicted and received themes, against PRs without preflight on the same prefixes", () => {
    const prs = [1, 2, 3, 4, 5].map((number) => pullRequest(number, [], { headRefName: `feature-${number}`, commitShas: [`sha${number}`] }));
    const runs = [
      run({
        branch: "feature-1",
        themes: ["migration-schema", "n-mais-1"],
        predictions: [
          { theme: "migration-schema", prefix: "db/migrate" },
          { theme: "n-mais-1", prefix: "app/models" },
        ],
      }),
      run({ branch: null, headSha: "sha2" }),
      run({ branch: "never-merged" }),
    ];
    const rows = [
      row(1, "db/migrate/a.rb", "migration-schema"),
      row(1, "app/services/x.rb", "nomeacao-estilo"),
      row(2, "db/migrate/b.rb", "nomeacao-estilo"),
      row(3, "db/migrate/c.rb", "migration-schema"),
      row(4, "db/migrate/d.rb", "logica-incorreta"),
      row(4, "db/migrate/e.rb", null),
      row(5, "app/models/user.rb", "n-mais-1"),
    ];

    const measure = measurePreflight(prs, rows, runs);

    assert.equal(measure.runs, 3);
    assert.equal(measure.pullRequests, 5);
    assert.deepEqual(
      measure.withPreflight.map((pr) => [pr.number, pr.predicted, pr.received, pr.hits]),
      [
        [1, ["migration-schema", "n-mais-1"], ["migration-schema", "nomeacao-estilo"], ["migration-schema"]],
        [2, ["migration-schema"], ["nomeacao-estilo"], []],
      ],
    );
    assert.deepEqual([measure.predicted, measure.hits], [3, 1]);

    const migration = measure.themes.find((theme) => theme.theme === "migration-schema")!;
    assert.deepEqual(migration.prefixes, ["db/migrate"]);
    assert.deepEqual(migration.withPreflight, { prs: 2, appeared: 1 });
    assert.deepEqual(migration.baseline, { prs: 2, appeared: 1 }, "PRs 3 and 4 were reviewed under db/migrate; 5 was not");
    assert.equal(migration.enoughData, false);

    const nPlusOne = measure.themes.find((theme) => theme.theme === "n-mais-1")!;
    assert.deepEqual(nPlusOne.withPreflight, { prs: 1, appeared: 0 }, "only counts the theme on the predicted prefix");
    assert.deepEqual(nPlusOne.baseline, { prs: 1, appeared: 1 });
  });

  it("flags enough data only with the minimum sample on both sides", () => {
    const prs = Array.from({ length: 10 }, (_, index) => pullRequest(index + 1, [], { headRefName: `feature-${index + 1}`, commitShas: [] }));
    const runs = [1, 2, 3, 4, 5].map((number) => run({ branch: `feature-${number}` }));
    const rows = prs.map((pr) => row(pr.number, "db/migrate/a.rb", pr.number % 2 === 0 ? "migration-schema" : "outro"));
    const [theme] = measurePreflight(prs, rows, runs).themes;
    assert.deepEqual(theme!.withPreflight, { prs: 5, appeared: 2 });
    assert.deepEqual(theme!.baseline, { prs: 5, appeared: 3 });
    assert.equal(theme!.enoughData, true);
  });

  it("renders counts next to percentages and says when the sample is small", () => {
    const prs = [1, 2, 3].map((number) => pullRequest(number, [], { headRefName: `feature-${number}`, commitShas: [] }));
    const measure = measurePreflight(prs, [row(1, "db/migrate/a.rb", "migration-schema"), row(3, "db/migrate/b.rb", "migration-schema")], [
      run({ branch: "feature-1" }),
      run({ branch: "feature-2" }),
    ]);
    const markdown = renderPreflight(measure, { threads: 2, classified: 2 }, "pt-BR");
    assert.match(markdown, /^## Preflight/);
    assert.match(markdown, /2 de 3 PRs mergeados passaram por preflight: \[#1\]\(https:\/\/github.com\/acme\/api\/pull\/1\), \[#2\]/);
    assert.match(markdown, /1 de 2 temas previstos \(50%\) apareceram no review mesmo assim/);
    assert.match(markdown, /\| migration-schema \| `db\/migrate` \| 1 de 2 PRs \(50%\) \| 1 de 1 PR \(100%\) \| poucos dados \|/);
    assert.match(markdown, /Ainda são poucos PRs com preflight/);
  });

  it("renders a single line without runs and a clear note without matched PRs", () => {
    const prs = [pullRequest(1, [])];
    assert.equal(renderPreflight(measurePreflight(prs, [], []), { threads: 1, classified: 1 }, "pt-BR").trim().split("\n").length, 1);
    assert.match(renderPreflight(measurePreflight(prs, [], []), { threads: 1, classified: 1 }, "pt-BR"), /nenhuma execução do `apontiq preflight` registrada/);
    assert.match(renderPreflight(measurePreflight(prs, [], [run({ branch: "other" })]), { threads: 1, classified: 1 }, "pt-BR"), /nenhum PR mergeado da janela passou por preflight/);
    assert.match(renderPreflight(measurePreflight(prs, [], [run()]), { threads: 1, classified: 0 }, "pt-BR"), /Sem classificação/);
    assert.match(renderPreflight(measurePreflight(prs, [], [run()]), { threads: 0, classified: 0 }, "pt-BR"), /0 de 1 temas previstos/);
  });

  it("closes the scan markdown, also when nothing is classified", () => {
    const prs = [pullRequest(1, [thread([comment("bruno", "Falta validar o tenant aqui.")])])];
    const report = buildReport({ repo: "acme/api", since: new Date(), until: new Date(), prs, rows: toRows(prs, new Map()), classifiers: [], preflightRuns: [run()] });
    const markdown = renderMarkdown(report, "pt-BR");
    assert.match(markdown, /## Fechamento[\s\S]*Sem classificação[\s\S]*## Preflight/);
  });

  it("is empty without runs", () => {
    const measure = measurePreflight([pullRequest(1, [])], [row(1, "a/b.rb", "outro")], []);
    assert.deepEqual(measure, { runs: 0, pullRequests: 1, withPreflight: [], predicted: 0, hits: 0, themes: [], minSample: 5 });
  });
});

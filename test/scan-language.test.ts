import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { measurePreflight, type MeasuredRun } from "../src/domain/preflight-measure.ts";
import type { Classification } from "../src/domain/types.ts";
import type { Git } from "../src/git.ts";
import type { GraphQL } from "../src/github/graphql.ts";
import type { Language } from "../src/i18n/language.ts";
import { main } from "../src/main.ts";
import { buildReport, toRows } from "../src/report/aggregate.ts";
import { percent, renderMarkdown } from "../src/report/markdown.ts";
import { renderPreflight } from "../src/report/preflight-markdown.ts";
import type { TeamRuleReport } from "../src/report/team-rules.ts";
import { comment, fakeContext, prNode, pullRequest, thread, threadNode } from "./fixtures.ts";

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
const window = { since: new Date("2026-06-06T00:00:00Z"), until: new Date("2026-12-06T00:00:00Z") };
const report = buildReport({ repo: "acme/api", ...window, prs, rows: toRows(prs, classifications), classifiers: ["claude-code:sonnet"] });
const bare = buildReport({ repo: "acme/api", ...window, prs, rows: toRows(prs, new Map()), classifiers: [] });

function section(markdown: string, heading: string): string {
  const start = markdown.indexOf(`## ${heading}\n`);
  assert.ok(start >= 0, `the report has the ${heading} section`);
  const end = markdown.indexOf("\n## ", start + 1);
  return markdown.slice(start, end < 0 ? undefined : end);
}

describe("scan report in English", () => {
  it("renders the summary, the closure and the themes in English", () => {
    const markdown = renderMarkdown(report, "en");
    assert.match(markdown, /^# Review diagnosis: acme\/api\n\nMerged PRs created from Jun 6, 2026 to Dec 6, 2026\.\n/);
    assert.match(markdown, /\| PRs \| 3 \(2 with review threads\) \|\n\| Threads \| 4 \|\n\| Classified \| 3, with claude-code:sonnet \|/);
    assert.match(markdown, /\n\n\*\*1 of 4 threads without a classifier verdict:\*\* in them, Fixed counts only a reply in which the author of the PR or of a commit cites the SHA of a PR commit\./);
    assert.match(markdown, /## Closure\n\nState of each finding at merge\. \*\*No reply\*\*: no reply from a person with a decision, thread not resolved and code untouched\./);
    assert.match(markdown, /\| Reviewer \| Threads \| Fixed \| Refused \| Resolved without a record \| Changed without a record \| No reply \| Replied, no verdict \|\n/);
    assert.match(markdown, /\| Bot \| 1 \|[^\n]*\n\| Peer \| 2 \|[^\n]*\n\| PR author \(self-review\) \| 1 \|/);
    assert.match(markdown, /\| \*\*Total\*\* \| 4 \| 25% \| 25% \| 25% \| 0% \| 25% \| 0% \|/);
    assert.match(markdown, /\*\*Ignored severe findings:\*\* 1 of 1 \(100%\), in 1 PR: \[#7\]\(https:\/\/github\.com\/acme\/api\/pull\/7\)\./);
    assert.match(markdown, /## Themes\n\n\| Theme \| Threads \| % \| Ignored \| PRs \|/);
    assert.match(markdown, /\| autorizacao-tenant \(severe\) \| 1 \|/);
    assert.match(markdown, /Suggested new labels: `termo-dominio` \(1\)\./);
    assert.match(markdown, /## Predicted review by path\n\n_No path with enough volume: it takes at least 10 threads on the path and 3 of the same theme\._/);
    assert.doesNotMatch(markdown, /Diagnóstico|Fechamento|Revisor|Temas|\(grave\)|Classificadas/);
  });

  it("formats percentages with a decimal point and the lift with one decimal", () => {
    assert.equal(percent(1, 30, "en"), "3.3%");
    assert.equal(percent(1, 30, "pt-BR"), "3,3%");
    assert.equal(percent(1, 3, "en"), "33%");
    assert.equal(percent(0, 0, "en"), "—");
    const priors = { ...report, pathPriors: [{ prefix: "db/migrate", prefixThreads: 12, theme: "migration-schema", threads: 8, share: 0.025, lift: 2.54 }] };
    assert.match(renderMarkdown(priors, "en"), /\| Path \| Threads on the path \| Theme \| % on the path \| Lift \|\n\|---\|---\|---\|---\|---\|\n\| `db\/migrate` \| 12 \| migration-schema \| 2\.5% \| 2\.5× \|/);
    assert.match(renderMarkdown(priors, "pt-BR"), /\| `db\/migrate` \| 12 \| migration-schema \| 2,5% \| 2,5× \|/);
  });

  it("says in English how many PRs the scan cut", () => {
    assert.match(renderMarkdown({ ...report, truncatedPullRequests: 2 }, "en"), /_2 PRs had more threads, comments or commits than the scan reads \(100 threads, 20 comments per thread and the last 100 commits per PR\)/);
    assert.match(renderMarkdown({ ...report, truncatedPullRequests: 1 }, "en"), /_1 PR had more threads, comments or commits than the scan reads/);
  });

  it("explains in English an unclassified scan and a window without review threads", () => {
    assert.match(renderMarkdown(bare, "en"), /_No classification: run without `--no-classify` to see the themes and the predicted review by path\._/);
    const quiet = [pullRequest(9, [])];
    const empty = buildReport({ repo: "acme/api", ...window, prs: quiet, rows: toRows(quiet, new Map()), classifiers: [] });
    assert.match(renderMarkdown(empty, "en"), /_No review threads in this window's PRs: there are no themes to show\. Widen `--since` or `--max-prs`\._/);
  });

  it("titles and explains the reviewer scorecard in English", () => {
    const scorecard = section(renderMarkdown(report, "en"), "Reviewer scorecard");
    assert.match(scorecard, /How much each reviewer is listened to\. Each bot gets a row, by login; people are grouped into two rows, peers and the PR author, without names\./);
    assert.match(scorecard, /Replies from bots, the reviewer itself or another one, count as nobody's answer, so a bot's shares can differ from the Bot row of the Closure table\./);
    assert.match(scorecard, /\*\*Resolved, line changed\*\*: .*\*\*Severe theme\*\*: .*\*\*Severe ignored\*\*: .*\*\*Repeats\*\*: .*\*\*Unique\*\*: /);
    assert.match(
      scorecard,
      /\| Reviewer \| Findings \| PRs \| Fixed \| Refused \| Resolved, line changed \| Resolved, unchanged \| Changed without a record \| No reply \| Replied, no verdict \| Changed the code \| Severe theme \| Severe ignored \| Repeats \| Unique \|/,
    );
    assert.match(scorecard, /\| Peers \| 2 \| 2 \|/);
    assert.match(scorecard, /\| PR author \(self-review\) \| 1 \| 1 \|/);
    assert.match(section(renderMarkdown(bare, "en"), "Reviewer scorecard"), /_The severe theme, severe ignored, repeats and unique shares depend on the classifier\._/);
  });
});

describe("team rules section in English", () => {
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
  const enough = { windowDays: 60, before: { threads: 20, themeThreads: 2, share: 0.1 }, after: { threads: 20, themeThreads: 5, share: 0.25 }, enoughData: true };
  const available = { available: true as const, windowDays: 60, minThreads: 20, deletedFiles: [], unclassifiedInWindow: 0 };

  it("shows each rule with its before and after shares", () => {
    const markdown = renderMarkdown(
      {
        ...base,
        teamRules: {
          ...available,
          rules: [
            rule({ effect: enough }),
            rule({ text: "Rode npm test antes de abrir PR.", theme: null }),
            rule({ text: "Sem N+1 em resolver.", theme: "n-mais-1", removedAt: "2026-09-10T00:00:00.000Z", effect: { ...enough, enoughData: false } }),
          ],
          unclassifiedInWindow: 2,
        },
      },
      "en",
    );
    const rules = section(markdown, "Team rules");
    assert.match(rules, /Rules added to CLAUDE\.md, AGENTS\.md, the skills and `\.claude\/rules\/`, read from the git history: 3 rules \(1 removed later\), 2 tied to a theme\. 2 rules in force in the window have no theme: run without `--no-classify`\./);
    assert.match(rules, /For each rule, the theme's share of the classified threads in the 60 days before and after the date it came in\. .* Only rules with at least 20 classified threads in each window show up\./);
    assert.match(rules, /- The rule "Toda classe nova tem spec espelho\." came in on Jun 1, 2026 \(AGENTS\.md, 4444444\); the theme spec-espelho-faltando went from 10% \(2 of 20 threads\) to 25% \(5 of 20\), over 60 days before and after\./);
    assert.match(rules, /_1 rule tied to a theme was left out for lack of threads in the windows \(full list in `--json`\)\._/);
  });

  it("groups a deleted rules file and says when no rule has enough data", () => {
    const gone = rule({ removedAt: "2026-09-30T00:00:00.000Z", removedSha: "9999999", fileDeleted: true, effect: { ...enough, enoughData: false } });
    const markdown = renderMarkdown({ ...base, teamRules: { ...available, rules: [gone], deletedFiles: [{ file: "AGENTS.md", removedAt: "2026-09-30T00:00:00.000Z", rules: 1 }] } }, "en");
    assert.match(markdown, /: 1 rule \(1 removed later\), 1 tied to a theme\./);
    assert.match(markdown, /- AGENTS\.md removed on Sep 30, 2026: 1 rule\n/);
    assert.match(markdown, /_No rule has enough data: each window needs at least 20 classified threads\. Widen the period with `--since`\._/);
  });

  it("says why the history is not available, in each language", () => {
    const outside = { ...base, teamRules: { available: false as const, reason: "no-local-clone" as const, repo: "acme/api" } };
    assert.match(renderMarkdown(outside, "en"), /## Team rules\n\n_The team rules come from the git history of CLAUDE\.md, AGENTS\.md, the skills and `\.claude\/rules\/`: run the scan inside a local clone of acme\/api\._/);
    assert.match(renderMarkdown(outside, "pt-BR"), /## Regras do time\n\n_As Regras do time vêm do histórico git do CLAUDE\.md, do AGENTS\.md, das skills e de `\.claude\/rules\/`: rode o scan dentro de um clone local de acme\/api\._/);
    const unreadable = { ...base, teamRules: { available: false as const, reason: "git-history-unreadable" as const, root: "/work/api", error: "fatal: bad revision 'HEAD'" } };
    assert.match(renderMarkdown(unreadable, "en"), /_Could not read the git history of the rules in \/work\/api: fatal: bad revision 'HEAD'_/);
    assert.match(renderMarkdown(unreadable, "pt-BR"), /_Não consegui ler o histórico git das regras em \/work\/api: fatal: bad revision 'HEAD'_/);
    assert.match(renderMarkdown({ ...base, teamRules: { ...available, rules: [] } }, "en"), /_No rule found in the history of CLAUDE\.md, AGENTS\.md, the skills \(`\.claude\/skills\/\*\*\/SKILL\.md`\) or the rules by area \(`\.claude\/rules\/\*\*\/\*\.md`\)\._/);
  });
});

describe("preflight measurement in English", () => {
  const run = (branch: string): MeasuredRun => ({
    at: "2026-11-01T09:00:00Z",
    branch,
    headSha: "0000000000000000000000000000000000000000",
    themes: ["migration-schema"],
    predictions: [{ theme: "migration-schema", prefix: "db/migrate" }],
  });
  const row = (pr: number, path: string, theme: string | null) => ({ pr, path, theme });

  it("renders counts, percentages and the small-sample notes in English", () => {
    const merged = [1, 2, 3].map((number) => pullRequest(number, [], { headRefName: `feature-${number}`, commitShas: [] }));
    const measure = measurePreflight(merged, [row(1, "db/migrate/a.rb", "migration-schema"), row(3, "db/migrate/b.rb", "migration-schema")], [run("feature-1"), run("feature-2")]);
    const markdown = renderPreflight(measure, { threads: 2, classified: 2 }, "en");
    assert.match(markdown, /2 of 3 merged PRs went through preflight: \[#1\]\(https:\/\/github\.com\/acme\/api\/pull\/1\), \[#2\]/);
    assert.match(markdown, /\*\*Predicted themes that came up:\*\* 1 of 2 predicted themes \(50%\) showed up in review anyway\./);
    assert.match(markdown, /\| Theme \| Paths \| With preflight \| Without preflight \(baseline\) \| \|/);
    assert.match(markdown, /\| migration-schema \| `db\/migrate` \| 1 of 2 PRs \(50%\) \| 1 of 1 PR \(100%\) \| not enough data \|/);
    assert.match(markdown, /_Baseline: PRs without preflight with classified threads on the same paths\./);
    assert.match(markdown, /_Still too few PRs with preflight \(2\) to conclude anything\._/);
  });

  it("explains in English a repository without runs, without matches and without classification", () => {
    const merged = [pullRequest(1, [])];
    assert.match(renderPreflight(measurePreflight(merged, [], []), { threads: 1, classified: 1 }, "en"), /^_Preflight: no `apontiq preflight` run recorded for this repository; run it before opening PRs/);
    assert.match(renderPreflight(measurePreflight(merged, [], [run("other")]), { threads: 1, classified: 1 }, "en"), /1 run recorded, but no merged PR in the window went through preflight/);
    assert.match(renderPreflight(measurePreflight(merged, [], [run("feature-1")]), { threads: 1, classified: 0 }, "en"), /_No classification: run without `--no-classify` to compare the predicted themes with the ones received\._/);
  });
});

describe("apontiq scan in each language", () => {
  const RULES_LOG = `commit 4444444aaaaaaabbbbbbbcccccccdddddddeeee 2026-07-01T00:00:00Z

diff --git a/AGENTS.md b/AGENTS.md
new file mode 100644
--- /dev/null
+++ b/AGENTS.md
@@ -0,0 +1,2 @@
+- Toda classe nova tem spec espelho.
+- Rode npm test antes de abrir PR.`;

  const outsideClone: Git = async (args) => {
    if (args.includes("--show-toplevel")) throw new Error("not a repo");
    return "";
  };

  function clone(log: string | Error): Git {
    return async (args) => {
      if (args[0] === "rev-parse") return "/work/api";
      if (args[0] === "remote") return "git@github.com:acme/api.git";
      if (args.includes("log")) {
        if (log instanceof Error) throw log;
        return log;
      }
      throw new Error(`unexpected git ${args.join(" ")}`);
    };
  }

  /** One merged PR; by update date, it changed on `updatedAt` when given. */
  function github(updatedAt?: string): GraphQL {
    return (async (_query: string, variables: Record<string, unknown>) => {
      const node = prNode(2, "2026-11-20T00:00:00Z", [threadNode("T1", [["bruno", "nome ruim"]])]);
      if (updatedAt && variables.orderField === "UPDATED_AT") node.updatedAt = updatedAt;
      return { repository: { pullRequests: { pageInfo: { hasNextPage: false, endCursor: null }, nodes: [node] } } };
    }) as unknown as GraphQL;
  }

  const SCAN = ["scan", "--repo", "acme/api", "--no-classify", "--since", "2026-06-01"];

  async function scan(language: Language, dir: string, options: { git?: Git; github?: GraphQL; args?: string[] } = {}) {
    const context = fakeContext({ language, env: { APONTIQ_CACHE_DIR: dir }, git: options.git ?? outsideClone, graphql: async () => options.github ?? github() });
    assert.equal(await main([...SCAN, ...(options.args ?? [])], context), 0, context.logs.join("\n"));
    return context;
  }

  async function withDir<T>(body: (dir: string) => Promise<T>): Promise<T> {
    const dir = await mkdtemp(join(tmpdir(), "apontiq-scan-language-"));
    try {
      return await body(dir);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }

  it("logs the progress in the language of the context", async () => {
    const expected = {
      en: {
        first: ["Fetching merged PRs of acme/api created since 2026-06-01…", "  1 PR read (oldest: 2026-11-20)"],
        again: ["  1 PR of the window is already in the cache; the scan only fetches what changed or is missing.", "  1 PR read (merged or updated since the last scan)"],
        rules: "Team rules: 2 found in the history of acme/api, 2 in force in the scan window.",
      },
      "pt-BR": {
        first: ["Buscando PRs mergeados de acme/api criados desde 2026-06-01…", "  1 PR lido (mais antigo: 2026-11-20)"],
        again: ["  1 PR da janela já está no cache; o scan busca só o que mudou ou faltou.", "  1 PR lido (mergeados ou atualizados desde o último scan)"],
        rules: "Regras do time: 2 encontradas no histórico de acme/api, 2 em vigor na janela do scan.",
      },
    };
    for (const language of ["en", "pt-BR"] as const) {
      await withDir(async (dir) => {
        const first = await scan(language, dir);
        assert.deepEqual(first.logs, expected[language].first);
        const again = await scan(language, dir, { github: github("2026-12-01T00:00:00Z"), git: clone(RULES_LOG) });
        assert.deepEqual(again.logs, [expected[language].first[0], ...expected[language].again, expected[language].rules]);
      });
    }
  });

  it("prints the markdown report and the file it wrote in English", async () => {
    await withDir(async (dir) => {
      const printed = await scan("en", dir);
      assert.match(printed.out.join(""), /^# Review diagnosis: acme\/api\n\nMerged PRs created from Jun 1, 2026 to Dec 7, 2026\./);
      assert.match(printed.out.join(""), /## Team rules\n\n_The team rules come from the git history/);
      assert.match(printed.out.join(""), /_Preflight: no `apontiq preflight` run recorded for this repository/);

      const file = join(dir, "report.md");
      const written = await scan("en", dir, { args: ["--out", file] });
      assert.equal(written.logs.at(-1), `Report written to ${file}`);
      assert.match(await readFile(file, "utf8"), /^# Review diagnosis: acme\/api/);
    });
  });

  it("prints the same --json in English and in pt-BR, with the team rules reason as a code", async () => {
    const cases: Array<[Git, unknown]> = [
      [outsideClone, { available: false, reason: "no-local-clone", repo: "acme/api" }],
      [clone(new Error("fatal: bad revision 'HEAD'\nmore")), { available: false, reason: "git-history-unreadable", root: "/work/api", error: "fatal: bad revision 'HEAD'" }],
      [clone(RULES_LOG), undefined],
    ];
    for (const [git, unavailable] of cases) {
      const outputs: string[] = [];
      for (const language of ["en", "pt-BR"] as const) {
        await withDir(async (dir) => void outputs.push((await scan(language, dir, { git, args: ["--json"] })).out.join("")));
      }
      assert.equal(outputs[0], outputs[1]);
      const { teamRules } = JSON.parse(outputs[0]!) as { teamRules: { available: boolean; rules?: unknown[] } };
      if (unavailable) assert.deepEqual(teamRules, unavailable);
      else assert.equal(teamRules.rules?.length, 2);
    }
  });
});

import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { classifyWithCache, repliesFingerprint } from "../src/classify/cached.ts";
import { buildBatchPrompt } from "../src/classify/prompt.ts";
import type { Classifier } from "../src/classify/classifier.ts";
import { runStatus } from "../src/commands/status.ts";
import type { Classification } from "../src/domain/types.ts";
import type { GraphQL } from "../src/github/graphql.ts";
import type { PullRequestNode } from "../src/github/pull-requests.ts";
import { TAXONOMY_VERSION } from "../src/domain/taxonomy.ts";
import { buildReport, toRows } from "../src/report/aggregate.ts";
import { renderMarkdown } from "../src/report/markdown.ts";
import { createCache } from "../src/store/cache.ts";
import { comment, prNode, pullRequest, thread, threadNode } from "./fixtures.ts";

const REPO = { owner: "acme", name: "api" };
const OPTIONS = { repo: REPO, number: 7, batchSize: 30, concurrency: 1, graveThemes: [], language: "pt-BR" as const };
const REFUSAL = "Não vou aplicar: o limite vem do gateway.";

function openPr(replies: Array<[string, string, string?]>): PullRequestNode {
  return {
    ...prNode(7, "2026-12-01T00:00:00Z", [threadNode("T_LIMIT", [["bruno", "sem limite"], ...replies])]),
    state: "OPEN",
    mergedAt: null,
  };
}

function fakeGraphQL(node: PullRequestNode): GraphQL {
  return (async () => ({ repository: { pullRequest: node } })) as GraphQL;
}

/** Reads the verdict off the last reply, the way the model would. */
function verdictClassifier(calls: string[][]): Classifier {
  return {
    name: "fake:model",
    async classify(batch) {
      calls.push(batch.map((item) => item.thread.id));
      return new Map(
        batch.map((item): [string, Classification] => {
          const last = item.thread.comments.at(-1)!;
          const verdict = item.thread.comments.length === 1 ? "sem_resposta" : last.body.startsWith("Não vou aplicar") ? "recusa" : "ambigua";
          return [item.thread.id, { theme: "sem-teto", newLabel: null, verdict, peopleVerdict: verdict }];
        }),
      );
    },
  };
}

async function withCacheDir(fn: (dir: string) => Promise<void>): Promise<void> {
  const dir = await mkdtemp(join(tmpdir(), "apontiq-freshness-"));
  try {
    await fn(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

describe("cached verdicts and new replies", () => {
  it("reclassifies a sem_resposta thread once it gets a refusal, and status shows recusado", async () => {
    await withCacheDir(async (dir) => {
      const calls: string[][] = [];
      const cache = createCache(dir);
      const before = await runStatus(OPTIONS, { graphql: fakeGraphQL(openPr([])), classifier: verdictClassifier(calls), cache, log: () => {} });
      assert.equal(before.findings[0]!.state, "pendente");

      const after = await runStatus(OPTIONS, { graphql: fakeGraphQL(openPr([["ana", REFUSAL]])), classifier: verdictClassifier(calls), cache, log: () => {} });
      assert.deepEqual(calls, [["T_LIMIT"], ["T_LIMIT"]], "the new reply sends the thread back to the classifier");
      assert.equal(after.findings[0]!.state, "recusado");

      calls.length = 0;
      await runStatus(OPTIONS, { graphql: fakeGraphQL(openPr([["ana", REFUSAL]])), classifier: verdictClassifier(calls), cache, log: () => {} });
      assert.deepEqual(calls, [], "same replies, same verdict: the cache answers");
    });
  });

  it("answers from the cache a thread bots and people both replied to, since status never reads the people-only verdict", async () => {
    await withCacheDir(async (dir) => {
      const cache = createCache(dir);
      const cached = { theme: "sem-teto", newLabel: null, verdict: "recusa" as const, classifier: "old:model", taxonomyVersion: TAXONOMY_VERSION, classifiedAt: "2026-11-01T00:00:00.000Z" };
      await cache.saveClassifications({ T_LIMIT: { ...cached, replies: "2:2026-11-01T00:00:00Z" } });

      const calls: string[][] = [];
      const pr = openPr([["ana", REFUSAL], ["coderabbitai", "Entendido.", "Bot"]]);
      const report = await runStatus(OPTIONS, { graphql: fakeGraphQL(pr), classifier: verdictClassifier(calls), cache, log: () => {} });
      assert.deepEqual(calls, [], "a classifier failure here would keep status from posting a closure the cache already has");
      assert.equal(report.findings[0]!.state, "recusado");
    });
  });
});

describe("classifyWithCache freshness", () => {
  const legacy = (verdict: Classification["verdict"]) => ({
    theme: "sem-teto",
    newLabel: null,
    verdict,
    classifier: "old:model",
    taxonomyVersion: TAXONOMY_VERSION,
    classifiedAt: "2026-11-01T00:00:00.000Z",
  });

  it("keeps a pre-fingerprint entry for a thread with no replies and reclassifies one with replies", async () => {
    await withCacheDir(async (dir) => {
      const quiet = thread([comment("bruno", "sem limite")]);
      const answered = thread([comment("bruno", "sem limite"), comment("ana", REFUSAL)]);
      const cache = createCache(dir);
      await cache.saveClassifications({ [quiet.id]: legacy("sem_resposta"), [answered.id]: legacy("sem_resposta") });

      const calls: string[][] = [];
      const options = { classifier: verdictClassifier(calls), cache, batchSize: 30, concurrency: 1, reclassify: false, log: () => {}, language: "pt-BR" as const };
      const { classifications } = await classifyWithCache([pullRequest(1, [quiet, answered])], options);
      assert.deepEqual(calls, [[answered.id]]);
      assert.equal(classifications.get(quiet.id)!.verdict, "sem_resposta");
      assert.equal(classifications.get(answered.id)!.verdict, "recusa");
    });
  });

  it("without a classifier, keeps the theme of a thread with new replies but not its old verdicts", async () => {
    await withCacheDir(async (dir) => {
      const answered = thread([comment("bruno", "sem limite"), comment("ana", "na verdade não, fica assim")]);
      const cache = createCache(dir);
      await cache.saveClassifications({ [answered.id]: { ...legacy("aceite"), peopleVerdict: "aceite" } });

      const options = { classifier: null, cache, batchSize: 30, concurrency: 1, reclassify: false, log: () => {}, language: "pt-BR" as const };
      const { classifications } = await classifyWithCache([pullRequest(1, [answered])], options);
      assert.deepEqual(classifications.get(answered.id), { ...legacy("aceite"), verdict: "ambigua", peopleVerdict: "ambigua", staleVerdict: true });
    });
  });

  it("without a classifier, the scan reads the verdict of a thread with new replies as none", async () => {
    await withCacheDir(async (dir) => {
      const answered = thread([comment("coderabbitai", "sem limite", { authorIsBot: true }), comment("ana", "boa, ajustei")]);
      const cache = createCache(dir);
      await cache.saveClassifications({ [answered.id]: { ...legacy("sem_resposta"), peopleVerdict: "sem_resposta", replies: "0:" } });

      const options = { classifier: null, cache, batchSize: 30, concurrency: 1, reclassify: false, log: () => {}, language: "pt-BR" as const };
      const prs = [pullRequest(1, [answered])];
      const { classifications, classifiers } = await classifyWithCache(prs, options);
      const report = buildReport({ repo: "acme/api", since: new Date("2026-06-01"), until: new Date("2026-12-01"), prs, rows: toRows(prs, classifications), classifiers });
      assert.equal(report.classified, 1, "the theme still holds");
      assert.equal(report.withoutVerdict, 1);
      assert.equal(report.closure.repliedWithoutVerdict, 1);
      assert.equal(report.reviewerScorecard[0]!.closure.repliedWithoutVerdict, 1);
      const markdown = renderMarkdown(report, "pt-BR");
      assert.match(markdown, /\*\*Sem classificador:\*\* o Corrigido só conta/);
      assert.match(markdown, /\| \*\*Total\*\* \| 1 \| 0% \| 0% \| 0% \| 0% \| 0% \| 100% \|\n/);
    });
  });

  it("for the scan, reclassifies an entry without a people-only verdict only where bots and people both replied", async () => {
    await withCacheDir(async (dir) => {
      const botReply = () => comment("coderabbitai", "Corrigido.", { authorIsBot: true });
      const mixed = thread([comment("bruno", "sem limite"), comment("ana", "vou verificar"), botReply()]);
      const people = thread([comment("bruno", "sem limite"), comment("ana", REFUSAL)]);
      const bots = thread([comment("bruno", "sem limite"), botReply()]);
      const quiet = thread([comment("bruno", "sem limite")]);
      const threads = [mixed, people, bots, quiet];
      const cache = createCache(dir);
      await cache.saveClassifications(Object.fromEntries(threads.map((item) => [item.id, { ...legacy("ambigua"), replies: repliesFingerprint(item) }])));

      const calls: string[][] = [];
      const options = { classifier: verdictClassifier(calls), cache, batchSize: 30, concurrency: 1, reclassify: false, needsPeopleVerdict: true, log: () => {}, language: "pt-BR" as const };
      const { classifications } = await classifyWithCache([pullRequest(1, threads)], options);
      assert.deepEqual(calls, [[mixed.id]], "only there can the verdict over people's replies differ from the full one");
      assert.equal(classifications.get(mixed.id)!.peopleVerdict, "ambigua");

      calls.length = 0;
      await classifyWithCache([pullRequest(1, threads)], options);
      assert.deepEqual(calls, [], "classified once, the entry stays valid");
    });
  });
});

describe("prompt replies", () => {
  it("sends the most recent replies, so a decision in the 5th reply reaches the model", () => {
    const replies = ["pergunta 1", "pergunta 2", "pergunta 3", "pergunta 4", REFUSAL].map((body, index) =>
      comment(index % 2 ? "bruno" : "ana", body, { createdAt: `2026-12-0${index + 2}T00:00:00Z` }),
    );
    const prompt = buildBatchPrompt([{ thread: thread([comment("bruno", "sem limite"), ...replies]), prAuthor: "ana" }]);
    assert.match(prompt.user, /C \(colega\):\n    sem limite\n/, "the opening comment stays");
    assert.match(prompt.user, /R \(autor do PR\):\n    Não vou aplicar: o limite vem do gateway\.$/);
    assert.doesNotMatch(prompt.user, /pergunta 1/, "the oldest replies give way to the newest");
  });
});

describe("classification cache saves", () => {
  const entry = (theme: string, classifiedAt: string) => ({
    theme,
    newLabel: null,
    verdict: "sem_resposta" as const,
    classifier: "fake:model",
    taxonomyVersion: TAXONOMY_VERSION,
    classifiedAt,
    replies: "0:",
  });

  it("keeps both classifications when two processes save the same repo cache", async () => {
    await withCacheDir(async (dir) => {
      // Two processes: each loaded the file before the other saved.
      const first = createCache(dir);
      const second = createCache(dir);
      const firstView = await first.loadClassifications();
      const secondView = await second.loadClassifications();
      firstView.T_A = entry("sem-teto", "2026-12-07T10:00:00.000Z");
      secondView.T_B = entry("n-mais-1", "2026-12-07T10:00:01.000Z");
      await Promise.all([first.saveClassifications(firstView), second.saveClassifications(secondView)]);

      const saved = await createCache(dir).loadClassifications();
      assert.deepEqual(Object.keys(saved).sort(), ["T_A", "T_B"]);
    });
  });

  it("keeps the newer classification of a thread both processes saved", async () => {
    await withCacheDir(async (dir) => {
      const cache = createCache(dir);
      await cache.saveClassifications({ T_A: entry("n-mais-1", "2026-12-07T11:00:00.000Z") });
      await cache.saveClassifications({ T_A: entry("sem-teto", "2026-12-07T10:00:00.000Z") });
      assert.equal((await cache.loadClassifications()).T_A!.theme, "n-mais-1");
    });
  });
});

describe("classifyWithCache save failures", () => {
  it("a failed save does not fail the saves after it, and is reported once", async () => {
    await withCacheDir(async (dir) => {
      const real = createCache(dir);
      let attempts = 0;
      const flaky = {
        ...real,
        async saveClassifications(cache: Parameters<typeof real.saveClassifications>[0]) {
          attempts += 1;
          if (attempts === 1) throw new Error("disco cheio");
          await real.saveClassifications(cache);
        },
      };
      const threads = [1, 2, 3].map(() => thread([comment("bruno", "sem limite")]));
      const logs: string[] = [];
      const options = { classifier: verdictClassifier([]), cache: flaky, batchSize: 1, concurrency: 1, reclassify: false, log: (line: string) => logs.push(line), language: "pt-BR" as const };

      const { classifications } = await classifyWithCache([pullRequest(1, threads)], options);
      assert.equal(classifications.size, 3, "this run still uses every classification");
      assert.equal(attempts, 3);
      const saved = Object.keys(await real.loadClassifications()).sort();
      assert.deepEqual(saved, threads.map((item) => item.id).sort(), "later saves carry what the failed one missed");
      assert.equal(logs.filter((line) => line.includes("disco cheio")).length, 1);
    });
  });
});

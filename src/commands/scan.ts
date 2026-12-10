import { writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { classifyWithCache } from "../classify/cached.ts";
import type { Classifier } from "../classify/classifier.ts";
import type { RuleClassifier } from "../classify/rules.ts";
import { parseSince } from "../domain/since.ts";
import type { RepoRef } from "../domain/types.ts";
import type { Git } from "../git.ts";
import type { GraphQL } from "../github/graphql.ts";
import { fetchMergedPullRequests } from "../github/pull-requests.ts";
import { formatRepo } from "../github/repo.ts";
import { buildReport, toRows, type ScanReport } from "../report/aggregate.ts";
import { renderMarkdown } from "../report/markdown.ts";
import { buildTeamRulesSection, datedThemes } from "../report/team-rules.ts";
import { loadTeamRules } from "../rules/load-team-rules.ts";
import { cacheDir, createCache, type Cache } from "../store/cache.ts";
import { positiveInt, resolveClassifier, resolveConfig, resolveRepo, resolveRuleClassifier, type Command } from "./command.ts";

export interface ScanOptions {
  repo: RepoRef;
  since: Date;
  until: Date;
  maxPrs?: number;
  batchSize: number;
  concurrency: number;
  reclassify: boolean;
  graveThemes?: readonly string[];
}

export interface ScanDeps {
  graphql: GraphQL;
  /** null skips classification (`--no-classify`). */
  classifier: Classifier | null;
  cache: Cache;
  log: (message: string) => void;
  /** Reads the Regras do time from the clone at `cwd`. Absent leaves the section out. */
  rules?: { git: Git; cwd: string; classifier: RuleClassifier | null };
}

export async function runScan(options: ScanOptions, deps: ScanDeps): Promise<ScanReport> {
  const repo = formatRepo(options.repo);
  deps.log(`Buscando PRs mergeados de ${repo} criados desde ${options.since.toISOString().slice(0, 10)}…`);
  const prs = await fetchMergedPullRequests(deps.graphql, options.repo, {
    since: options.since,
    maxPrs: options.maxPrs,
    onPage: (fetched, oldest) => deps.log(`  ${fetched} PRs lidos (mais antigo: ${oldest.slice(0, 10)})`),
  });
  await deps.cache.savePullRequests(prs);

  const { classifications, classifiers } = await classifyWithCache(prs, {
    classifier: deps.classifier,
    cache: deps.cache,
    batchSize: options.batchSize,
    concurrency: options.concurrency,
    reclassify: options.reclassify,
    log: deps.log,
  });

  const report = buildReport({
    repo,
    since: options.since,
    until: options.until,
    prs,
    rows: toRows(prs, classifications),
    classifiers,
    graveThemes: options.graveThemes,
    preflightRuns: await deps.cache.loadPreflightRuns(),
  });
  if (!deps.rules) return report;

  const loaded = await loadTeamRules(
    { repo: options.repo, cwd: deps.rules.cwd, reclassify: options.reclassify, window: { since: options.since, until: options.until } },
    { git: deps.rules.git, classifier: deps.rules.classifier, cache: deps.cache, log: deps.log },
  );
  const teamRules = buildTeamRulesSection(loaded, { since: options.since, until: options.until, threads: datedThemes(prs, classifications) });
  return { ...report, teamRules };
}

const HELP = `apontiq scan: diagnóstico de review a partir dos PRs mergeados

Lê os PRs mergeados e as threads de review pela API do GitHub, classifica
cada thread por tema com o seu Claude Code (claude -p) ou Codex (codex exec), na sua assinatura,
e imprime o relatório: fechamento dos achados, Placar dos revisores (o
quanto cada bot, os colegas e o autor do PR são ouvidos), temas e review
previsto por caminho. Dentro de um clone local do repositório, a seção
Regras do time lê o histórico git do CLAUDE.md, do AGENTS.md e das
skills e mostra, por regra, a fatia do tema antes e depois de ela entrar.

  --repo <dono/nome>   repositório (padrão: remote origin do diretório atual)
  --since <janela>     90d, 6w, 6m, 1y ou AAAA-MM-DD (padrão: 6m)
  --max-prs <n>        lê no máximo n PRs, dos mais novos para os mais antigos
  --classifier <nome>  claude ou codex (padrão: .apontiq.json ou claude)
  --model <modelo>     haiku, sonnet, opus... no claude (padrão: sonnet);
                       no codex é opcional (padrão: o do próprio codex)
  --batch-size <n>     threads por chamada ao classificador (padrão: 30)
  --concurrency <n>    chamadas em paralelo (padrão: 2)
  --reclassify         classifica de novo, mesmo o que já está no cache
  --no-classify        só busca e mede o fechamento, sem chamar o classificador
  --json               relatório em JSON no lugar de markdown
  --out <arquivo>      grava o relatório no arquivo em vez de imprimir
`;

export const scanCommand: Command = {
  name: "scan",
  summary: "diagnóstico de review a partir dos PRs mergeados",
  help: HELP,
  async run(args, context) {
    const { values } = parseArgs({
      args,
      allowNegative: true,
      options: {
        repo: { type: "string" },
        since: { type: "string", default: "6m" },
        "max-prs": { type: "string" },
        classifier: { type: "string" },
        model: { type: "string" },
        "batch-size": { type: "string" },
        concurrency: { type: "string" },
        reclassify: { type: "boolean", default: false },
        classify: { type: "boolean", default: true },
        json: { type: "boolean", default: false },
        out: { type: "string" },
      },
    });

    // Every flag is validated before any network call or token lookup.
    const now = context.now();
    const options = {
      since: parseSince(values.since, now),
      until: now,
      maxPrs: positiveInt(values["max-prs"], "--max-prs"),
      batchSize: positiveInt(values["batch-size"], "--batch-size", 30),
      concurrency: positiveInt(values.concurrency, "--concurrency", 2),
      reclassify: values.reclassify,
    };
    const repo = await resolveRepo(values.repo, context);
    const config = await resolveConfig(context);
    const classifier = resolveClassifier(values, config, context.env);
    const ruleClassifier = resolveRuleClassifier(values, config, context.env);

    const report = await runScan(
      { ...options, repo, graveThemes: config.graveThemes },
      {
        graphql: await context.graphql(),
        classifier,
        cache: createCache(cacheDir(repo, context.env)),
        log: context.log,
        rules: { git: context.git, cwd: context.cwd, classifier: ruleClassifier },
      },
    );

    const output = values.json ? `${JSON.stringify(report, null, 2)}\n` : renderMarkdown(report);
    if (values.out) {
      await writeFile(values.out, output, "utf8");
      context.log(`Relatório gravado em ${values.out}`);
    } else {
      context.stdout(output);
    }
  },
};

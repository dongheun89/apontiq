import { writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { classifyWithCache } from "../classify/cached.ts";
import type { Classifier } from "../classify/classifier.ts";
import { createClassifier, isClassifierProvider } from "../classify/factory.ts";
import { parseSince } from "../domain/since.ts";
import type { RepoRef } from "../domain/types.ts";
import type { GraphQL } from "../github/graphql.ts";
import { fetchMergedPullRequests } from "../github/pull-requests.ts";
import { formatRepo } from "../github/repo.ts";
import { buildReport, toRows, type ScanReport } from "../report/aggregate.ts";
import { renderMarkdown } from "../report/markdown.ts";
import { cacheDir, createCache, type Cache } from "../store/cache.ts";
import { positiveInt, resolveConfig, resolveRepo, type Command } from "./command.ts";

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

  return buildReport({
    repo,
    since: options.since,
    until: options.until,
    prs,
    rows: toRows(prs, classifications),
    classifiers,
    graveThemes: options.graveThemes,
  });
}

const HELP = `apontiq scan: diagnóstico de review a partir dos PRs mergeados

Lê os PRs mergeados e as threads de review pela API do GitHub, classifica
cada thread por tema com o seu Claude Code (claude -p) ou Codex (codex exec), na sua assinatura,
e imprime o relatório: fechamento dos achados, temas e review previsto
por caminho.

  --repo <dono/nome>   repositório (padrão: remote origin do diretório atual)
  --since <janela>     90d, 6w, 6m ou AAAA-MM-DD (padrão: 6m)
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
    const provider = values.classifier ?? config.classifier.provider;
    if (!isClassifierProvider(provider)) throw new Error(`--classifier precisa ser claude ou codex, recebi "${provider}".`);
    // A model from .apontiq.json belongs to its own provider; drop it when --classifier switches.
    const model = values.model ?? (provider === config.classifier.provider ? config.classifier.model : undefined);
    const classifier = values.classify ? createClassifier(provider, model, context.env) : null;

    const report = await runScan(
      { ...options, repo, graveThemes: config.graveThemes },
      { graphql: await context.graphql(), classifier, cache: createCache(cacheDir(repo, context.env)), log: context.log },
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

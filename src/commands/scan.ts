import { writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { classifyWithCache } from "../classify/cached.ts";
import type { Classifier } from "../classify/classifier.ts";
import type { RuleClassifier } from "../classify/rules.ts";
import { parseSince } from "../domain/since.ts";
import type { PullRequest, RepoRef } from "../domain/types.ts";
import type { Git } from "../git.ts";
import { formatResetTime, GitHubRateLimitError, type GraphQL } from "../github/graphql.ts";
import { pullRequestsInWindow, syncMergedHistory } from "../github/merged-history.ts";
import { formatRepo } from "../github/repo.ts";
import { buildReport, toRows, type ScanReport } from "../report/aggregate.ts";
import { renderMarkdown } from "../report/markdown.ts";
import { buildTeamRulesSection, datedThemes } from "../report/team-rules.ts";
import { loadTeamRules } from "../rules/load-team-rules.ts";
import { cacheDir, createCache, type Cache, type PullRequestHistory } from "../store/cache.ts";
import { positiveInt, resolveClassifier, resolveConfig, resolveRepo, resolveRuleClassifier, type Command } from "./command.ts";

export interface ScanOptions {
  repo: RepoRef;
  since: Date;
  until: Date;
  maxPrs?: number;
  batchSize: number;
  concurrency: number;
  reclassify: boolean;
  /** Ignores the cached PRs and reads the window again from the newest one. */
  refresh?: boolean;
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

const prCount = (count: number) => (count === 1 ? "1 PR" : `${count} PRs`);

function cachedCount(count: number, repo: string): string {
  if (count === 0) return `Nenhum PR de ${repo} está no cache ainda.`;
  return `${prCount(count)} de ${repo} ${count === 1 ? "já está" : "já estão"} no cache.`;
}

/**
 * Until a `--refresh` saves its first checkpoint, the progress on disk is the old one:
 * resuming without the flag would bring back the old PRs and skip the re-read.
 */
function rateLimitStop(repo: string, cached: number, resetAt: Date | undefined, refresh: "no" | "unsaved" | "saved"): string {
  const stop = `O GitHub recusou a consulta por limite da API. ${refresh === "unsaved" ? "O `--refresh` não chegou a salvar nenhuma página." : cachedCount(cached, repo)} ${formatResetTime(resetAt)}`;
  if (refresh === "unsaved") return `${stop} Depois disso, rode o mesmo comando de novo, com o \`--refresh\`.`;
  const again = refresh === "saved" ? "rode o mesmo comando sem `--refresh`" : "rode o mesmo comando de novo";
  return `${stop} Depois disso, ${again}: o scan continua de onde parou.`;
}

/** The merged PRs of the window: the cached ones plus what GitHub has beyond them, saved page by page. */
async function mergedPullRequests(options: ScanOptions, deps: ScanDeps): Promise<PullRequest[]> {
  const repo = formatRepo(options.repo);
  const history: PullRequestHistory = options.refresh ? { pullRequests: new Map(), progress: null } : await deps.cache.loadPullRequestHistory();
  const cached = pullRequestsInWindow(history, options.since).length;
  if (cached > 0) deps.log(`  ${prCount(cached)} da janela ${cached === 1 ? "já está" : "já estão"} no cache; o scan busca só o que mudou ou faltou.`);
  let checkpointSaved = false;
  try {
    await syncMergedHistory(deps.graphql, options.repo, history, {
      since: options.since,
      maxPrs: options.maxPrs,
      save: async (prs, progress) => {
        await deps.cache.savePullRequests(prs, progress);
        if (progress) checkpointSaved = true;
      },
      onPage: (order, read, oldest) =>
        deps.log(
          order === "UPDATED_AT"
            ? `  ${prCount(read)} ${read === 1 ? "lido" : "lidos"} (mergeados ou atualizados desde o último scan)`
            : `  ${prCount(read)} ${read === 1 ? "lido" : "lidos"} (mais antigo: ${oldest?.slice(0, 10)})`,
        ),
    });
  } catch (error) {
    if (error instanceof GitHubRateLimitError) {
      const refresh = !options.refresh ? "no" : checkpointSaved ? "saved" : "unsaved";
      throw new Error(rateLimitStop(repo, pullRequestsInWindow(history, options.since).length, error.resetAt, refresh));
    }
    throw error;
  }
  return pullRequestsInWindow(history, options.since, options.maxPrs);
}

export async function runScan(options: ScanOptions, deps: ScanDeps): Promise<ScanReport> {
  const repo = formatRepo(options.repo);
  deps.log(`Buscando PRs mergeados de ${repo} criados desde ${options.since.toISOString().slice(0, 10)}…`);
  const prs = await mergedPullRequests(options, deps);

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

Os PRs lidos ficam no cache, página a página. O scan seguinte busca só os
PRs mergeados ou atualizados depois do anterior, e os mais antigos que
ainda faltam na janela. Se o limite da API do GitHub parar o scan, rodar o
mesmo comando de novo continua de onde parou.

  --repo <dono/nome>   repositório (padrão: remote origin do diretório atual)
  --since <janela>     90d, 6w, 6m, 1y ou AAAA-MM-DD (padrão: 6m)
  --max-prs <n>        usa só os n PRs mais novos da janela
  --refresh            ignora os PRs do cache e lê a janela de novo no GitHub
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
        refresh: { type: "boolean", default: false },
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
      refresh: values.refresh,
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

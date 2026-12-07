import { readFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { classifyWithCache } from "../classify/cached.ts";
import type { Classifier } from "../classify/classifier.ts";
import type { PullRequest, RepoRef } from "../domain/types.ts";
import type { GraphQL } from "../github/graphql.ts";
import { fetchPullRequest } from "../github/pull-requests.ts";
import { formatRepo } from "../github/repo.ts";
import type { Rest } from "../github/rest.ts";
import { commitStatusPayload, STATUS_CONTEXT, type CommitStatusPayload } from "../report/commit-status.ts";
import { renderStatusMarkdown } from "../report/status-markdown.ts";
import { buildStatusReport, type StatusReport } from "../report/status.ts";
import { cacheDir, createCache, type Cache } from "../store/cache.ts";
import { parseConfigText } from "../config.ts";
import { resolveClassifier, resolveConfig, resolvePullRequestNumber, resolveRepo, type Command } from "./command.ts";

export interface StatusOptions {
  repo: RepoRef;
  number: number;
  batchSize: number;
  concurrency: number;
  graveThemes?: readonly string[];
  /** Fail before classifying when the PR is merged or closed (`--post` has nothing to protect). */
  requireOpen?: boolean;
}

export interface StatusDeps {
  graphql: GraphQL;
  /** null only reads what the cache already has (`--no-classify`). */
  classifier: Classifier | null;
  cache: Cache;
  log: (message: string) => void;
}

const STATE_NOTE = {
  MERGED: "está mergeado: achados sem decisão aparecem como ignorados.",
  CLOSED: "está fechado sem merge.",
} as const;

/** The report plus the PR it was built from, for commands (`resolve`) that need the comment text too. */
export async function loadStatus(options: StatusOptions, deps: StatusDeps): Promise<{ report: StatusReport; pr: PullRequest }> {
  const repo = formatRepo(options.repo);
  deps.log(`Buscando o PR #${options.number} de ${repo}…`);
  const pr = await fetchPullRequest(deps.graphql, options.repo, options.number);
  if (options.requireOpen && pr.state !== "OPEN") {
    const state = pr.state === "MERGED" ? "mergeado" : "fechado sem merge";
    throw new Error(`O PR #${pr.number} está ${state}: não há o que proteger, então o status ${STATUS_CONTEXT} não foi publicado.`);
  }
  if (pr.state !== "OPEN") deps.log(`PR #${pr.number} ${STATE_NOTE[pr.state]}`);

  const { classifications, classifiers } = await classifyWithCache([pr], {
    classifier: deps.classifier,
    cache: deps.cache,
    batchSize: options.batchSize,
    concurrency: options.concurrency,
    reclassify: false,
    log: deps.log,
  });

  return { report: buildStatusReport({ repo, pr, classifications, classifiers, graveThemes: options.graveThemes }), pr };
}

export async function runStatus(options: StatusOptions, deps: StatusDeps): Promise<StatusReport> {
  return (await loadStatus(options, deps)).report;
}

export interface PostedStatus extends CommitStatusPayload {
  context: string;
  target_url: string;
  sha: string;
  posted: boolean;
  /** Threads the classifier left without a theme; above 0 the status is `failure`. */
  unthemed: number;
}

/**
 * Publishes `apontiq/fechamento` on the PR head, as the logged-in dev. `dryRun`
 * builds the payload without calling the API. With `classifierRan`, a thread
 * still without a theme (failed batch, id the model skipped) fails the status:
 * its graves are unknown. Without a classifier (`--no-classify`) the themes
 * come from the cache alone, and a missing one does not fail it.
 */
export async function postClosureStatus(
  report: StatusReport,
  deps: { rest: Rest },
  options: { dryRun: boolean; classifierRan: boolean },
): Promise<PostedStatus> {
  const unthemed = options.classifierRan ? report.summary.threads - report.summary.classified : 0;
  const { state, description } = commitStatusPayload(report.summary, { unthemed });
  const { headSha: sha, url } = report.pullRequest;
  const body = { state, context: STATUS_CONTEXT, description, target_url: url };
  if (!options.dryRun) await deps.rest("POST", `/repos/${report.repo}/statuses/${sha}`, body);
  return { ...body, sha, posted: !options.dryRun, unthemed };
}

function describePosted(posted: PostedStatus): string {
  const head = posted.posted ? "Status publicado" : "Status que seria publicado (--dry-run)";
  return `${head} em ${posted.sha.slice(0, 7)}: ${posted.context} · ${posted.state} · ${posted.description}`;
}

const failingRest: Rest = async () => {
  throw new Error("--dry-run não publica nada.");
};

const HELP =`apontiq status: achados e fechamento de um PR

Lê as threads de review do PR e mostra o estado de cada achado (pendente,
corrigido, recusado, resolvido sem registro, alterado sem registro), com
tema, marca de grave, link da thread e duplicatas agrupadas. Pendentes
primeiro, graves no topo. Usa o mesmo classificador e o mesmo cache do
scan: só threads novas chamam o classificador.

  apontiq status [PR]  número do PR (padrão: PR aberto da branch atual)

  --repo <dono/nome>   repositório (padrão: remote origin do diretório atual)
  --classifier <nome>  claude ou codex (padrão: .apontiq.json ou claude)
  --model <modelo>     haiku, sonnet, opus... no claude (padrão: sonnet);
                       no codex é opcional (padrão: o do próprio codex)
  --no-classify        só o fechamento mecânico e o cache, sem chamar o classificador
  --json               saída em JSON (formato estável, schemaVersion 2)
  --post               publica o commit status apontiq/fechamento no head do PR
                       (failure com algum grave pendente ou thread que o classificador
                       deixou sem tema, senão success); só PR aberto
  --dry-run            com --post, mostra o que seria publicado sem publicar
`;

export const statusCommand: Command = {
  name: "status",
  summary: "achados e fechamento de um PR, em geral aberto",
  help: HELP,
  async run(args, context) {
    const { values, positionals } = parseArgs({
      args,
      allowPositionals: true,
      allowNegative: true,
      options: {
        repo: { type: "string" },
        classifier: { type: "string" },
        model: { type: "string" },
        classify: { type: "boolean", default: true },
        json: { type: "boolean", default: false },
        post: { type: "boolean", default: false },
        "dry-run": { type: "boolean", default: false },
        // Internal: the GitHub Action hands over the config it read from the base branch.
        "config-file": { type: "string" },
      },
    });
    if (positionals.length > 1) throw new Error("Passe no máximo um número de PR.");
    if (values["dry-run"] && !values.post) throw new Error("--dry-run só vale junto com --post.");

    const repo = await resolveRepo(values.repo, context);
    const number = await resolvePullRequestNumber(positionals[0], repo, context);
    const config = values["config-file"] ? parseConfigText(await readFile(values["config-file"], "utf8")) : await resolveConfig(context);
    const classifier = resolveClassifier(values, config, context.env);

    const report = await runStatus(
      { repo, number, batchSize: 30, concurrency: 2, graveThemes: config.graveThemes, requireOpen: values.post },
      { graphql: await context.graphql(), classifier, cache: createCache(cacheDir(repo, context.env)), log: context.log },
    );
    context.stdout(values.json ? `${JSON.stringify(report, null, 2)}\n` : renderStatusMarkdown(report));

    if (values.post) {
      const unclassified = report.summary.threads - report.summary.classified;
      if (!classifier && unclassified > 0) context.log(`${unclassified} threads sem tema: o status pode subestimar os graves.`);
      const dryRun = values["dry-run"];
      const posted = await postClosureStatus(report, { rest: dryRun ? failingRest : await context.rest() }, { dryRun, classifierRan: classifier !== null });
      // stdout carries the JSON report with --json, so the confirmation goes to stderr then.
      if (values.json) context.log(describePosted(posted));
      else context.stdout(`\n${describePosted(posted)}\n`);
      if (posted.unthemed > 0) {
        const left = posted.unthemed === 1 ? "1 thread ficou" : `${posted.unthemed} threads ficaram`;
        context.log(`${left} sem tema, então o status é failure: sem tema não se sabe se há grave. Rode de novo para classificar só o que faltou.`);
        return 1;
      }
    }
  },
};

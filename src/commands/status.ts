import { parseArgs } from "node:util";
import { classifyWithCache } from "../classify/cached.ts";
import type { Classifier } from "../classify/classifier.ts";
import type { RepoRef } from "../domain/types.ts";
import type { GraphQL } from "../github/graphql.ts";
import { fetchPullRequest } from "../github/pull-requests.ts";
import { formatRepo } from "../github/repo.ts";
import { renderStatusMarkdown } from "../report/status-markdown.ts";
import { buildStatusReport, type StatusReport } from "../report/status.ts";
import { cacheDir, createCache, type Cache } from "../store/cache.ts";
import { resolveClassifier, resolveConfig, resolvePullRequestNumber, resolveRepo, type Command } from "./command.ts";

export interface StatusOptions {
  repo: RepoRef;
  number: number;
  batchSize: number;
  concurrency: number;
  graveThemes?: readonly string[];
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

export async function runStatus(options: StatusOptions, deps: StatusDeps): Promise<StatusReport> {
  const repo = formatRepo(options.repo);
  deps.log(`Buscando o PR #${options.number} de ${repo}…`);
  const pr = await fetchPullRequest(deps.graphql, options.repo, options.number);
  if (pr.state !== "OPEN") deps.log(`PR #${pr.number} ${STATE_NOTE[pr.state]}`);

  const { classifications, classifiers } = await classifyWithCache([pr], {
    classifier: deps.classifier,
    cache: deps.cache,
    batchSize: options.batchSize,
    concurrency: options.concurrency,
    reclassify: false,
    log: deps.log,
  });

  return buildStatusReport({ repo, pr, classifications, classifiers, graveThemes: options.graveThemes });
}

const HELP = `apontiq status: achados e fechamento de um PR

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
  --json               saída em JSON (formato estável, schemaVersion 1)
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
      },
    });
    if (positionals.length > 1) throw new Error("Passe no máximo um número de PR.");

    const repo = await resolveRepo(values.repo, context);
    const number = await resolvePullRequestNumber(positionals[0], repo, context);
    const config = await resolveConfig(context);
    const classifier = resolveClassifier(values, config, context.env);

    const report = await runStatus(
      { repo, number, batchSize: 30, concurrency: 2, graveThemes: config.graveThemes },
      { graphql: await context.graphql(), classifier, cache: createCache(cacheDir(repo, context.env)), log: context.log },
    );
    context.stdout(values.json ? `${JSON.stringify(report, null, 2)}\n` : renderStatusMarkdown(report));
  },
};

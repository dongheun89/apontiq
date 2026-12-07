import { parseArgs } from "node:util";
import { renderResolveMarkdown } from "../report/resolve-markdown.ts";
import { buildResolveBrief, type ResolveBrief } from "../report/resolve.ts";
import { cacheDir, createCache } from "../store/cache.ts";
import { resolveClassifier, resolveConfig, resolvePullRequestNumber, resolveRepo, type Command } from "./command.ts";
import { loadStatus, type StatusDeps, type StatusOptions } from "./status.ts";

/** The status of the PR, narrowed to what still needs a decision. Same fetch, same classifier, same cache. */
export async function runResolve(options: StatusOptions, deps: StatusDeps): Promise<ResolveBrief> {
  const { report, pr } = await loadStatus(options, deps);
  return buildResolveBrief(report, pr);
}

const HELP = `apontiq resolve: brief com os achados pendentes de um PR

Escreve, para o agente do dev (Claude Code, Codex), todos os achados do PR que
ainda pedem decisão: duplicatas viram um item só, agrupados por arquivo, graves
primeiro, cada um com tema, local, link da thread e o texto do comentário. O
brief manda o agente avaliar tudo antes de mexer, corrigir o que aceitar num
passe só, fazer commit e push, e registrar cada decisão com \`apontiq reply\`.
Não resolve threads. Um PR mergeado não tem o que resolver.

  apontiq resolve [PR]  número do PR (padrão: PR aberto da branch atual)

  --repo <dono/nome>   repositório (padrão: remote origin do diretório atual)
  --classifier <nome>  claude ou codex (padrão: .apontiq.json ou claude)
  --model <modelo>     haiku, sonnet, opus... no claude (padrão: sonnet);
                       no codex é opcional (padrão: o do próprio codex)
  --no-classify        só o fechamento mecânico e o cache, sem chamar o classificador
  --json               saída em JSON (formato estável, schemaVersion 1)
`;

export const resolveCommand: Command = {
  name: "resolve",
  summary: "brief com todos os achados pendentes de um PR",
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

    const brief = await runResolve(
      { repo, number, batchSize: 30, concurrency: 2, graveThemes: config.graveThemes },
      { graphql: await context.graphql(), classifier, cache: createCache(cacheDir(repo, context.env)), log: context.log },
    );
    context.stdout(values.json ? `${JSON.stringify(brief, null, 2)}\n` : renderResolveMarkdown(brief));
  },
};

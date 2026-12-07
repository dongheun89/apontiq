import { parseArgs } from "node:util";
import { parseRunFlag } from "../agent/run.ts";
import { renderResolveMarkdown } from "../report/resolve-markdown.ts";
import { resolveNextSteps, runModeSection } from "../report/run-mode.ts";
import { buildResolveBrief, type ResolveBrief } from "../report/resolve.ts";
import { cacheDir, createCache } from "../store/cache.ts";
import {
  resolveClassifier,
  resolveConfig,
  resolvePullRequestNumber,
  resolveRepo,
  resolveRunAgent,
  runBriefWithAgent,
  type Command,
  type CommandContext,
} from "./command.ts";
import { loadStatus, type StatusDeps, type StatusOptions } from "./status.ts";

/** The status of the PR, narrowed to what still needs a decision. Same fetch, same classifier, same cache. */
export async function runResolve(options: StatusOptions, deps: StatusDeps): Promise<ResolveBrief> {
  const { report, pr } = await loadStatus(options, deps);
  return buildResolveBrief(report, pr);
}

/**
 * The agent edits the working tree it starts in: off the PR's branch it fixes
 * the wrong code, and over uncommitted changes the `git diff` the dev reviews
 * afterwards mixes the dev's edits with the agent's.
 */
async function assertCloneReadyForRun(pr: ResolveBrief["pullRequest"], context: CommandContext): Promise<void> {
  const head = pr.headRefName;
  const branch = await context.git(["rev-parse", "--abbrev-ref", "HEAD"], context.cwd);
  if (branch !== head) {
    const where = !branch || branch === "HEAD" ? "o clone está com HEAD destacado" : `o clone está em ${branch}`;
    throw new Error(`O PR #${pr.number} usa a branch ${head}, e ${where}. Rode \`git switch ${head}\` (ou \`gh pr checkout ${pr.number}\`) antes do --run.`);
  }
  if ((await context.git(["status", "--porcelain"], context.cwd)) !== "") {
    throw new Error("Há mudanças não commitadas no clone. Faça o commit delas ou guarde com `git stash -u` antes do --run, para o diff do agente ficar só com o que ele mudou.");
  }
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
  --json               saída em JSON (formato estável, schemaVersion 2)
  --run [claude|codex] entrega o brief ao agente (claude -p ou codex exec), que
                       só edita os arquivos; commit, push e os \`apontiq reply\`
                       ficam com você, e o comando imprime os próximos passos
                       (padrão do agente: run.agent do .apontiq.json, ou claude)
`;

export const resolveCommand: Command = {
  name: "resolve",
  summary: "brief com todos os achados pendentes de um PR",
  help: HELP,
  async run(args, context) {
    const run = parseRunFlag(args);
    const { values, positionals } = parseArgs({
      args: run.args,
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
    if (run.run !== undefined && values.json) throw new Error("--run não combina com --json.");

    const repo = await resolveRepo(values.repo, context);
    const number = await resolvePullRequestNumber(positionals[0], repo, context);
    const config = await resolveConfig(context);
    const classifier = resolveClassifier(values, config, context.env);

    const brief = await runResolve(
      { repo, number, batchSize: 30, concurrency: 2, graveThemes: config.graveThemes },
      { graphql: await context.graphql(), classifier, cache: createCache(cacheDir(repo, context.env)), log: context.log },
    );
    if (values.json) {
      context.stdout(`${JSON.stringify(brief, null, 2)}\n`);
      return;
    }
    const markdown = renderResolveMarkdown(brief);
    const agent = resolveRunAgent(run.run, config);
    if (agent === undefined || brief.summary.items === 0) {
      context.stdout(markdown);
      return;
    }
    await assertCloneReadyForRun(brief.pullRequest, context);
    const ids = brief.items.flatMap((item) => item.ids);
    return runBriefWithAgent(agent, markdown + runModeSection("resolve"), resolveNextSteps({ number, ids, repoFlag: values.repo }), context);
  },
};

import { parseArgs } from "node:util";
import { classifyWithCache } from "../classify/cached.ts";
import { findingShortId } from "../domain/finding.ts";
import { findThread, matchPrCommit, replyBody, replyWarnings, shaReplyWarning, type Decision } from "../domain/reply.ts";
import type { Classification, PullRequest, RepoRef } from "../domain/types.ts";
import type { GraphQL } from "../github/graphql.ts";
import { fetchPullRequest } from "../github/pull-requests.ts";
import { formatRepo } from "../github/repo.ts";
import { fetchViewerLogin, replyToThread } from "../github/reply.ts";
import { buildStatusReport } from "../report/status.ts";
import { cacheDir, createCache, type Cache } from "../store/cache.ts";
import { resolvePullRequestNumber, resolveRepo, type Command } from "./command.ts";

export interface ReplyOptions {
  repo: RepoRef;
  number: number;
  id: string;
  decision: Decision;
  message?: string;
  dryRun: boolean;
  /** Reply even when `replyWarnings` says the thread needs none. */
  force?: boolean;
}

export interface ReplyDeps {
  graphql: GraphQL;
  log: (message: string) => void;
  /** Cached classifications, read only, for the verdict of replies without a SHA. reply never calls the classifier. */
  cache?: Cache;
  /** Login of the account the reply is posted as; without it, `--sha` skips the ADR-0008 author check. */
  viewerLogin?: () => Promise<string>;
}

export interface ReplyResult {
  threadId: string;
  findingId: string;
  body: string;
  /** null on `--dry-run`. */
  url: string | null;
  /** From `replyWarnings`; a non-empty list on a real reply means `--force` was given. */
  warnings: string[];
}

const SEE_IDS = "Veja os ids com `apontiq status`.";

/** The thread's state as `status` would show it, from mechanical signals plus whatever the cache already has. */
async function statusOf(pr: PullRequest, repo: string, threadId: string, cache: Cache | undefined) {
  const classifications: Map<string, Classification> = cache
    ? (await classifyWithCache([pr], { classifier: null, cache, batchSize: 1, concurrency: 1, reclassify: false, log: () => {} })).classifications
    : new Map();
  const report = buildStatusReport({ repo, pr, classifications, classifiers: [] });
  return report.findings.find((finding) => finding.threadId === threadId)!;
}

export async function runReply(options: ReplyOptions, deps: ReplyDeps): Promise<ReplyResult> {
  const repo = formatRepo(options.repo);
  deps.log(`Buscando o PR #${options.number} de ${repo}…`);
  const pr = await fetchPullRequest(deps.graphql, options.repo, options.number);

  const lookup = findThread(pr.threads, options.id);
  if (lookup.kind === "unknown") throw new Error(`Nenhum achado "${options.id}" no PR #${pr.number}. ${SEE_IDS}`);
  if (lookup.kind === "ambiguous") {
    const ids = lookup.threads.map((thread) => `${findingShortId(thread.id)} (${thread.id})`).join(", ");
    throw new Error(`O id "${options.id}" é ambíguo no PR #${pr.number}: ${ids}. Use o id completo da thread.`);
  }

  let decision = options.decision;
  let shaWarning: string | null = null;
  if (decision.kind === "fixed") {
    const commit = matchPrCommit(decision.sha, pr.commitShas);
    if (!commit) {
      throw new Error(
        `O commit ${decision.sha} não está no PR #${pr.number}. Se ainda não foi enviado, rode \`git push\` e tente de novo.`,
      );
    }
    decision = { kind: "fixed", sha: decision.sha.toLowerCase() };
    if (deps.viewerLogin) shaWarning = shaReplyWarning(await deps.viewerLogin(), pr, commit);
  }

  const { thread } = lookup;
  const body = replyBody(decision, options.message);
  const findingId = findingShortId(thread.id);
  const warnings = replyWarnings(await statusOf(pr, repo, thread.id, deps.cache));
  const warning = warnings.join(" ");
  if (shaWarning) deps.log(shaWarning);
  if (options.dryRun) {
    if (warning) deps.log(options.force ? warning : `${warning} Sem --force, o reply não seria publicado.`);
    deps.log(`[dry-run] Responderia ao achado ${findingId} (${thread.path}) do PR #${pr.number}:`);
    return { threadId: thread.id, findingId, body, url: null, warnings };
  }
  if (warning && !options.force) throw new Error(`${warning} Para responder mesmo assim, use --force.`);
  if (warning) deps.log(`${warning} Respondendo mesmo assim (--force).`);
  const url = await replyToThread(deps.graphql, thread.id, body);
  return { threadId: thread.id, findingId, body, url, warnings };
}

const HELP = `apontiq reply: registra a decisão sobre um achado na thread do PR

Responde na thread, com a sua conta, de um jeito que o status reconhece:
com --sha o achado vira corrigido, com --refuse vira recusado. Nunca
resolve a thread. O SHA só fecha o achado quando a sua conta é a autora
do PR ou do commit citado; se não for, o comando avisa antes de responder.

  apontiq reply <id> --sha <sha>
  apontiq reply <id> --refuse "<motivo>"

  <id>                 id que o status mostra (a-f750f21; aceita também sem o a-),
                       ou o id completo da thread
  --sha <sha>          commit do PR que corrige o achado (7 a 40 caracteres)
  --refuse <motivo>    por que você não vai aplicar
  --message <texto>    texto extra depois da frase padrão
  --pr <n>             número do PR (padrão: PR aberto da branch atual)
  --repo <dono/nome>   repositório (padrão: remote origin do diretório atual)
  --force              responde mesmo numa thread que já está corrigida, recusada,
                       resolvida ou desatualizada (sem --force, o comando avisa e para)
  --dry-run            mostra a resposta, o alvo e o aviso, sem publicar
`;

export const replyCommand: Command = {
  name: "reply",
  summary: "registra a decisão (SHA ou recusa) na thread de um achado",
  help: HELP,
  async run(args, context) {
    const { values, positionals } = parseArgs({
      args,
      allowPositionals: true,
      options: {
        sha: { type: "string" },
        refuse: { type: "string" },
        message: { type: "string" },
        pr: { type: "string" },
        repo: { type: "string" },
        "dry-run": { type: "boolean", default: false },
        force: { type: "boolean", default: false },
      },
    });
    if (positionals.length !== 1) throw new Error(`Passe o id do achado. ${SEE_IDS}`);
    if ((values.sha === undefined) === (values.refuse === undefined)) {
      throw new Error("Passe exatamente um entre --sha <sha> e --refuse <motivo>.");
    }
    if (values.refuse !== undefined && !values.refuse.trim()) throw new Error("--refuse precisa de um motivo.");
    const decision: Decision =
      values.sha !== undefined ? { kind: "fixed", sha: values.sha.trim() } : { kind: "refused", reason: values.refuse!.trim() };

    const repo = await resolveRepo(values.repo, context);
    const number = await resolvePullRequestNumber(values.pr, repo, context, "Passe --pr <número>.");
    const graphql = await context.graphql();
    const result = await runReply(
      { repo, number, id: positionals[0]!, decision, message: values.message, dryRun: values["dry-run"], force: values.force },
      { graphql, log: context.log, cache: createCache(cacheDir(repo, context.env)), viewerLogin: () => fetchViewerLogin(graphql) },
    );
    context.stdout(result.url ? `${result.url}\n` : `${result.body}\n`);
  },
};

import { parseArgs } from "node:util";
import { findingShortId } from "../domain/finding.ts";
import { findThread, matchPrCommit, replyBody, type Decision } from "../domain/reply.ts";
import type { RepoRef } from "../domain/types.ts";
import type { GraphQL } from "../github/graphql.ts";
import { fetchPullRequest } from "../github/pull-requests.ts";
import { formatRepo } from "../github/repo.ts";
import { replyToThread } from "../github/reply.ts";
import { resolvePullRequestNumber, resolveRepo, type Command } from "./command.ts";

export interface ReplyOptions {
  repo: RepoRef;
  number: number;
  id: string;
  decision: Decision;
  message?: string;
  dryRun: boolean;
}

export interface ReplyDeps {
  graphql: GraphQL;
  log: (message: string) => void;
}

export interface ReplyResult {
  threadId: string;
  findingId: string;
  body: string;
  /** null on `--dry-run`. */
  url: string | null;
}

const SEE_IDS = "Veja os ids com `apontiq status`.";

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
  if (decision.kind === "fixed") {
    const commit = matchPrCommit(decision.sha, pr.commitShas);
    if (!commit) {
      throw new Error(
        `O commit ${decision.sha} não está no PR #${pr.number}. Se ainda não foi enviado, rode \`git push\` e tente de novo.`,
      );
    }
    decision = { kind: "fixed", sha: decision.sha.toLowerCase() };
  }

  const { thread } = lookup;
  const body = replyBody(decision, options.message);
  const findingId = findingShortId(thread.id);
  if (options.dryRun) {
    deps.log(`[dry-run] Responderia ao achado ${findingId} (${thread.path}) do PR #${pr.number}:`);
    return { threadId: thread.id, findingId, body, url: null };
  }
  const url = await replyToThread(deps.graphql, thread.id, body);
  return { threadId: thread.id, findingId, body, url };
}

const HELP = `apontiq reply: registra a decisão sobre um achado na thread do PR

Responde na thread, com a sua conta, de um jeito que o status reconhece:
com --sha o achado vira corrigido, com --refuse vira recusado. Nunca
resolve a thread.

  apontiq reply <id> --sha <sha>
  apontiq reply <id> --refuse "<motivo>"

  <id>                 id de 7 caracteres que o status mostra, ou o id completo da thread
  --sha <sha>          commit do PR que corrige o achado (7 a 40 caracteres)
  --refuse <motivo>    por que você não vai aplicar
  --message <texto>    texto extra depois da frase padrão
  --pr <n>             número do PR (padrão: PR aberto da branch atual)
  --repo <dono/nome>   repositório (padrão: remote origin do diretório atual)
  --dry-run            mostra a resposta e o alvo sem publicar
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
    const result = await runReply(
      { repo, number, id: positionals[0]!, decision, message: values.message, dryRun: values["dry-run"] },
      { graphql: await context.graphql(), log: context.log },
    );
    context.stdout(result.url ? `${result.url}\n` : `${result.body}\n`);
  },
};

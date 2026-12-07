import type { PredictedTheme, PreflightBrief } from "../domain/preflight.ts";
import { percent } from "./markdown.ts";

function day(iso: string): string {
  return new Date(iso).toLocaleDateString("pt-BR", { timeZone: "UTC" });
}

function times(lift: number): string {
  return `${lift.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}×`;
}

function code(values: readonly string[]): string {
  return values.map((value) => `\`${value}\``).join(", ");
}

function prediction(item: PredictedTheme, index: number): string[] {
  const out = [`## ${index + 1}. \`${item.theme}\` em \`${item.prefix}\`${item.grave ? " (tema grave)" : ""}`, ""];
  out.push(
    `- **Probabilidade histórica:** ${percent(item.threads, item.prefixThreads)} das threads em \`${item.prefix}\` (${item.threads} de ${item.prefixThreads}), ${times(item.lift)} a média do repositório.`,
    `- **O que verificar:** ${item.description}.`,
    `- **Arquivos do diff:** ${code(item.files)}`,
  );
  if (item.rules.length > 0) {
    out.push("- **Regras do time:**", ...item.rules.map((rule) => `  - ${rule}`));
  }
  if (item.examples.length > 0) {
    out.push("- **Comentários passados nesse caminho:**", ...item.examples.flatMap((example) => ["", `  > ${example}`]));
  }
  out.push("");
  return out;
}

function nothingPredicted(brief: PreflightBrief): string {
  if (brief.files.length === 0) return `O diff contra \`${brief.base}\` está vazio: não há review previsto.`;
  if (brief.history.classified === 0) {
    return "O cache do scan não tem threads classificadas nesta janela, então não há como prever temas. Rode `apontiq scan` sem `--no-classify`, ou aumente `--window`.";
  }
  return `Nenhum tema passa do corte (lift ≥ ${brief.cut.minLift} e pelo menos ${brief.cut.minSupport} threads) para os caminhos deste diff. Não há review previsto: siga o fluxo normal.`;
}

/** The Brief in markdown, written to the dev's agent (Claude Code, Codex) before it opens the PR. */
export function renderBrief(brief: PreflightBrief): string {
  const out: string[] = [];
  const branch = brief.branch ?? brief.headSha.slice(0, 7);
  out.push(`# Review previsto: ${branch}`, "");
  out.push(
    `Brief do Apontiq para o agente que vai abrir o PR de \`${branch}\` em ${brief.repo} (base \`${brief.base}\`, ${brief.files.length} arquivo(s) no diff).`,
    "",
  );
  out.push(
    `Histórico usado: ${brief.history.pullRequests} PRs mergeados desde ${day(brief.since)}, ${brief.history.classified} threads classificadas.`,
    "",
  );

  if (brief.predictions.length === 0) {
    out.push(nothingPredicted(brief), "");
    return out.join("\n");
  }

  out.push(
    "Os caminhos que este diff toca costumam receber os temas de review abaixo. Antes de abrir o PR, verifique cada um no diff e corrija o que encontrar. Um tema previsto não é um defeito confirmado: se ele não se aplica a este diff, siga em frente sem mudar nada.",
    "",
  );
  brief.predictions.forEach((item, index) => out.push(...prediction(item, index)));
  return out.join("\n");
}

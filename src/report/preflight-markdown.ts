import type { PreflightMeasure, ThemeSample } from "../domain/preflight-measure.ts";
import { percent, plural } from "./markdown.ts";

const MAX_PR_LINKS = 15;

function sample(value: ThemeSample): string {
  return `${value.appeared} de ${plural(value.prs, "PR", "PRs")} (${percent(value.appeared, value.prs)})`;
}

/** The "Preflight" section of the diagnóstico; a single line while the repository has no run. */
export function renderPreflight(measure: PreflightMeasure, counts: { threads: number; classified: number }): string {
  if (measure.runs === 0) {
    return "_Preflight: nenhuma execução do `apontiq preflight` registrada para este repositório; rode-o antes de abrir os PRs para medir aqui se os temas previstos ainda caem no review._\n";
  }

  const out: string[] = ["## Preflight", ""];
  const { withPreflight } = measure;
  if (withPreflight.length === 0) {
    out.push(
      `${measure.runs} execuções registradas, mas nenhum PR mergeado da janela passou por preflight (o casamento é pela branch de origem ou por um commit do PR, com a execução antes do merge).`,
      "",
    );
    return out.join("\n");
  }

  const links = withPreflight.slice(0, MAX_PR_LINKS).map((pr) => `[#${pr.number}](${pr.url})`).join(", ");
  const more = withPreflight.length > MAX_PR_LINKS ? ` e mais ${withPreflight.length - MAX_PR_LINKS}` : "";
  out.push(`${withPreflight.length} de ${plural(measure.pullRequests, "PR mergeado", "PRs mergeados")} passaram por preflight: ${links}${more}.`, "");

  if (counts.threads > 0 && counts.classified === 0) {
    out.push("_Sem classificação: rode sem `--no-classify` para comparar os temas previstos com os recebidos._", "");
    return out.join("\n");
  }

  out.push(
    `**Previstos que caíram:** ${measure.hits} de ${measure.predicted} temas previstos (${percent(measure.hits, measure.predicted)}) apareceram no review mesmo assim.`,
    "",
  );

  if (measure.themes.length > 0) {
    out.push("Por tema previsto: em quantos PRs ele ainda apareceu nos caminhos previstos, com preflight e sem.", "");
    out.push("| Tema | Caminhos | Com preflight | Sem preflight (linha de base) | |", "|---|---|---|---|---|");
    for (const theme of measure.themes) {
      const prefixes = theme.prefixes.map((prefix) => `\`${prefix}\``).join(", ");
      const note = theme.enoughData ? "" : "poucos dados";
      out.push(`| ${theme.theme} | ${prefixes} | ${sample(theme.withPreflight)} | ${sample(theme.baseline)} | ${note} |`);
    }
    out.push("");
    out.push(
      `_Linha de base: PRs sem preflight com threads classificadas nos mesmos caminhos. O scan não lê os arquivos dos PRs, então quem tocou o caminho sem receber thread fica de fora. Com menos de ${measure.minSample} PRs de algum lado, a diferença ainda não diz nada._`,
      "",
    );
  }

  if (withPreflight.length < measure.minSample) {
    out.push(`_Ainda são poucos PRs com preflight (${withPreflight.length}) para concluir algo._`, "");
  }
  return out.join("\n");
}

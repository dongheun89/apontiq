import { CLOSURES, type Closure, type ReviewerKind } from "../domain/types.ts";
import type { ClosureCounts, ScanReport } from "./aggregate.ts";

const CLOSURE_LABEL: Record<Closure, string> = {
  corrigido: "Corrigido",
  recusado: "Recusado",
  resolvido_sem_registro: "Resolvido sem registro",
  alterado_sem_registro: "Alterado sem registro",
  ignorado: "Ignorado",
};

const KIND_LABEL: Record<ReviewerKind, string> = {
  bot: "Bot",
  peer: "Colega",
  self: "Autor do PR (self-review)",
};

const MAX_THEMES = 20;
const MAX_PRIORS = 25;
const MAX_PR_LINKS = 15;

export function percent(part: number, total: number): string {
  if (total === 0) return "—";
  const value = (100 * part) / total;
  return `${value.toLocaleString("pt-BR", { maximumFractionDigits: value < 10 ? 1 : 0 })}%`;
}

function day(iso: string): string {
  return new Date(iso).toLocaleDateString("pt-BR", { timeZone: "UTC" });
}

function closureRow(label: string, counts: ClosureCounts): string {
  const cells = CLOSURES.map((closure) => percent(counts[closure], counts.total));
  return `| ${label} | ${counts.total} | ${cells.join(" | ")} |`;
}

export function renderMarkdown(report: ScanReport): string {
  const out: string[] = [];
  out.push(`# Diagnóstico de review: ${report.repo}`, "");
  out.push(`PRs mergeados criados de ${day(report.since)} a ${day(report.until)}.`, "");
  out.push("| | |", "|---|---|");
  out.push(`| PRs | ${report.pullRequests} (${report.pullRequestsWithThreads} com threads de review) |`);
  out.push(`| Threads | ${report.threads} |`);
  const classifiers = report.classifiers.length > 0 ? `, com ${report.classifiers.join(", ")}` : "";
  out.push(`| Classificadas | ${report.classified}${classifiers} |`, "");

  out.push("## Fechamento", "");
  out.push("Estado de cada achado no merge. **Ignorado**: nenhuma resposta com decisão, thread não resolvida e código intocado.", "");
  out.push(`| Revisor | Threads | ${CLOSURES.map((closure) => CLOSURE_LABEL[closure]).join(" | ")} |`);
  out.push(`|---|---|${CLOSURES.map(() => "---").join("|")}|`);
  for (const kind of ["bot", "peer", "self"] as const) {
    if (report.closureByKind[kind].total > 0) out.push(closureRow(KIND_LABEL[kind], report.closureByKind[kind]));
  }
  out.push(closureRow("**Total**", report.closure), "");
  if (report.classified < report.threads) {
    out.push(`_${report.threads - report.classified} threads sem classificação: nas que têm resposta sem SHA, o estado vem só das flags resolvida/desatualizada._`, "");
  }

  if (report.classified === 0) {
    out.push("_Sem classificação: rode sem `--no-classify` para ver temas e o review previsto por caminho._", "");
    return out.join("\n");
  }

  const { graveIgnored } = report;
  if (graveIgnored.graveThreads > 0) {
    const links = graveIgnored.prs.slice(0, MAX_PR_LINKS).map((pr) => `[#${pr.number}](${pr.url})`).join(", ");
    const more = graveIgnored.prs.length > MAX_PR_LINKS ? ` e mais ${graveIgnored.prs.length - MAX_PR_LINKS}` : "";
    out.push(
      `**Achados graves ignorados:** ${graveIgnored.threads} de ${graveIgnored.graveThreads} (${percent(graveIgnored.threads, graveIgnored.graveThreads)})` +
        (graveIgnored.prs.length > 0 ? `, em ${graveIgnored.prs.length} PRs: ${links}${more}.` : "."),
      "",
    );
  }

  out.push("## Temas", "");
  out.push("| Tema | Threads | % | Ignoradas | PRs |", "|---|---|---|---|---|");
  for (const theme of report.themes.slice(0, MAX_THEMES)) {
    const name = theme.grave ? `${theme.theme} (grave)` : theme.theme;
    out.push(`| ${name} | ${theme.threads} | ${percent(theme.share, 1)} | ${theme.ignored} | ${theme.prs} |`);
  }
  out.push("");
  if (report.newLabels.length > 0) {
    out.push(`Rótulos novos sugeridos: ${report.newLabels.slice(0, 15).map((entry) => `\`${entry.label}\` (${entry.threads})`).join(", ")}.`, "");
  }

  out.push("## Review previsto por caminho", "");
  if (report.pathPriors.length === 0) {
    out.push("_Nenhum caminho com volume suficiente: precisa de pelo menos 10 threads no caminho e 3 do mesmo tema._", "");
    return out.join("\n");
  }
  out.push("Temas que aparecem pelo menos 2× mais num caminho do que no repositório todo.", "");
  out.push("| Caminho | Threads no caminho | Tema | % no caminho | Lift |", "|---|---|---|---|---|");
  for (const prior of report.pathPriors.slice(0, MAX_PRIORS)) {
    const lift = prior.lift.toLocaleString("pt-BR", { maximumFractionDigits: 1 });
    out.push(`| \`${prior.prefix}\` | ${prior.prefixThreads} | ${prior.theme} | ${percent(prior.share, 1)} | ${lift}× |`);
  }
  out.push("");
  return out.join("\n");
}

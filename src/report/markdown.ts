import { CLOSURES, type Closure, type ReviewerKind } from "../domain/types.ts";
import type { ClosureCounts, ScanReport } from "./aggregate.ts";
import { renderPreflight } from "./preflight-markdown.ts";
import type { TeamRulesSection } from "./team-rules.ts";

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
const MAX_RULES = 20;
const MAX_RULE_CHARS = 140;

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

const SCORECARD_GROUP_LABEL: Record<ReviewerKind, string> = {
  bot: "Bot",
  peer: "Colegas",
  self: "Autor do PR (self-review)",
};

function scorecardLines(report: ScanReport): string[] {
  const withThemes = report.classified > 0;
  const out = ["## Placar dos revisores", ""];
  out.push(
    "Quanto cada revisor é ouvido. Cada bot tem uma linha, pelo login; as pessoas ficam em dois grupos, colegas e autor do PR, sem nome. " +
      "Respostas de bots, do próprio revisor ou de outro, não contam como resposta de ninguém, por isso as fatias de um bot podem diferir da linha Bot do Fechamento.",
    "",
  );
  out.push(
    "**Resolvido, linha alterada**: thread resolvida e com a linha já mudada, provável correção. **Resolvido, sem mudança**: resolvida com a linha intacta, provável dispensa. " +
      "**Mudou o código** soma corrigido, resolvido com a linha alterada e alterado sem registro: é um sinal, não prova, porque a linha pode ter mudado por outro motivo." +
      (withThemes ? " **Tema grave**: fatia dos achados classificados que caiu em tema grave. **Graves ignorados**: fatia dos graves que chegou ao merge sem decisão." : ""),
    "",
  );
  const headers = ["Revisor", "Achados", "PRs", "Corrigido", "Recusado", "Resolvido, linha alterada", "Resolvido, sem mudança", "Alterado sem registro", "Ignorado", "Mudou o código"];
  if (withThemes) headers.push("Tema grave", "Graves ignorados");
  out.push(`| ${headers.join(" | ")} |`, `|${headers.map(() => "---").join("|")}|`);
  for (const score of report.reviewerScorecard) {
    const { closure, findings } = score;
    const shares = [closure.corrigido, closure.recusado, score.resolvedChangedLine, score.resolvedUnchanged, closure.alterado_sem_registro, closure.ignorado, score.changedCode];
    const cells = [score.reviewer === null ? SCORECARD_GROUP_LABEL[score.kind] : `\`${score.reviewer}\``, String(findings), String(score.prs), ...shares.map((count) => percent(count, findings))];
    if (withThemes) cells.push(percent(score.grave, score.classified), percent(score.graveIgnored, score.grave));
    out.push(`| ${cells.join(" | ")} |`);
  }
  out.push("");
  if (!withThemes) out.push("_A fatia em tema grave e a de graves ignorados dependem do classificador._", "");
  return out;
}

function scanSections(report: ScanReport): string[] {
  const out: string[] = [];
  out.push(`# Diagnóstico de review: ${report.repo}`, "");
  out.push(`PRs mergeados criados de ${day(report.since)} a ${day(report.until)}.`, "");
  out.push("| | |", "|---|---|");
  out.push(`| PRs | ${report.pullRequests} (${report.pullRequestsWithThreads} com threads de review) |`);
  out.push(`| Threads | ${report.threads} |`);
  const classifiers = report.classifiers.length > 0 ? `, com ${report.classifiers.join(", ")}` : "";
  out.push(`| Classificadas | ${report.classified}${classifiers} |`, "");
  if (report.truncatedPullRequests > 0) {
    out.push(
      `_${plural(report.truncatedPullRequests, "PR tinha", "PRs tinham")} mais threads, comentários ou commits do que o scan lê ` +
        "(100 threads, 20 comentários por thread e os 100 últimos commits por PR): os números desses PRs podem estar incompletos. " +
        "Para um PR só, `apontiq status` lê tudo._",
      "",
    );
  }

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

  if (report.threads === 0) {
    out.push("_Nenhuma thread de review nos PRs desta janela: não há temas para mostrar. Aumente `--since` ou `--max-prs`._", "");
    return out;
  }

  const { graveIgnored } = report;
  if (graveIgnored.graveThreads > 0) {
    const links = graveIgnored.prs.slice(0, MAX_PR_LINKS).map((pr) => `[#${pr.number}](${pr.url})`).join(", ");
    const more = graveIgnored.prs.length > MAX_PR_LINKS ? ` e mais ${graveIgnored.prs.length - MAX_PR_LINKS}` : "";
    out.push(
      `**Achados graves ignorados:** ${graveIgnored.threads} de ${graveIgnored.graveThreads} (${percent(graveIgnored.threads, graveIgnored.graveThreads)})` +
        (graveIgnored.prs.length > 0 ? `, em ${plural(graveIgnored.prs.length, "PR", "PRs")}: ${links}${more}.` : "."),
      "",
    );
  }

  out.push(...scorecardLines(report));

  if (report.classified === 0) {
    out.push("_Sem classificação: rode sem `--no-classify` para ver temas e o review previsto por caminho._", "");
    return out;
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
    return out;
  }
  out.push("Temas que aparecem pelo menos 2× mais num caminho do que no repositório todo.", "");
  out.push("| Caminho | Threads no caminho | Tema | % no caminho | Lift |", "|---|---|---|---|---|");
  for (const prior of report.pathPriors.slice(0, MAX_PRIORS)) {
    const lift = prior.lift.toLocaleString("pt-BR", { maximumFractionDigits: 1 });
    out.push(`| \`${prior.prefix}\` | ${prior.prefixThreads} | ${prior.theme} | ${percent(prior.share, 1)} | ${lift}× |`);
  }
  out.push("");
  return out;
}

function quoteRule(text: string): string {
  return text.length > MAX_RULE_CHARS ? `${text.slice(0, MAX_RULE_CHARS).trimEnd()}…` : text;
}

/** "1 PR", "2 PRs": the count with the right form. */
export function plural(count: number, singular: string, pluralForm: string): string {
  return `${count} ${count === 1 ? singular : pluralForm}`;
}

function teamRulesLines(section: TeamRulesSection): string[] {
  const out = ["## Regras do time", ""];
  if (!section.available) {
    out.push(`_${section.reason}_`, "");
    return out;
  }
  const { rules } = section;
  if (rules.length === 0) {
    out.push("_Nenhuma regra encontrada no histórico do CLAUDE.md, do AGENTS.md ou das skills (`.claude/skills/**/SKILL.md`)._", "");
    return out;
  }

  const removed = rules.filter((rule) => rule.removedAt !== null).length;
  const measurable = rules.filter((rule) => rule.effect !== null);
  const unclassified = section.unclassifiedInWindow;
  const removedText = removed > 0 ? ` (${removed} ${removed === 1 ? "removida" : "removidas"} depois)` : "";
  out.push(
    `Regras adicionadas ao CLAUDE.md, ao AGENTS.md e às skills, lidas do histórico git: ${plural(rules.length, "regra", "regras")}${removedText}, ` +
      `${measurable.length} ${measurable.length === 1 ? "ligada" : "ligadas"} a um tema.` +
      (unclassified > 0 ? ` ${plural(unclassified, "regra em vigor na janela sem tema", "regras em vigor na janela sem tema")}: rode sem \`--no-classify\`.` : ""),
    "",
  );
  if (section.deletedFiles.length > 0) {
    for (const deleted of section.deletedFiles) out.push(`- ${deleted.file} removido em ${day(deleted.removedAt)}: ${plural(deleted.rules, "regra", "regras")}`);
    out.push("");
  }
  out.push(
    `Para cada regra, a fatia do tema entre as threads classificadas nos ${section.windowDays} dias antes e depois da data em que ela entrou. ` +
      `As duas janelas têm o mesmo tamanho e ficam dentro do período do scan. Só aparecem regras com pelo menos ${section.minThreads} threads classificadas em cada janela. ` +
      "A diferença não prova que a regra causou a mudança.",
    "",
  );

  const shown = measurable.filter((rule) => rule.effect!.enoughData);
  if (shown.length === 0) {
    out.push(`_Nenhuma regra com dados suficientes: cada janela precisa de pelo menos ${section.minThreads} threads classificadas. Aumente o período com \`--since\`._`, "");
    return out;
  }
  for (const rule of shown.slice(0, MAX_RULES)) {
    const { before, after, windowDays } = rule.effect!;
    const removedNote = rule.removedAt ? `, removida em ${day(rule.removedAt)}` : "";
    out.push(
      `- A regra "${quoteRule(rule.text)}" entrou em ${day(rule.addedAt)} (${rule.file}, ${rule.sha}${removedNote}); ` +
        `o tema ${rule.theme} passou de ${percent(before.share, 1)} (${before.themeThreads} de ${before.threads} threads) ` +
        `para ${percent(after.share, 1)} (${after.themeThreads} de ${after.threads}), em ${windowDays} dias antes e depois.`,
    );
  }
  if (shown.length > MAX_RULES) out.push(`- e mais ${shown.length - MAX_RULES} (veja \`--json\`).`);
  out.push("");
  const left = measurable.length - shown.length;
  if (left > 0) {
    out.push(`_${left} ${left === 1 ? "regra ligada a tema ficou" : "regras ligadas a temas ficaram"} de fora por falta de threads nas janelas (lista completa em \`--json\`)._`, "");
  }
  return out;
}

export function renderMarkdown(report: ScanReport): string {
  const out = scanSections(report);
  if (report.teamRules) out.push(...teamRulesLines(report.teamRules));
  out.push(renderPreflight(report.preflight, report));
  return out.join("\n");
}

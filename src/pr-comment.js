import { DEFAULT_LOCALE, normalizeLocale, t } from "./i18n.js";

const SEVERITY_LABELS = {
  critical: "critical",
  high: "high",
  medium: "medium",
  low: "low",
  info: "info",
};

const SEVERITY_RANK = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3,
  info: 4,
};

function compactText(text, max = 220) {
  const s = String(text || "").replace(/\s+/g, " ").trim();
  if (s.length <= max) return s;
  return `${s.slice(0, max - 1).trim()}...`;
}

function findingLocation(finding) {
  if (!finding.file) return "";
  const lines = finding.lines?.length ? `:${finding.lines.join("-")}` : "";
  return `${finding.file}${lines}`;
}

function findingSummaryLine(finding, index) {
  const sev = SEVERITY_LABELS[finding.severity] || finding.severity || "info";
  const category = finding.category ? ` · ${finding.category}` : "";
  const loc = findingLocation(finding);
  const where = loc ? ` (${loc})` : "";
  return `${index}. **[${sev}${category}] ${finding.title}**${where}`;
}

function countFindings(findings) {
  const counts = new Map();
  for (const f of findings) counts.set(f.severity, (counts.get(f.severity) || 0) + 1);
  return Object.keys(SEVERITY_RANK)
    .filter((sev) => counts.has(sev))
    .map((sev) => `${sev}: ${counts.get(sev)}`)
    .join(" · ");
}

function productName(options = {}) {
  return options.productName || "Apontiq";
}

function localeFromOptions(options = {}) {
  return normalizeLocale(options.locale || DEFAULT_LOCALE);
}

function structuredComment(review, reviewUrl, options = {}) {
  const locale = localeFromOptions(options);
  const product = productName(options);
  const data = review.data || {};
  const findings = [...(data.findings || [])].sort(
    (a, b) => (SEVERITY_RANK[a.severity] ?? 99) - (SEVERITY_RANK[b.severity] ?? 99)
  );
  const lines = [`## ${t(locale, "pr.title", { product, title: data.title || review.title })}`];
  const meta = [
    data.verdict ? `${t(locale, "pr.verdict")}: **${t(locale, `verdict.${data.verdict}`)}**` : "",
    data.repo ? `${t(locale, "pr.repo")}: \`${data.repo}\`` : "",
    data.pr ? `${t(locale, "pr.pr")}: #${data.pr}` : "",
  ].filter(Boolean);
  if (meta.length) lines.push("", meta.join(" · "));
  if (data.summary) lines.push("", `**${t(locale, "pr.summary")}:** ${compactText(data.summary)}`);
  if (findings.length) {
    lines.push("", `**${t(locale, "pr.findings")}:** ${countFindings(findings)}`);
    lines.push("", `**${t(locale, "pr.topFindings")}:**`);
    findings.slice(0, 5).forEach((f, i) => lines.push(findingSummaryLine(f, i + 1)));
    if (findings.length > 5) lines.push(t(locale, "pr.moreFindings", { count: findings.length - 5 }));
  }
  lines.push("", `${t(locale, "pr.fullReview")}: ${reviewUrl}`);
  return `${lines.join("\n")}\n`;
}

function htmlComment(review, reviewUrl, options = {}) {
  const locale = localeFromOptions(options);
  const product = productName(options);
  const lines = [`## ${t(locale, "pr.title", { product, title: review.title })}`];
  if (review.subtitle) lines.push("", compactText(review.subtitle));
  lines.push("", `${t(locale, "pr.fullReview")}: ${reviewUrl}`);
  return `${lines.join("\n")}\n`;
}

export function buildPrComment(review, reviewUrl, options = {}) {
  if (review.format === "structured" && review.data) return structuredComment(review, reviewUrl, options);
  return htmlComment(review, reviewUrl, options);
}

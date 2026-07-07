import { FINDING_STATUSES, normalizeFindingStatus } from "../finding-status.js";

export const FINDING_SEVERITIES = ["critical", "high", "medium", "low", "info"];

const SEVERITY_RANK = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3,
  info: 4,
};

export function findingId(finding, index) {
  const slug = String(finding.title || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `finding-${index + 1}${slug ? `-${slug}` : ""}`;
}

export function sortedFindings(data) {
  return [...(data.findings || [])].sort(
    (a, b) => (SEVERITY_RANK[a.severity] ?? 9) - (SEVERITY_RANK[b.severity] ?? 9)
  );
}

export function reviewFindingIds(data) {
  return sortedFindings(data).map((finding, index) => findingId(finding, index));
}

function emptyCounts(keys) {
  return Object.fromEntries(keys.map((key) => [key, 0]));
}

function facetValue(value) {
  return String(value || "").trim();
}

function sortedFacetCounts(counts) {
  return [...counts.entries()]
    .map(([value, count]) => ({ value, count }))
    .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value, "pt-BR", { sensitivity: "base" }));
}

export function reviewFindingAggregates(data, findingStates = {}) {
  const findings = sortedFindings(data);
  const bySeverity = emptyCounts(FINDING_SEVERITIES);
  const byStatus = emptyCounts(FINDING_STATUSES);
  const categoryCounts = new Map();
  const fileCounts = new Map();

  for (const [index, finding] of findings.entries()) {
    const severity = FINDING_SEVERITIES.includes(finding.severity) ? finding.severity : "info";
    const id = findingId(finding, index);
    const status = normalizeFindingStatus(findingStates[id]) || "open";
    const category = facetValue(finding.category);
    const file = facetValue(finding.file);

    bySeverity[severity] += 1;
    byStatus[status] += 1;
    if (category) categoryCounts.set(category, (categoryCounts.get(category) || 0) + 1);
    if (file) fileCounts.set(file, (fileCounts.get(file) || 0) + 1);
  }

  return {
    total: findings.length,
    bySeverity,
    byStatus,
    byCategory: sortedFacetCounts(categoryCounts),
    byFile: sortedFacetCounts(fileCounts),
  };
}

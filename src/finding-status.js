export const FINDING_STATUSES = ["open", "resolved", "ignored", "discussing"];

export const FINDING_STATUS_LABELS = {
  open: "Aberto",
  resolved: "Resolvido",
  ignored: "Ignorado",
  discussing: "Em discussão",
};

export function normalizeFindingStatus(status) {
  const s = String(status || "").trim();
  return FINDING_STATUSES.includes(s) ? s : "";
}

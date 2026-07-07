export const DEFAULT_LOCALE = "pt-BR";
export const SUPPORTED_LOCALES = ["pt-BR", "en"];

const MESSAGES = {
  "pt-BR": {
    "email.invitation.subject": "Você recebeu um convite no {product}",
    "email.invitation.greeting": "Olá{email}.",
    "email.invitation.access": "Você recebeu acesso a reviews no {product}.",
    "email.invitation.openLink": "Abra o link abaixo para entrar: {url}",
    "email.invitation.oneTime": "O link é de uso único e não concede acesso a reviews fora das suas atribuições.",
    "email.invitation.expires": "Ele expira em {expires}.",
    "email.invitation.cta": "Abrir {product}",
    "email.notConfigured": "Envio de email não configurado (defina EMAIL_PROVIDER_URL no .env).",
    "pr.title": "{product}: {title}",
    "pr.verdict": "Veredito",
    "pr.repo": "Repo",
    "pr.pr": "PR",
    "pr.summary": "Resumo",
    "pr.findings": "Achados",
    "pr.topFindings": "Principais pontos",
    "pr.moreFindings": "...e mais {count} achado(s) no review completo.",
    "pr.fullReview": "Review completo",
    "verdict.approve": "Aprovado",
    "verdict.comment": "Comentários",
    "verdict.request_changes": "Requer mudanças",
  },
  en: {
    "email.invitation.subject": "You received an invitation to {product}",
    "email.invitation.greeting": "Hello{email}.",
    "email.invitation.access": "You received access to reviews in {product}.",
    "email.invitation.openLink": "Open the link below to sign in: {url}",
    "email.invitation.oneTime": "The link is one-time use and does not grant access to reviews outside your assignments.",
    "email.invitation.expires": "It expires on {expires}.",
    "email.invitation.cta": "Open {product}",
    "email.notConfigured": "Email delivery is not configured (set EMAIL_PROVIDER_URL in .env).",
    "pr.title": "{product}: {title}",
    "pr.verdict": "Verdict",
    "pr.repo": "Repo",
    "pr.pr": "PR",
    "pr.summary": "Summary",
    "pr.findings": "Findings",
    "pr.topFindings": "Top findings",
    "pr.moreFindings": "...and {count} more finding(s) in the full review.",
    "pr.fullReview": "Full review",
    "verdict.approve": "Approved",
    "verdict.comment": "Comments",
    "verdict.request_changes": "Request changes",
  },
};

export function normalizeLocale(locale) {
  const raw = String(locale || "").trim().replace("_", "-");
  if (!raw) return DEFAULT_LOCALE;
  const lower = raw.toLowerCase();
  if (lower === "pt" || lower === "pt-br") return "pt-BR";
  if (lower === "en" || lower.startsWith("en-")) return "en";
  return DEFAULT_LOCALE;
}

export function t(locale, key, vars = {}) {
  const normalized = normalizeLocale(locale);
  const template = MESSAGES[normalized]?.[key] || MESSAGES[DEFAULT_LOCALE][key] || key;
  return template.replace(/\{(\w+)\}/g, (_, name) => String(vars[name] ?? ""));
}

export function formatDateTime(value, locale) {
  if (!value) return "";
  try {
    return new Date(Number(value)).toLocaleString(normalizeLocale(locale), { dateStyle: "medium", timeStyle: "short" });
  } catch {
    return "";
  }
}

import { createMagicLinkForViewer } from "./magic-link-use-cases.js";
import { DEFAULT_LOCALE, formatDateTime, normalizeLocale, t } from "../i18n.js";

function escapeHtml(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  }[c]));
}

function productName(options = {}) {
  return options.productName || "Apontiq";
}

function localeFromOptions(options = {}) {
  return normalizeLocale(options.locale || DEFAULT_LOCALE);
}

export function buildMagicLinkInvitation({ viewer, magicUrl, expiresAt, subject, locale = DEFAULT_LOCALE, productName: productNameValue }) {
  const product = productName({ productName: productNameValue });
  const normalizedLocale = localeFromOptions({ locale });
  const expires = expiresAt ? formatDateTime(expiresAt, normalizedLocale) : "";
  const safeMagicUrl = escapeHtml(magicUrl);
  const text = [
    t(normalizedLocale, "email.invitation.greeting", { email: viewer?.email ? `, ${viewer.email}` : "" }),
    "",
    t(normalizedLocale, "email.invitation.access", { product }),
    t(normalizedLocale, "email.invitation.openLink", { url: magicUrl }),
    "",
    t(normalizedLocale, "email.invitation.oneTime"),
    expires ? t(normalizedLocale, "email.invitation.expires", { expires }) : "",
  ].filter(Boolean).join("\n");

  return {
    subject: subject || t(normalizedLocale, "email.invitation.subject", { product }),
    text,
    html: `<p>${escapeHtml(t(normalizedLocale, "email.invitation.access", { product }))}</p><p><a href="${safeMagicUrl}">${escapeHtml(t(normalizedLocale, "email.invitation.cta", { product }))}</a></p><p>${escapeHtml(t(normalizedLocale, "email.invitation.oneTime"))}</p>${expires ? `<p>${escapeHtml(t(normalizedLocale, "email.invitation.expires", { expires }))}</p>` : ""}`,
  };
}

export async function sendMagicLinkInvitation({ viewerId, actor, ports, magicUrlForToken, locale }) {
  const effectiveLocale = normalizeLocale(locale || ports.i18n?.locale?.() || DEFAULT_LOCALE);
  if (!ports.email.enabled()) {
    return { ok: false, reason: "email_not_configured", error: t(effectiveLocale, "email.notConfigured") };
  }

  const created = await createMagicLinkForViewer({ viewerId, actor, ports });
  if (!created.ok) return created;

  const magicUrl = magicUrlForToken(created.token);
  const message = buildMagicLinkInvitation({
    viewer: created.viewer,
    magicUrl,
    expiresAt: created.link.expiresAt,
    subject: ports.email.subject ? ports.email.subject() : "",
    locale: effectiveLocale,
  });

  try {
    const delivery = await ports.email.send({
      to: created.viewer.email,
      ...message,
      metadata: {
        kind: "viewer_magic_link",
        viewerId: created.viewer.id,
        magicLinkId: created.link.id,
        createdBy: actor?.id || "",
      },
    });
    return { ok: true, sent: true, viewer: created.viewer, token: created.token, link: created.link, magicUrl, delivery };
  } catch (e) {
    return {
      ok: false,
      reason: "email_send_failed",
      error: e.message,
      viewer: created.viewer,
      token: created.token,
      link: created.link,
      magicUrl,
    };
  }
}

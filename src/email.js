import { config } from "./config.js";

export class EmailDeliveryError extends Error {
  constructor(message) {
    super(message);
    this.name = "EmailDeliveryError";
  }
}

export function emailProviderEnabled() {
  return !!config.emailProviderUrl;
}

function emailProviderKind() {
  return config.emailProviderUrl.includes("resend.com") ? "resend" : "generic";
}

function metadataTags(metadata = {}) {
  return Object.entries(metadata).map(([name, value]) => ({
    name: String(name).replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 256),
    value: String(value ?? "").slice(0, 256),
  }));
}

export async function sendEmailViaProvider({ to, subject, text, html, from, metadata }) {
  if (!emailProviderEnabled()) {
    throw new EmailDeliveryError("Envio de email não configurado.");
  }

  const headers = { "Content-Type": "application/json" };
  if (config.emailProviderToken) headers.Authorization = `Bearer ${config.emailProviderToken}`;

  const payload = { to, subject, text, html };
  if (from || config.emailFrom) payload.from = from || config.emailFrom;
  if (metadata && emailProviderKind() === "resend") payload.tags = metadataTags(metadata);
  else if (metadata) payload.metadata = metadata;

  const response = await fetch(config.emailProviderUrl, {
    method: "POST",
    headers,
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    throw new EmailDeliveryError(`Provedor de email respondeu HTTP ${response.status}.`);
  }

  return { ok: true, statusCode: response.status };
}

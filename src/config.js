import { fileURLToPath } from "node:url";
import { normalizeLocale } from "./i18n.js";

const defaultDataFile = fileURLToPath(new URL("../data/db.json", import.meta.url));
const storeDriver = String(process.env.STORE_DRIVER || "json").trim().toLowerCase();

export const config = {
  port: Number(process.env.PORT || 4000),
  storeDriver: storeDriver === "postgres" ? "postgres" : "json",
  dataFile: process.env.DATA_FILE || defaultDataFile,
  databaseUrl: process.env.DATABASE_URL || "",
  databasePoolMax: Number(process.env.DATABASE_POOL_MAX || 5),
  databaseSsl: String(process.env.DATABASE_SSL || "").trim().toLowerCase(),
  adminEmail: process.env.ADMIN_EMAIL || "admin@local",
  adminPassword: process.env.ADMIN_PASSWORD || "",
  sessionSecretEnv: process.env.SESSION_SECRET || "",
  maxBodyBytes: Number(process.env.MAX_BODY_BYTES || 8 * 1024 * 1024),
  sessionMaxAge: 60 * 60 * 24 * 7, // 7 dias
  appLocale: normalizeLocale(process.env.APP_LOCALE || ""),
  magicLinkTtlMs: Number(process.env.MAGIC_LINK_TTL_MS || 7 * 24 * 60 * 60 * 1000),
  // Formatação por IA (opcional). Endpoint compatível com a API OpenAI.
  llmApiKey: process.env.LLM_API_KEY || "",
  llmBaseUrl: (process.env.LLM_BASE_URL || "https://integrate.api.nvidia.com/v1").replace(/\/$/, ""),
  llmModel: process.env.LLM_MODEL || "minimaxai/minimax-m3",
  llmTemperature: Number(process.env.LLM_TEMPERATURE ?? 0.2), // padrão; admin pode ajustar na tela
  llmMaxTokens: Number(process.env.LLM_MAX_TOKENS ?? 8192),
  // Convites por email (opcional). Envia POST JSON para um provedor/webhook externo.
  emailProviderUrl: (process.env.EMAIL_PROVIDER_URL || "").trim(),
  emailProviderToken: process.env.EMAIL_PROVIDER_TOKEN || "",
  emailFrom: process.env.EMAIL_FROM || "",
  emailSubject: process.env.EMAIL_SUBJECT || "",
};

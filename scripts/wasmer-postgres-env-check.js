import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

function isLocalHost(hostname) {
  return ["localhost", "127.0.0.1", "::1"].includes(String(hostname || "").toLowerCase());
}

function hasValue(env, key) {
  return String(env[key] || "").trim().length > 0;
}

function redactState(env, key) {
  return hasValue(env, key) ? "set" : "missing";
}

export function checkWasmerPostgresEnv(env = process.env) {
  const errors = [];
  const warnings = [];
  const storeDriver = String(env.STORE_DRIVER || "").trim().toLowerCase();
  const databaseUrl = String(env.DATABASE_URL || "").trim();
  const databaseSsl = String(env.DATABASE_SSL || "").trim().toLowerCase();

  if (storeDriver !== "postgres") {
    errors.push("STORE_DRIVER must be postgres.");
  }

  let parsedDatabaseUrl = null;
  if (!databaseUrl) {
    errors.push("DATABASE_URL is required.");
  } else {
    try {
      parsedDatabaseUrl = new URL(databaseUrl);
      if (!["postgres:", "postgresql:"].includes(parsedDatabaseUrl.protocol)) {
        errors.push("DATABASE_URL must use postgres:// or postgresql://.");
      }
      const sslmode = parsedDatabaseUrl.searchParams.get("sslmode");
      if (!isLocalHost(parsedDatabaseUrl.hostname) && sslmode !== "require" && databaseSsl !== "require") {
        errors.push("Remote DATABASE_URL must include sslmode=require or DATABASE_SSL=require.");
      }
    } catch {
      errors.push("DATABASE_URL is not a valid URL.");
    }
  }

  if (!hasValue(env, "SESSION_SECRET")) {
    errors.push("SESSION_SECRET is required for stable remote sessions.");
  } else if (String(env.SESSION_SECRET).length < 32) {
    warnings.push("SESSION_SECRET is set but shorter than 32 characters.");
  }

  if (!hasValue(env, "ADMIN_EMAIL")) {
    errors.push("ADMIN_EMAIL is required for deterministic admin seed.");
  } else if (!String(env.ADMIN_EMAIL).includes("@")) {
    warnings.push("ADMIN_EMAIL does not look like an email address.");
  }

  if (!hasValue(env, "ADMIN_PASSWORD")) {
    errors.push("ADMIN_PASSWORD is required for deterministic admin seed.");
  } else if (String(env.ADMIN_PASSWORD).length < 12) {
    warnings.push("ADMIN_PASSWORD is set but shorter than 12 characters.");
  }

  const emailKeys = ["EMAIL_PROVIDER_URL", "EMAIL_PROVIDER_TOKEN", "EMAIL_FROM"];
  const configuredEmailKeys = emailKeys.filter((key) => hasValue(env, key));
  if (configuredEmailKeys.length > 0 && configuredEmailKeys.length < emailKeys.length) {
    warnings.push("Email provider envs are partially configured; invitations may fail.");
  }

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    summary: {
      STORE_DRIVER: storeDriver || "missing",
      DATABASE_URL: redactState(env, "DATABASE_URL"),
      DATABASE_HOST: parsedDatabaseUrl?.hostname || "",
      DATABASE_SSL: databaseSsl || parsedDatabaseUrl?.searchParams.get("sslmode") || "",
      SESSION_SECRET: redactState(env, "SESSION_SECRET"),
      ADMIN_EMAIL: redactState(env, "ADMIN_EMAIL"),
      ADMIN_PASSWORD: redactState(env, "ADMIN_PASSWORD"),
      EMAIL_PROVIDER_URL: redactState(env, "EMAIL_PROVIDER_URL"),
      EMAIL_PROVIDER_TOKEN: redactState(env, "EMAIL_PROVIDER_TOKEN"),
      EMAIL_FROM: redactState(env, "EMAIL_FROM"),
    },
  };
}

function printResult(result) {
  console.log("Wasmer Postgres env check");
  for (const [key, value] of Object.entries(result.summary)) {
    if (value) console.log(`- ${key}: ${value}`);
  }
  for (const warning of result.warnings) console.warn(`warning: ${warning}`);
  for (const error of result.errors) console.error(`error: ${error}`);
  console.log(result.ok ? "OK" : "FAILED");
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  const result = checkWasmerPostgresEnv(process.env);
  printResult(result);
  process.exit(result.ok ? 0 : 1);
}


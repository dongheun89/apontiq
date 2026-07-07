import { writeFile } from "node:fs/promises";
import { basename, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { checkWasmerPostgresEnv } from "./wasmer-postgres-env-check.js";

const DEFAULT_OUTPUT = ".wasmer-app.postgres.local.yaml";
const BASE_ENV_KEYS = [
  "NODE_ENV",
  "PORT",
  "APP_LOCALE",
  "STORE_DRIVER",
  "DATABASE_URL",
  "DATABASE_POOL_MAX",
  "DATABASE_SSL",
  "SESSION_SECRET",
  "ADMIN_EMAIL",
  "ADMIN_PASSWORD",
];
const OPTIONAL_ENV_KEYS = [
  "MAGIC_LINK_TTL_MS",
  "MAX_BODY_BYTES",
  "EMAIL_PROVIDER_URL",
  "EMAIL_PROVIDER_TOKEN",
  "EMAIL_FROM",
  "EMAIL_SUBJECT",
  "LLM_API_KEY",
  "LLM_BASE_URL",
  "LLM_MODEL",
  "LLM_TEMPERATURE",
  "LLM_MAX_TOKENS",
];

function yamlString(value) {
  return `'${String(value ?? "").replaceAll("'", "''")}'`;
}

function hasValue(env, key) {
  return String(env[key] || "").trim().length > 0;
}

function manifestOutputAllowed(outputPath) {
  const name = basename(outputPath);
  return name.startsWith(".wasmer-app.") && name.endsWith(".yaml");
}

export function envForWasmerPostgresManifest(env = process.env) {
  const values = {
    NODE_ENV: env.NODE_ENV || "production",
    PORT: env.PORT || "4000",
    APP_LOCALE: env.APP_LOCALE || "pt-BR",
    STORE_DRIVER: "postgres",
    DATABASE_URL: env.DATABASE_URL || "",
    DATABASE_POOL_MAX: env.DATABASE_POOL_MAX || "5",
    DATABASE_SSL: env.DATABASE_SSL || "",
    SESSION_SECRET: env.SESSION_SECRET || "",
    ADMIN_EMAIL: env.ADMIN_EMAIL || "",
    ADMIN_PASSWORD: env.ADMIN_PASSWORD || "",
  };

  for (const key of OPTIONAL_ENV_KEYS) {
    if (hasValue(env, key)) values[key] = env[key];
  }

  if (!values.DATABASE_SSL) delete values.DATABASE_SSL;
  return values;
}

export function buildWasmerPostgresManifest(env = process.env) {
  const manifestEnv = envForWasmerPostgresManifest(env);
  const lines = [
    "name: apontiq-review-hub",
    "app_id: da_nVEIoteUVYje",
    "owner: seu-usuario",
    "package: .",
    "env:",
  ];

  for (const [key, value] of Object.entries(manifestEnv)) {
    if (hasValue({ [key]: value }, key)) lines.push(`  ${key}: ${yamlString(value)}`);
  }

  lines.push(
    "scaling:",
    "  mode: single_concurrency",
    "kind: wasmer.io/App.v0",
    ""
  );
  return lines.join("\n");
}

function parseArgs(argv) {
  const args = { output: DEFAULT_OUTPUT };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--output") {
      args.output = argv[i + 1] || "";
      i += 1;
    }
  }
  return args;
}

function printSummary(output, env) {
  const keys = Object.keys(envForWasmerPostgresManifest(env));
  console.log(`Manifesto local gerado: ${output}`);
  console.log(`Chaves incluídas: ${keys.join(", ")}`);
  console.log("Valores não foram impressos. O arquivo é ignorado por .gitignore.");
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  const args = parseArgs(process.argv.slice(2));
  const output = args.output || DEFAULT_OUTPUT;
  if (!manifestOutputAllowed(output)) {
    console.error("Output recusado. Use um caminho no padrão .wasmer-app.*.yaml para manter o arquivo gitignored.");
    process.exit(1);
  }

  const result = checkWasmerPostgresEnv(process.env);
  if (!result.ok) {
    for (const warning of result.warnings) console.warn(`warning: ${warning}`);
    for (const error of result.errors) console.error(`error: ${error}`);
    console.error("Manifesto não gerado.");
    process.exit(1);
  }

  await writeFile(output, buildWasmerPostgresManifest(process.env), { mode: 0o600 });
  printSummary(output, process.env);
}


import { config } from "../src/config.js";
import { createPostgresPool, ensurePostgresSchema } from "../src/infrastructure/postgres-application-ports.js";

if (!config.databaseUrl) {
  console.error("DATABASE_URL obrigatoria para o smoke test Postgres.");
  process.exit(1);
}

const pool = createPostgresPool();

try {
  await ensurePostgresSchema(pool);
  const result = await pool.query("SELECT 1 AS ok");
  if (Number(result.rows[0]?.ok) !== 1) throw new Error("SELECT 1 retornou resultado inesperado.");
  console.log("Postgres smoke OK: schema aplicado e SELECT 1 executado.");
} finally {
  await pool.end();
}


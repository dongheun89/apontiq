import { readFile } from "node:fs/promises";
import { config } from "../src/config.js";
import { createPostgresPool, importJsonDatabaseToPostgres } from "../src/infrastructure/postgres-application-ports.js";

const sourcePath = process.argv[2] || config.dataFile;

if (!config.databaseUrl) {
  console.error("DATABASE_URL obrigatoria para migrar JSON para Postgres.");
  process.exit(1);
}

const pool = createPostgresPool();

try {
  const data = JSON.parse(await readFile(sourcePath, "utf8"));
  const result = await importJsonDatabaseToPostgres({ pool, data });
  console.log(
    `Migracao JSON->Postgres concluida: users=${result.users}, reviews=${result.reviews}, assignments=${result.assignments}, magicLinks=${result.magicLinks}.`
  );
} finally {
  await pool.end();
}


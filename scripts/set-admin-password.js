// Redefine a senha de admin(s) no store Postgres, usando o mesmo hashing do app.
// Uso: node --env-file-if-exists=.env scripts/set-admin-password.js <nova-senha-12+> [email]
// - Sem [email], atualiza todos os usuarios com role='admin'.
// - Com [email], atualiza apenas o usuario daquele email.
// Exige STORE_DRIVER=postgres e DATABASE_URL (.env). Nao imprime a senha nem o hash.
import { createPostgresPool } from "../src/infrastructure/postgres-application-ports.js";
import { hashPassword } from "../src/auth.js";
import { config } from "../src/config.js";

const password = process.argv[2];
const email = process.argv[3] || null;

if (config.storeDriver !== "postgres" || !config.databaseUrl) {
  console.error("Erro: este script exige STORE_DRIVER=postgres e DATABASE_URL no ambiente (.env).");
  process.exit(1);
}
if (!password || password.length < 12) {
  console.error("Uso: node --env-file-if-exists=.env scripts/set-admin-password.js <nova-senha-12+> [email]");
  console.error("A senha precisa ter 12+ caracteres.");
  process.exit(1);
}

const pool = createPostgresPool();
try {
  const hash = hashPassword(password);
  const where = email ? "lower(email) = lower($2)" : "role = 'admin'";
  const params = email ? [hash, email] : [hash];
  const res = await pool.query(`UPDATE users SET password_hash = $1 WHERE ${where}`, params);
  const alvo = email ? `email ${email}` : "role=admin";
  console.log(`Senha atualizada para ${res.rowCount} usuario(s) (${alvo}). Valor nao impresso.`);
  if (res.rowCount === 0) console.warn("Aviso: nenhum usuario correspondeu ao filtro; nada foi alterado.");
} finally {
  await pool.end();
}

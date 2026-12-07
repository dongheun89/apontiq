// Uso: node scripts/release-notes.ts <versão> [CHANGELOG.md]
// Imprime a seção da versão; sai com 1 e mensagem clara se ela não existir.
import { readFileSync } from "node:fs";
import { extractChangelogSection } from "./changelog-section.ts";

const [version, file = "CHANGELOG.md"] = process.argv.slice(2);
if (!version) {
  console.error("Uso: node scripts/release-notes.ts <versão> [CHANGELOG.md]");
  process.exit(2);
}
try {
  console.log(extractChangelogSection(readFileSync(file, "utf8"), version));
} catch (error) {
  console.error(`release-notes: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}

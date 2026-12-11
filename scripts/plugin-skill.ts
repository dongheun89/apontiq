// Uso: node scripts/plugin-skill.ts
// Reescreve a skill do plugin do Claude Code com o texto que o `apontiq init` grava em inglês.
// Rode depois de mudar a skill em `src/i18n/en.ts`; o test/plugin.test.ts falha enquanto as duas divergem.
import { writeFileSync } from "node:fs";
import { skillFile } from "../src/init/templates.ts";

writeFileSync(new URL("../plugins/apontiq/skills/apontiq/SKILL.md", import.meta.url), skillFile("en"));

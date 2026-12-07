import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { parseArgs } from "node:util";
import { upsertMarkedBlock } from "../domain/agents-block.ts";
import { repoRoot } from "../git.ts";
import { AGENTS_PATH, CONFIG_PATH, SKILL_PATH, agentsBlock, configFile, skillFile } from "../init/templates.ts";
import type { Command } from "./command.ts";

/** The slice of the file system `init` touches. Tests pass an in-memory one. */
export interface InitFs {
  /** null when the file does not exist. */
  read(path: string): Promise<string | null>;
  /** Creates missing parent directories. */
  write(path: string, content: string): Promise<void>;
}

export const nodeInitFs: InitFs = {
  async read(path) {
    try {
      return await readFile(path, "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw error;
    }
  },
  async write(path, content) {
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, content, "utf8");
  },
};

export type InitAction = "criado" | "atualizado" | "sem mudança" | "pulado";

export interface InitFileResult {
  /** Relative to the repository root. */
  file: string;
  action: InitAction;
  note?: string;
}

export interface InitOptions {
  root: string;
  /** Overwrites a skill that differs from the default; never the config. */
  force: boolean;
  dryRun: boolean;
}

export interface InitDeps {
  fs: InitFs;
}

interface Plan extends InitFileResult {
  content?: string;
}

function planConfig(existing: string | null): Plan {
  if (existing !== null) return { file: CONFIG_PATH, action: "pulado", note: "já existe; o init nunca sobrescreve a configuração" };
  return { file: CONFIG_PATH, action: "criado", content: configFile() };
}

function planSkill(existing: string | null, force: boolean): Plan {
  const content = skillFile();
  if (existing === null) return { file: SKILL_PATH, action: "criado", content };
  if (existing === content) return { file: SKILL_PATH, action: "sem mudança" };
  if (!force) return { file: SKILL_PATH, action: "pulado", note: "já existe com outro conteúdo; use --force para sobrescrever" };
  return { file: SKILL_PATH, action: "atualizado", content };
}

function planAgents(existing: string | null): Plan {
  let content: string;
  try {
    content = upsertMarkedBlock(existing, agentsBlock());
  } catch (error) {
    throw new Error(`${AGENTS_PATH}: ${(error as Error).message}`);
  }
  if (existing === null) return { file: AGENTS_PATH, action: "criado", content };
  if (content === existing) return { file: AGENTS_PATH, action: "sem mudança" };
  return { file: AGENTS_PATH, action: "atualizado", note: "só o bloco do apontiq", content };
}

/** Plans every file before writing any, so an AGENTS.md with broken markers leaves the repository untouched. */
export async function runInit(options: InitOptions, deps: InitDeps): Promise<InitFileResult[]> {
  const path = (file: string) => join(options.root, file);
  const plans = [
    planConfig(await deps.fs.read(path(CONFIG_PATH))),
    planSkill(await deps.fs.read(path(SKILL_PATH)), options.force),
    planAgents(await deps.fs.read(path(AGENTS_PATH))),
  ];
  if (!options.dryRun) {
    for (const plan of plans) {
      if (plan.content !== undefined) await deps.fs.write(path(plan.file), plan.content);
    }
  }
  return plans.map(({ file, action, note }) => (note ? { file, action, note } : { file, action }));
}

export function renderInitResult(results: readonly InitFileResult[], dryRun: boolean): string {
  const width = Math.max(...results.map((result) => result.action.length));
  const lines = results.map(({ file, action, note }) => `  ${action.padEnd(width)}  ${file}${note ? ` (${note})` : ""}`);
  const header = dryRun ? "apontiq init --dry-run: nada foi gravado. Sem a flag, o init faria:" : "apontiq init:";
  return `${header}\n${lines.join("\n")}\n`;
}

const HELP = `apontiq init: prepara o repositório para os agentes do dev

Na raiz do repositório git (funciona de qualquer subpasta):

  .apontiq.json                     configuração com os padrões; nunca sobrescreve
                                    um arquivo existente
  .claude/skills/apontiq/SKILL.md   skill do Claude Code: quando rodar preflight,
                                    resolve e reply; uma skill existente com outro
                                    conteúdo só é sobrescrita com --force
  AGENTS.md                         o mesmo fluxo para o Codex e outros agentes,
                                    num bloco entre <!-- apontiq:start --> e
                                    <!-- apontiq:end -->; o resto do arquivo fica
                                    como está

Rodar de novo atualiza só o bloco do AGENTS.md. A saída diz, para cada
arquivo, se foi criado, atualizado, pulado ou ficou sem mudança.

  --force     sobrescreve a skill com a versão padrão
  --dry-run   mostra o que mudaria, sem gravar nada
`;

export function createInitCommand(fs: InitFs): Command {
  return {
    name: "init",
    summary: "prepara o repositório: .apontiq.json, skill do Claude Code e bloco no AGENTS.md",
    help: HELP,
    async run(args, context) {
      const { values } = parseArgs({
        args,
        options: {
          force: { type: "boolean", default: false },
          "dry-run": { type: "boolean", default: false },
        },
      });
      const root = await repoRoot(context.git, context.cwd);
      if (!root) throw new Error("Rode o apontiq init dentro de um repositório git.");
      const dryRun = values["dry-run"];
      const results = await runInit({ root, force: values.force, dryRun }, { fs });
      context.stdout(renderInitResult(results, dryRun));
    },
  };
}

export const initCommand = createInitCommand(nodeInitFs);

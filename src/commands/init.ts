import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { parseArgs } from "node:util";
import { upsertMarkedBlock } from "../domain/agents-block.ts";
import { repoRoot } from "../git.ts";
import type { Messages } from "../i18n/en.ts";
import { messagesFor, type Language } from "../i18n/language.ts";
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

/** The same in every language; the output prints the label of `init.actions` in the tables. */
export type InitAction = keyof Messages["init"]["actions"];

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
  /** Of the skill, the AGENTS.md block and the notes. */
  language: Language;
}

export interface InitDeps {
  fs: InitFs;
}

interface Plan extends InitFileResult {
  content?: string;
}

function planConfig(existing: string | null, language: Language): Plan {
  if (existing !== null) return { file: CONFIG_PATH, action: "pulado", note: messagesFor(language).init.configExists };
  return { file: CONFIG_PATH, action: "criado", content: configFile() };
}

/** A skill in the other language is content like any other: it only changes with --force. */
function planSkill(existing: string | null, force: boolean, language: Language): Plan {
  const content = skillFile(language);
  if (existing === null) return { file: SKILL_PATH, action: "criado", content };
  if (existing === content) return { file: SKILL_PATH, action: "sem mudança" };
  if (!force) {
    const messages = messagesFor(language).init;
    const other: Language = language === "en" ? "pt-BR" : "en";
    const note = existing === skillFile(other) ? messages.skillInOtherLanguage : messages.skillDiffers;
    return { file: SKILL_PATH, action: "pulado", note };
  }
  return { file: SKILL_PATH, action: "atualizado", content };
}

/** The block is replaced in place, so a run in the other language swaps it instead of adding a second one. */
function planAgents(existing: string | null, language: Language): Plan {
  let content: string;
  try {
    content = upsertMarkedBlock(existing, agentsBlock(language), language);
  } catch (error) {
    throw new Error(`${AGENTS_PATH}: ${(error as Error).message}`);
  }
  if (existing === null) return { file: AGENTS_PATH, action: "criado", content };
  if (content === existing) return { file: AGENTS_PATH, action: "sem mudança" };
  return { file: AGENTS_PATH, action: "atualizado", note: messagesFor(language).init.agentsBlockOnly, content };
}

/** Plans every file before writing any, so an AGENTS.md with broken markers leaves the repository untouched. */
export async function runInit(options: InitOptions, deps: InitDeps): Promise<InitFileResult[]> {
  const path = (file: string) => join(options.root, file);
  const plans = [
    planConfig(await deps.fs.read(path(CONFIG_PATH)), options.language),
    planSkill(await deps.fs.read(path(SKILL_PATH)), options.force, options.language),
    planAgents(await deps.fs.read(path(AGENTS_PATH)), options.language),
  ];
  if (!options.dryRun) {
    for (const plan of plans) {
      if (plan.content !== undefined) await deps.fs.write(path(plan.file), plan.content);
    }
  }
  return plans.map(({ file, action, note }) => (note ? { file, action, note } : { file, action }));
}

export function renderInitResult(results: readonly InitFileResult[], dryRun: boolean, language: Language): string {
  const messages = messagesFor(language).init;
  const width = Math.max(...results.map(({ action }) => messages.actions[action].length));
  const lines = results.map(({ file, action, note }) => `  ${messages.actions[action].padEnd(width)}  ${file}${note ? ` (${note})` : ""}`);
  const header = dryRun ? messages.dryRunHeader : "apontiq init:";
  return `${header}\n${lines.join("\n")}\n`;
}

export function createInitCommand(fs: InitFs): Command {
  return {
    name: "init",
    async run(args, context) {
      const { values } = parseArgs({
        args,
        options: {
          force: { type: "boolean", default: false },
          "dry-run": { type: "boolean", default: false },
        },
      });
      const root = await repoRoot(context.git, context.cwd);
      if (!root) throw new Error(messagesFor(context.language).init.notInRepository);
      const dryRun = values["dry-run"];
      const results = await runInit({ root, force: values.force, dryRun, language: context.language }, { fs });
      context.stdout(renderInitResult(results, dryRun, context.language));
    },
  };
}

export const initCommand = createInitCommand(nodeInitFs);

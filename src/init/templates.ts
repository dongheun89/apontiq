import { CONFIG_FILE, DEFAULT_CONFIG } from "../config.ts";
import { BLOCK_END, BLOCK_START } from "../domain/agents-block.ts";
import { messagesFor, type Language } from "../i18n/language.ts";

export const CONFIG_PATH = CONFIG_FILE;
export const SKILL_PATH = ".claude/skills/apontiq/SKILL.md";
export const AGENTS_PATH = "AGENTS.md";

/** The same in every language: its keys and values are identifiers (ADR-0011). */
export function configFile(): string {
  return `${JSON.stringify(DEFAULT_CONFIG, null, 2)}\n`;
}

export function skillFile(language: Language): string {
  const { skillDescription, workflow } = messagesFor(language).init;
  return `---\nname: apontiq\ndescription: ${skillDescription}\n---\n\n${workflow}`;
}

/** The marked AGENTS.md block, markers included. */
export function agentsBlock(language: Language): string {
  const { blockComment, workflow } = messagesFor(language).init;
  return `${BLOCK_START}\n<!-- ${blockComment} -->\n\n${workflow}${BLOCK_END}`;
}

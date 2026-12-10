import { messagesFor, type Language } from "../i18n/language.ts";

export type RunModeCommand = "preflight" | "resolve";

/**
 * Appended to the brief when `--run` hands it to an agent unattended. Kept apart
 * from the brief renderers: the brief alone is still what a dev pastes by hand.
 */
export function runModeSection(command: RunModeCommand, language: Language): string {
  const { section } = messagesFor(language).run;
  return ["", section.heading(command), "", section.unattended, "", ...section.rules[command], ""].join("\n");
}

function commonSteps(language: Language): string[] {
  const { nextSteps } = messagesFor(language).run;
  return [nextSteps.heading, nextSteps.review, nextSteps.commitAndPush];
}

/** The agent names these files, and a name can carry a line break, a terminal escape or a bidi override. */
function printablePath(path: string): string {
  return path.replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, "0")}`);
}

/** Logged after the agent exits when it touched hooks, CI, agent settings or package scripts. */
export function sensitivePathsWarning(paths: readonly string[], language: Language): string {
  return [messagesFor(language).run.sensitivePaths, ...paths.map((path) => `  ${printablePath(path)}`)].join("\n");
}

/** What the dev runs after `resolve --run`: one `apontiq reply` per id, SHA left as a placeholder. */
export function resolveNextSteps(input: { number: number; ids: readonly string[]; repoFlag?: string }, language: Language): string {
  const repo = input.repoFlag ? ` --repo ${input.repoFlag}` : "";
  return [
    "",
    ...commonSteps(language),
    messagesFor(language).run.nextSteps.replies,
    ...input.ids.map((id) => `   apontiq reply ${id} --sha <sha> --pr ${input.number}${repo}`),
    "",
  ].join("\n");
}

export function preflightNextSteps(language: Language): string {
  return ["", ...commonSteps(language), messagesFor(language).run.nextSteps.openPr, ""].join("\n");
}

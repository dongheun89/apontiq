import { readFileSync } from "node:fs";
import { defaultContext, type Command, type CommandContext, type CommandName } from "./commands/command.ts";
import { initCommand } from "./commands/init.ts";
import { preflightCommand } from "./commands/preflight.ts";
import { resolveCommand } from "./commands/resolve.ts";
import { scanCommand } from "./commands/scan.ts";
import { replyCommand } from "./commands/reply.ts";
import { statusCommand } from "./commands/status.ts";
import { messagesFor, type Language } from "./i18n/language.ts";
import { errorText } from "./i18n/localized-error.ts";

/** Every CLI command. Adding one is a line here, its own module, and its summary and help in each message table. */
export const COMMANDS: readonly Command[] = [scanCommand, preflightCommand, statusCommand, resolveCommand, replyCommand, initCommand];

export function generalHelp(language: Language, commands: readonly Command[] = COMMANDS): string {
  const messages = messagesFor(language);
  const width = Math.max(...commands.map((command) => command.name.length));
  const lines = commands.map((command) => `  ${command.name.padEnd(width)}  ${messages.commands[command.name].summary}`);
  return messages.cli.help(lines.join("\n"));
}

export function apontiqVersion(): string {
  const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version: string };
  return pkg.version;
}

/**
 * `parseArgs` errors arrive in Node's own English wording; the user gets them in the chosen
 * language, pointing at the command's help. A LocalizedError is said in that language too.
 */
function userMessage(error: unknown, commandName: CommandName, language: Language): string {
  if (!(error instanceof Error)) return String(error);
  const { cli } = messagesFor(language);
  const help = cli.seeCommandHelp(commandName);
  const option = /'(--?[\w-]+)/.exec(error.message)?.[1] ?? "?";
  switch ((error as { code?: string }).code) {
    case "ERR_PARSE_ARGS_UNKNOWN_OPTION":
      return `${cli.unknownOption(option)} ${help}`;
    case "ERR_PARSE_ARGS_INVALID_OPTION_VALUE":
      return /does not take an argument/.test(error.message)
        ? `${cli.optionTakesNoValue(option)} ${help}`
        : `${cli.optionNeedsValue(option)} ${help}`;
    case "ERR_PARSE_ARGS_UNEXPECTED_POSITIONAL":
      return `${cli.unexpectedArgument(/'([^']*)'/.exec(error.message)?.[1] ?? "?")} ${help}`;
    default:
      return errorText(error, language);
  }
}

export async function main(argv: string[], context: CommandContext = defaultContext()): Promise<number> {
  const messages = messagesFor(context.language);
  const [name, ...rest] = argv;
  if (name === undefined || name === "-h" || name === "--help" || name === "help") {
    context.stdout(generalHelp(context.language));
    return 0;
  }
  if (name === "-v" || name === "--version") {
    context.stdout(`${apontiqVersion()}\n`);
    return 0;
  }
  const command = COMMANDS.find((candidate) => candidate.name === name);
  if (!command) {
    context.log(`apontiq: ${messages.cli.unknownCommand(name)}`);
    return 2;
  }
  if (rest.includes("-h") || rest.includes("--help")) {
    context.stdout(messages.commands[command.name].help);
    return 0;
  }
  try {
    return (await command.run(rest, context)) ?? 0;
  } catch (error) {
    context.log(`apontiq: ${userMessage(error, command.name, context.language)}`);
    return 1;
  }
}

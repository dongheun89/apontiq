import { readFileSync } from "node:fs";
import { defaultContext, type Command, type CommandContext } from "./commands/command.ts";
import { initCommand } from "./commands/init.ts";
import { preflightCommand } from "./commands/preflight.ts";
import { resolveCommand } from "./commands/resolve.ts";
import { scanCommand } from "./commands/scan.ts";
import { replyCommand } from "./commands/reply.ts";
import { statusCommand } from "./commands/status.ts";

/** Every CLI command. Adding one is a line here plus its own module. */
export const COMMANDS: readonly Command[] = [scanCommand, preflightCommand, statusCommand, resolveCommand, replyCommand, initCommand];

export function generalHelp(commands: readonly Command[] = COMMANDS): string {
  const width = Math.max(...commands.map((command) => command.name.length));
  const lines = commands.map((command) => `  ${command.name.padEnd(width)}  ${command.summary}`);
  return `apontiq: o review que aprende e fecha

Uso:
  apontiq <comando> [opções]

Comandos:
${lines.join("\n")}

  apontiq <comando> --help   ajuda de um comando
  apontiq --version          mostra a versão

GitHub: usa GH_TOKEN, GITHUB_TOKEN ou o login do \`gh\`.
Cache: ~/.cache/apontiq/<dono>/<nome> (fora do repositório).
Configuração opcional: .apontiq.json na raiz do repositório.
`;
}

function version(): string {
  const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version: string };
  return pkg.version;
}

export async function main(argv: string[], context: CommandContext = defaultContext()): Promise<number> {
  const [name, ...rest] = argv;
  if (name === undefined || name === "-h" || name === "--help" || name === "help") {
    context.stdout(generalHelp());
    return 0;
  }
  if (name === "-v" || name === "--version") {
    context.stdout(`${version()}\n`);
    return 0;
  }
  const command = COMMANDS.find((candidate) => candidate.name === name);
  if (!command) {
    context.log(`apontiq: comando desconhecido "${name}". Veja apontiq --help.`);
    return 2;
  }
  if (rest.includes("-h") || rest.includes("--help")) {
    context.stdout(command.help);
    return 0;
  }
  try {
    return (await command.run(rest, context)) ?? 0;
  } catch (error) {
    context.log(`apontiq: ${error instanceof Error ? error.message : String(error)}`);
    return 1;
  }
}

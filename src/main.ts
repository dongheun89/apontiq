import { readFileSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { createClaudeCodeClassifier } from "./classify/claude-code.ts";
import { runScan } from "./commands/scan.ts";
import { parseSince } from "./domain/since.ts";
import { createGraphQL, resolveGitHubToken } from "./github/graphql.ts";
import { parseRepoSlug, repoFromGitRemote } from "./github/repo.ts";
import { renderMarkdown } from "./report/markdown.ts";
import { cacheDir, createCache } from "./store/cache.ts";

export const HELP = `apontiq: diagnóstico de code review a partir do histórico do repositório

Uso:
  apontiq scan [opções]

scan
  Lê os PRs mergeados e as threads de review pela API do GitHub, classifica
  cada thread por tema com o seu Claude Code (claude -p, na sua assinatura)
  e imprime o relatório: fechamento dos achados, temas e review previsto
  por caminho.

  --repo <dono/nome>   repositório (padrão: remote origin do diretório atual)
  --since <janela>     90d, 6w, 6m ou AAAA-MM-DD (padrão: 6m)
  --max-prs <n>        lê no máximo n PRs, dos mais novos para os mais antigos
  --model <modelo>     modelo do claude -p: haiku, sonnet, opus... (padrão: sonnet)
  --batch-size <n>     threads por chamada ao claude -p (padrão: 30)
  --concurrency <n>    chamadas em paralelo (padrão: 2)
  --reclassify         classifica de novo, mesmo o que já está no cache
  --no-classify        só busca e mede o fechamento, sem chamar o claude -p
  --json               relatório em JSON no lugar de markdown
  --out <arquivo>      grava o relatório no arquivo em vez de imprimir

  -h, --help           mostra esta ajuda
  -v, --version        mostra a versão

GitHub: usa GH_TOKEN, GITHUB_TOKEN ou o login do \`gh\`.
Cache: ~/.cache/apontiq/<dono>/<nome> (fora do repositório).
`;

function version(): string {
  const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version: string };
  return pkg.version;
}

function positiveInt(value: string | undefined, flag: string, fallback: number): number;
function positiveInt(value: string | undefined, flag: string): number | undefined;
function positiveInt(value: string | undefined, flag: string, fallback?: number): number | undefined {
  if (value === undefined) return fallback;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1) throw new Error(`${flag} precisa ser um inteiro positivo.`);
  return parsed;
}

const log = (message: string) => process.stderr.write(`${message}\n`);

async function scanCommand(args: string[]): Promise<void> {
  const { values } = parseArgs({
    args,
    allowNegative: true,
    options: {
      repo: { type: "string" },
      since: { type: "string", default: "6m" },
      "max-prs": { type: "string" },
      model: { type: "string", default: "sonnet" },
      "batch-size": { type: "string" },
      concurrency: { type: "string" },
      reclassify: { type: "boolean", default: false },
      classify: { type: "boolean", default: true },
      json: { type: "boolean", default: false },
      out: { type: "string" },
    },
  });

  // Every flag is validated before any network call or token lookup.
  const now = new Date();
  const options = {
    since: parseSince(values.since, now),
    until: now,
    maxPrs: positiveInt(values["max-prs"], "--max-prs"),
    batchSize: positiveInt(values["batch-size"], "--batch-size", 30),
    concurrency: positiveInt(values.concurrency, "--concurrency", 2),
    reclassify: values.reclassify,
  };
  const repo = values.repo ? parseRepoSlug(values.repo) : await repoFromGitRemote(process.cwd());
  const graphql = createGraphQL(await resolveGitHubToken());
  const classifier = values.classify ? createClaudeCodeClassifier({ model: values.model }) : null;

  const report = await runScan({ ...options, repo }, { graphql, classifier, cache: createCache(cacheDir(repo)), log });

  const output = values.json ? `${JSON.stringify(report, null, 2)}\n` : renderMarkdown(report);
  if (values.out) {
    await writeFile(values.out, output, "utf8");
    log(`Relatório gravado em ${values.out}`);
  } else {
    process.stdout.write(output);
  }
}

export async function main(argv: string[]): Promise<number> {
  const [command, ...rest] = argv;
  if (command === undefined || command === "-h" || command === "--help" || command === "help") {
    process.stdout.write(HELP);
    return 0;
  }
  if (command === "-v" || command === "--version") {
    process.stdout.write(`${version()}\n`);
    return 0;
  }
  try {
    if (command === "scan") {
      if (rest.includes("-h") || rest.includes("--help")) {
        process.stdout.write(HELP);
        return 0;
      }
      await scanCommand(rest);
      return 0;
    }
    log(`apontiq: comando desconhecido "${command}". Veja apontiq --help.`);
    return 2;
  } catch (error) {
    log(`apontiq: ${error instanceof Error ? error.message : String(error)}`);
    return 1;
  }
}


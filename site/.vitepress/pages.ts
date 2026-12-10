// Plain TypeScript with no VitePress import: test/site-pages.test.ts loads this file from the root project.

export type Group = "guide" | "commands" | "teams" | "research";

export interface Page {
  /** Route of the English page, at the root. A trailing slash means the folder's index.md. */
  en: string;
  /** Route of the same page in pt-BR, under /pt-BR/. Without the prefix, it is the address the page had before the English site. */
  pt: string;
  title: { en: string; pt: string };
  /** Sidebar group; the home page has none. */
  group?: Group;
  /** Created after pt-BR moved under /pt-BR/: no old address ever pointed to it. */
  noOldAddress?: true;
}

export const PT_PREFIX = "/pt-BR";

export const GROUP_TITLES: Record<Group, { en: string; pt: string }> = {
  guide: { en: "Guide", pt: "Guia" },
  commands: { en: "Commands", pt: "Comandos" },
  teams: { en: "Teams", pt: "Times" },
  research: { en: "Research", pt: "Pesquisa" },
};

/** One row per page, in sidebar order. */
export const PAGES: readonly Page[] = [
  { en: "/", pt: "/pt-BR/", title: { en: "Apontiq", pt: "Apontiq" } },
  { en: "/guide/getting-started", pt: "/pt-BR/guia/comecar", title: { en: "Getting started", pt: "Começar" }, group: "guide" },
  { en: "/guide/how-it-works", pt: "/pt-BR/guia/como-funciona", title: { en: "How it works", pt: "Como funciona" }, group: "guide" },
  { en: "/guide/configuration", pt: "/pt-BR/guia/configuracao", title: { en: "Configuration", pt: "Configuração" }, group: "guide" },
  { en: "/guide/privacy", pt: "/pt-BR/guia/privacidade", title: { en: "Data and privacy", pt: "Dados e privacidade" }, group: "guide" },
  { en: "/commands/", pt: "/pt-BR/comandos/", title: { en: "Overview", pt: "Visão geral" }, group: "commands" },
  { en: "/commands/scan", pt: "/pt-BR/comandos/scan", title: { en: "scan", pt: "scan" }, group: "commands" },
  { en: "/commands/init", pt: "/pt-BR/comandos/init", title: { en: "init", pt: "init" }, group: "commands" },
  { en: "/commands/preflight", pt: "/pt-BR/comandos/preflight", title: { en: "preflight", pt: "preflight" }, group: "commands" },
  { en: "/commands/status", pt: "/pt-BR/comandos/status", title: { en: "status", pt: "status" }, group: "commands" },
  { en: "/commands/resolve", pt: "/pt-BR/comandos/resolve", title: { en: "resolve", pt: "resolve" }, group: "commands" },
  { en: "/commands/reply", pt: "/pt-BR/comandos/reply", title: { en: "reply", pt: "reply" }, group: "commands" },
  { en: "/commands/run", pt: "/pt-BR/comandos/run", title: { en: "--run", pt: "--run" }, group: "commands" },
  { en: "/github-action", pt: "/pt-BR/github-action", title: { en: "GitHub Action", pt: "GitHub Action" }, group: "teams" },
  { en: "/roadmap", pt: "/pt-BR/roadmap", title: { en: "Roadmap", pt: "Roadmap" }, group: "teams" },
  { en: "/study", pt: "/pt-BR/estudo", title: { en: "Open study", pt: "Estudo aberto" }, group: "research", noOldAddress: true },
];

/** Markdown file of a route, relative to site/. */
export function fileOf(route: string): string {
  const path = route.replace(/^\//, "");
  return route.endsWith("/") ? `${path}index.md` : `${path}.md`;
}

/** Route of the page built from `relativePath` (VitePress's path of the source file under site/). */
export function routeOf(relativePath: string): string {
  return `/${relativePath.replace(/(^|\/)index\.md$/, "$1").replace(/\.md$/, "")}`;
}

/**
 * Route of the same page in `lang`, for the language menu. VitePress's own
 * menu keeps the path and swaps the prefix, which misses here because the
 * slugs differ between the languages (/guide/getting-started, /pt-BR/guia/comecar).
 */
export function translationOf(relativePath: string, lang: "en" | "pt"): string | null {
  const route = routeOf(relativePath);
  const page = PAGES.find((candidate) => candidate.en === route || candidate.pt === route);
  return page ? page[lang] : null;
}

/**
 * Old address of a pt-BR page (before the English site moved pt-BR under
 * /pt-BR/), when it differs from the English page's address. The home page
 * and the pages whose slug is the same in both languages have none: their old
 * address is now the English page.
 */
export function oldAddress(page: Page): string | null {
  if (page.noOldAddress) return null;
  const old = page.pt.slice(PT_PREFIX.length);
  return old === page.en ? null : old;
}

/** HTML of the page left at an old address, sending the visitor to the pt-BR page with the same query and anchor. */
export function redirectHtml(target: string): string {
  const url = JSON.stringify(target);
  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<title>Apontiq</title>
<link rel="canonical" href="https://apontiq.com${target}">
<meta name="robots" content="noindex">
<meta http-equiv="refresh" content="0; url=${target}">
<script>location.replace(${url} + location.search + location.hash);</script>
</head>
<body><p>Esta página mudou para <a href="${target}">${target}</a>.</p></body>
</html>
`;
}

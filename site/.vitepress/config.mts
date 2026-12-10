import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, type DefaultTheme } from "vitepress";
import { withMermaid } from "vitepress-plugin-mermaid";
import { GROUP_TITLES, oldAddress, PAGES, redirectHtml, type Group } from "./pages.ts";

const pkg = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8")) as { version: string };

const REPO = "https://github.com/douglaskurotaki/apontiq";
const SITE = "https://apontiq.com/";
const DESCRIPTION = {
  en: "CLI that reads a repository's code review history, predicts what reviewers will flag and tracks every PR finding until it gets a decision.",
  pt: "CLI que lê o histórico de code review do repositório, prevê o que os revisores vão apontar e acompanha cada apontamento do PR até ter uma decisão.",
};

type Lang = "en" | "pt";

function sidebar(lang: Lang): DefaultTheme.SidebarItem[] {
  const groups: Group[] = ["guide", "commands", "teams", "research"];
  return groups.map((group) => ({
    text: GROUP_TITLES[group][lang],
    items: PAGES.filter((page) => page.group === group).map((page) => ({ text: page.title[lang], link: page[lang] })),
  }));
}

function route(lang: Lang, en: string): string {
  const page = PAGES.find((candidate) => candidate.en === en);
  if (!page) throw new Error(`page ${en} is not in site/.vitepress/pages.ts`);
  return page[lang];
}

function nav(lang: Lang): DefaultTheme.NavItem[] {
  const t = lang === "en"
    ? { guide: "Guide", commands: "Commands", study: "Study", changelog: "Changelog", npm: "npm package", contributing: "Contributing" }
    : { guide: "Guia", commands: "Comandos", study: "Estudo", changelog: "Changelog", npm: "Pacote no npm", contributing: "Contribuindo" };
  const prefix = lang === "en" ? "" : "/pt-BR";
  return [
    { text: t.guide, link: route(lang, "/guide/getting-started"), activeMatch: `${prefix}/${lang === "en" ? "guide" : "guia"}/` },
    { text: t.commands, link: route(lang, "/commands/"), activeMatch: `${prefix}/${lang === "en" ? "commands" : "comandos"}/` },
    { text: "GitHub Action", link: route(lang, "/github-action") },
    { text: "Roadmap", link: route(lang, "/roadmap") },
    { text: t.study, link: route(lang, "/study") },
    {
      text: `v${pkg.version}`,
      items: [
        { text: t.changelog, link: `${REPO}/blob/main/CHANGELOG.md` },
        { text: t.npm, link: "https://www.npmjs.com/package/apontiq" },
        { text: t.contributing, link: `${REPO}/blob/main/CONTRIBUTING.md` },
      ],
    },
  ];
}

function head(lang: Lang): [string, Record<string, string>][] {
  return [
    ["meta", { property: "og:description", content: DESCRIPTION[lang] }],
    ["meta", { property: "og:locale", content: lang === "en" ? "en_US" : "pt_BR" }],
    ["meta", { property: "og:image", content: `${SITE}${lang === "en" ? "social-preview.png" : "social-preview.pt-BR.png"}` }],
  ];
}

export default withMermaid(
  defineConfig({
    title: "Apontiq",
    titleTemplate: ":title · Apontiq",
    base: "/",
    cleanUrls: true,
    lastUpdated: true,
    head: [
      ["link", { rel: "icon", type: "image/svg+xml", href: "/mark.svg" }],
      ["meta", { name: "theme-color", content: "#8B7CFF" }],
      ["meta", { property: "og:type", content: "website" }],
      ["meta", { property: "og:site_name", content: "Apontiq" }],
      ["meta", { name: "twitter:card", content: "summary_large_image" }],
    ],
    locales: {
      root: {
        label: "English",
        lang: "en-US",
        description: DESCRIPTION.en,
        head: head("en"),
        themeConfig: {
          nav: nav("en"),
          sidebar: sidebar("en"),
          editLink: { pattern: `${REPO}/edit/main/site/:path`, text: "Edit this page on GitHub" },
          footer: { message: `Released under the <a href="${REPO}/blob/main/LICENSE">MIT License</a>.`, copyright: "© 2026 Douglas Kurotaki" },
          outline: { level: [2, 3], label: "On this page" },
          lastUpdated: { text: "Updated", formatOptions: { dateStyle: "short" } },
          notFound: {
            title: "PAGE NOT FOUND",
            quote: "This address does not exist in the Apontiq docs.",
            linkText: "Go to the home page",
          },
        },
      },
      "pt-BR": {
        label: "Português",
        lang: "pt-BR",
        link: "/pt-BR/",
        description: DESCRIPTION.pt,
        head: head("pt"),
        themeConfig: {
          nav: nav("pt"),
          sidebar: sidebar("pt"),
          editLink: { pattern: `${REPO}/edit/main/site/:path`, text: "Editar esta página no GitHub" },
          footer: { message: `Licença <a href="${REPO}/blob/main/LICENSE">MIT</a>.`, copyright: "© 2026 Douglas Kurotaki" },
          outline: { level: [2, 3], label: "Nesta página" },
          docFooter: { prev: "Anterior", next: "Próxima" },
          lastUpdated: { text: "Atualizado em", formatOptions: { dateStyle: "short" } },
          darkModeSwitchLabel: "Tema",
          lightModeSwitchTitle: "Mudar para o tema claro",
          darkModeSwitchTitle: "Mudar para o tema escuro",
          sidebarMenuLabel: "Menu",
          returnToTopLabel: "Voltar ao topo",
          skipToContentLabel: "Pular para o conteúdo",
          langMenuLabel: "Idioma",
          notFound: {
            title: "PÁGINA NÃO ENCONTRADA",
            quote: "Este endereço não existe na documentação do Apontiq.",
            linkText: "Ir para o início",
            link: "/pt-BR/",
          },
        },
      },
    },
    themeConfig: {
      logo: { light: "/logo-light.svg", dark: "/logo-dark.svg", alt: "Apontiq" },
      siteTitle: false,
      socialLinks: [
        { icon: "github", link: REPO },
        { icon: "npm", link: "https://www.npmjs.com/package/apontiq" },
      ],
      search: {
        provider: "local",
        options: {
          locales: {
            "pt-BR": {
              translations: {
                button: { buttonText: "Buscar", buttonAriaLabel: "Buscar" },
                modal: {
                  displayDetails: "Mostrar detalhes",
                  resetButtonTitle: "Limpar a busca",
                  backButtonTitle: "Fechar a busca",
                  noResultsText: "Nada encontrado para",
                  footer: { selectText: "abrir", navigateText: "navegar", closeText: "fechar" },
                },
              },
            },
          },
        },
      },
      externalLinkIcon: true,
    },
    markdown: {
      codeCopyButtonTitle: "Copy code",
      // The option is global: the pt-BR pages get their own title when the code block is rendered.
      config(md) {
        const fence = md.renderer.rules.fence!;
        md.renderer.rules.fence = (tokens, idx, options, env, self) => {
          const html = fence(tokens, idx, options, env, self);
          return env.relativePath?.startsWith("pt-BR/") ? html.replace('title="Copy code"', 'title="Copiar código"') : html;
        };
      },
    },
    mermaid: { theme: "base" },
    // Served unbundled in dev, mermaid 11 imports the CommonJS fastdom and the page fails to load.
    vite: {
      optimizeDeps: { include: ["mermaid"] },
      resolve: {
        alias: [{ find: /^\.{1,2}\/composables\/langs$/, replacement: fileURLToPath(new URL("./theme/langs.ts", import.meta.url)) }],
      },
    },
    // GitHub Pages has no server redirects: each old pt-BR address gets a static page pointing to its new place.
    buildEnd(siteConfig) {
      for (const page of PAGES) {
        const old = oldAddress(page);
        if (old === null) continue;
        const file = join(siteConfig.outDir, old.endsWith("/") ? `${old}index.html` : `${old}.html`);
        mkdirSync(dirname(file), { recursive: true });
        writeFileSync(file, redirectHtml(page.pt));
      }
      // The alias above matches an import path inside the default theme; if an update renames it, the menu falls back to swapping the prefix.
      const html = readFileSync(join(siteConfig.outDir, "guide/getting-started.html"), "utf8");
      if (!html.includes('href="/pt-BR/guia/comecar"')) throw new Error("the language menu no longer links a page to its translation");
    },
  }),
);

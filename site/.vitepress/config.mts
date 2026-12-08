import { readFileSync } from "node:fs";
import { defineConfig } from "vitepress";
import { withMermaid } from "vitepress-plugin-mermaid";

const pkg = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8")) as { version: string };

const REPO = "https://github.com/douglaskurotaki/apontiq";
const SITE = "https://apontiq.com/";
const DESCRIPTION =
  "CLI que lê o histórico de code review do repositório, prevê o que os revisores vão apontar e acompanha cada apontamento do PR até ter uma decisão.";

export default withMermaid(
  defineConfig({
    lang: "pt-BR",
    title: "Apontiq",
    titleTemplate: ":title · Apontiq",
    description: DESCRIPTION,
    base: "/",
    cleanUrls: true,
    lastUpdated: true,
    head: [
      ["link", { rel: "icon", type: "image/svg+xml", href: "/mark.svg" }],
      ["meta", { name: "theme-color", content: "#8B7CFF" }],
      ["meta", { property: "og:type", content: "website" }],
      ["meta", { property: "og:site_name", content: "Apontiq" }],
      ["meta", { property: "og:description", content: DESCRIPTION }],
      ["meta", { property: "og:image", content: `${SITE}social-preview.png` }],
      ["meta", { name: "twitter:card", content: "summary_large_image" }],
    ],
    themeConfig: {
      logo: { light: "/logo-light.svg", dark: "/logo-dark.svg", alt: "Apontiq" },
      siteTitle: false,
      nav: [
        { text: "Guia", link: "/guia/comecar", activeMatch: "/guia/" },
        { text: "Comandos", link: "/comandos/", activeMatch: "/comandos/" },
        { text: "GitHub Action", link: "/github-action" },
        { text: "Roadmap", link: "/roadmap" },
        {
          text: `v${pkg.version}`,
          items: [
            { text: "Changelog", link: `${REPO}/blob/main/CHANGELOG.md` },
            { text: "Pacote no npm", link: "https://www.npmjs.com/package/apontiq" },
            { text: "Contribuindo", link: `${REPO}/blob/main/CONTRIBUTING.md` },
          ],
        },
      ],
      sidebar: [
        {
          text: "Guia",
          items: [
            { text: "Começar", link: "/guia/comecar" },
            { text: "Como funciona", link: "/guia/como-funciona" },
            { text: "Configuração", link: "/guia/configuracao" },
            { text: "Dados e privacidade", link: "/guia/privacidade" },
          ],
        },
        {
          text: "Comandos",
          items: [
            { text: "Visão geral", link: "/comandos/" },
            { text: "scan", link: "/comandos/scan" },
            { text: "init", link: "/comandos/init" },
            { text: "preflight", link: "/comandos/preflight" },
            { text: "status", link: "/comandos/status" },
            { text: "resolve", link: "/comandos/resolve" },
            { text: "reply", link: "/comandos/reply" },
            { text: "--run", link: "/comandos/run" },
          ],
        },
        {
          text: "Times",
          items: [
            { text: "GitHub Action", link: "/github-action" },
            { text: "Roadmap", link: "/roadmap" },
          ],
        },
      ],
      socialLinks: [
        { icon: "github", link: REPO },
        { icon: "npm", link: "https://www.npmjs.com/package/apontiq" },
      ],
      editLink: { pattern: `${REPO}/edit/main/site/:path`, text: "Editar esta página no GitHub" },
      search: {
        provider: "local",
        options: {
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
      footer: {
        message: `Licença <a href="${REPO}/blob/main/LICENSE">MIT</a>.`,
        copyright: "© 2026 Douglas Kurotaki",
      },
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
      externalLinkIcon: true,
      notFound: {
        title: "PÁGINA NÃO ENCONTRADA",
        quote: "Este endereço não existe na documentação do Apontiq.",
        linkText: "Ir para o início",
      },
    },
    markdown: { codeCopyButtonTitle: "Copiar código" },
    mermaid: { theme: "base" },
    // Served unbundled in dev, mermaid 11 imports the CommonJS fastdom and the page fails to load.
    vite: { optimizeDeps: { include: ["mermaid"] } },
  }),
);

// Extrai do CHANGELOG a seção de uma versão, para o corpo da release no GitHub.
export function extractChangelogSection(changelog: string, version: string): string {
  const lines = changelog.split(/\r?\n/);
  const start = lines.findIndex((line) => line.startsWith(`## [${version}]`));
  if (start === -1) {
    throw new Error(`O CHANGELOG não tem uma seção "## [${version}]".`);
  }
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => line.startsWith("## "));
  const body = (end === -1 ? rest : rest.slice(0, end)).join("\n").trim();
  if (body === "") {
    throw new Error(`A seção "## [${version}]" do CHANGELOG está vazia.`);
  }
  return body;
}

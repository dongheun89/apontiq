#!/usr/bin/env bash
# PreToolUse do Claude Code: roda typecheck e testes antes de um `git commit`.
# Sair com 2 bloqueia o commit e devolve o stderr ao Claude; qualquer outro problema do próprio hook deixa passar.
# As verificações rodam na árvore que recebe o commit: o `cwd` da sessão (não o $CLAUDE_PROJECT_DIR, que não
# acompanha worktrees), mais os `cd` anteriores ao commit e o `git -C` do próprio commit.
set -uo pipefail

input="$(cat)"
# O `if` do settings.json também dispara em comandos que ele não consegue analisar (expansões, por exemplo):
# o próprio comando decide se há um `git commit`. Texto entre aspas não conta: `echo "git commit"` não é commit, e um
# `sh -c "git commit"` fica de fora (o CI do PR cobre).
# Saída: "skip" sem commit, "unknown" quando a pasta depende de variável ou de subshell, senão a pasta do commit.
target="$(printf '%s' "$input" | node -e '
const { resolve } = require("node:path");
const { homedir } = require("node:os");
const PATH_ARG = String.raw`("[^"]*"|\x27[^\x27]*\x27|[^\s;&|)]+)`;
// Troca o texto entre aspas, os comentários e os caracteres escapados por "_", sem mudar as posições.
const mask = (text) => {
  let out = "", quote = "";
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === "\\" && quote !== "\x27" && i + 1 < text.length) { out += "__"; i++; }
    else if (quote) { out += c === quote ? c : "_"; if (c === quote) quote = ""; }
    else if (c === "#" && /^$|[\s;&|()]/.test(out[i - 1] ?? "")) {
      // `#` só abre comentário no início de uma palavra (`foo#bar` e `a\ #b` não); a quebra de linha fica.
      // A fronteira vem de `out`, onde o espaço escapado já virou "_".
      const newline = text.indexOf("\n", i);
      const end = newline === -1 ? text.length : newline;
      out += "_".repeat(end - i);
      i = end - 1;
    }
    else { out += c; if (c === "\"" || c === "\x27") quote = c; }
  }
  return out;
};
let s = "";
process.stdin.on("data", (d) => (s += d)).on("end", () => {
  let data = {};
  try { data = JSON.parse(s); } catch {}
  let dir = typeof data.cwd === "string" ? data.cwd : "";
  const command = data.tool_input?.command;
  if (typeof command !== "string") return process.stdout.write(dir);
  const masked = mask(command);
  const pathOf = (match) => command.slice(...match.indices[1]);
  const commit = new RegExp(String.raw`\bgit\s+(?:-C\s+${PATH_ARG}\s+)?commit\b`, "d").exec(masked);
  if (!commit) return process.stdout.write("skip");
  const prefix = masked.slice(0, commit.index);
  const moves = [...prefix.matchAll(new RegExp(String.raw`(?:^|[;&|({\n]\s*)cd\s+${PATH_ARG}`, "dg"))].map(pathOf);
  // Um `cd` dentro de subshell não move o commit, e pushd/popd empilham pastas: nesses casos, não dá para saber.
  if ((moves.length && /[()]/.test(prefix)) || /\b(?:pushd|popd)\b/.test(prefix)) return process.stdout.write("unknown");
  if (commit[1]) moves.push(pathOf(commit));
  for (const move of moves) {
    const path = move.replace(/^(["\x27])(.*)\1$/, "$2");
    if (/[$`]/.test(path) || path === "-") return process.stdout.write("unknown");
    dir = resolve(dir || process.cwd(), path.replace(/^~(?=$|\/)/, homedir()));
  }
  process.stdout.write(dir);
});' 2>/dev/null)"
[ "$target" = "skip" ] && exit 0
if [ "$target" = "unknown" ]; then
  echo 'Não consegui saber em que pasta este commit acontece. Rode o `cd` num comando e o `git commit` em outro.' >&2
  exit 2
fi
root="$(git -C "${target:-${CLAUDE_PROJECT_DIR:-.}}" rev-parse --show-toplevel 2>/dev/null)" || exit 0
# Só verifica worktrees deste repositório: um commit em outro checkout passa sem rodar o código dele.
common_dir() (dir="$(git -C "$1" rev-parse --path-format=absolute --git-common-dir 2>/dev/null)" && cd "$dir" && pwd -P)
own="$(common_dir "$(dirname "$0")")" || exit 0
[ -n "$own" ] && [ "$(common_dir "$root")" = "$own" ] || exit 0
cd "$root" || exit 0

if ! output="$(npm run --silent typecheck 2>&1)"; then
  printf 'npm run typecheck falhou em %s; corrija antes do commit:\n%s\n' "$root" "$(printf '%s' "$output" | tail -n 40)" >&2
  exit 2
fi
if ! output="$(npm test --silent 2>&1)"; then
  printf 'npm test falhou em %s; corrija antes do commit:\n%s\n' "$root" "$(printf '%s' "$output" | tail -n 60)" >&2
  exit 2
fi
exit 0

#!/usr/bin/env bash
# Smoke da distribuição: empacota, instala o tarball num projeto vazio e roda o
# comando instalado. Não usa rede para o Apontiq nem token; o npm install só
# resolve o tarball local (o pacote não tem dependências de runtime).
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

cd "$root"
npm run build --silent

mkdir "$work/pack" "$work/project"
npm pack --silent --pack-destination "$work/pack" >/dev/null
tarball="$(ls "$work/pack"/*.tgz)"

# O tarball leva só o build e os arquivos que o npm sempre inclui.
unexpected="$(tar -tzf "$tarball" | sed 's#^package/##' | grep -Ev '^(dist/|package\.json$|README(\.pt-BR)?(\.md)?$|LICENSE|CHANGELOG)' || true)"
if [ -n "$unexpected" ]; then
  echo "smoke: arquivos inesperados no pacote:" >&2
  echo "$unexpected" >&2
  exit 1
fi
if tar -tzf "$tarball" | grep -Eq '^package/dist/.*\.test\.'; then
  echo "smoke: arquivos de teste no pacote" >&2
  exit 1
fi

cd "$work/project"
npm init -y >/dev/null
npm install --silent --no-audit --no-fund "$tarball"

help_output="$(npx --no-install apontiq --help)"
echo "$help_output"
for command in scan preflight status resolve reply init; do
  if ! grep -q "^  $command " <<<"$help_output"; then
    echo "smoke: --help não lista o comando $command" >&2
    exit 1
  fi
done

expected="$(node -p "require('$root/package.json').version")"
actual="$(npx --no-install apontiq --version)"
echo "version: $actual"
if [ "$actual" != "$expected" ]; then
  echo "smoke: versão $actual difere da do package.json ($expected)" >&2
  exit 1
fi

echo "smoke: ok"

---
name: release
description: Lança uma versão nova do Apontiq no npm e no GitHub. Sobe a versão, fecha a seção do CHANGELOG, abre o PR e, depois do merge, marca a tag que dispara o workflow de release e confere a publicação.
disable-model-invocation: true
---

# Release

Quem publica é o `.github/workflows/release.yml`, a partir de uma tag `vX.Y.Z`. O passo a passo também está na seção Release do `CONTRIBUTING.md`. Uma versão publicada no npm não se desfaz.

1. **Versão.** Leia `## [Não lançado]` no `CHANGELOG.md`.
   - Se a seção estiver vazia, pare: não há o que lançar.
   - Proponha a versão (correção → patch; recurso novo → minor) e confirme com o dono.
2. **Preparar.** Numa branch `chore/release-X.Y.Z`, no worktree `../review-hub-release-X.Y.Z` (`AGENTS.md`, Branch e worktree):
   - Rode `npm version X.Y.Z --no-git-tag-version`, que atualiza o `package.json` e o lockfile.
   - No CHANGELOG, mova o conteúdo de `[Não lançado]` para `## [X.Y.Z] - AAAA-MM-DD` e deixe `[Não lançado]` vazia.
   - Troque a tag dos exemplos da Action (`douglaskurotaki/apontiq@vX.Y.Z`) no `README.md`, no `README.pt-BR.md`, em `site/github-action.md` e em `site/pt-BR/github-action.md`.
   - Pronto quando `node scripts/release-notes.ts X.Y.Z` imprimir a seção nova e o `test/action-docs.test.ts` passar.
3. **Verificar.** Rode `npm run typecheck`, `npm test` e `npm run smoke`.
4. **PR.** Título `chore: release X.Y.Z`, com a seção do CHANGELOG no corpo. Espere o merge.
5. **Tag.** Marque o commit do merge do PR de release, não a ponta da `main`. Um PR que entrou depois iria para o npm com as notas fora da release.
   - `sha="$(gh pr view <PR> --json mergeCommit --jq .mergeCommit.oid)"`
   - `git fetch origin && git tag vX.Y.Z "$sha" && git push origin vX.Y.Z`
   - Peça o ok do dono antes do push, porque ele publica no npm.
6. **Conferir.** Acompanhe o workflow Release com `gh run watch`.
   - O npm pode responder com a versão antiga por 1 ou 2 minutos depois do `+ apontiq@X.Y.Z` no log. Espere antes de concluir que a publicação falhou.
   - Para instalar a versão nova logo depois, use `npm install -g apontiq --prefer-online`. Sem a flag, o cache de metadados pode trazer a anterior.
   - Se a release do GitHub não ficar como "Latest", corrija com `gh release edit vX.Y.Z --latest`.
   - Pronto quando `npm view apontiq@X.Y.Z version` responder `X.Y.Z` e a release `vX.Y.Z` existir no GitHub.
7. **SHA do exemplo.** Numa branch `docs/release-X.Y.Z-sha`, também num worktree, troque o SHA do exemplo "fixar pelo commit" de `site/github-action.md` e de `site/pt-BR/github-action.md` por `git rev-parse 'vX.Y.Z^{commit}'`, com `# vX.Y.Z` no comentário, e abra o PR.
8. **Tag maior.** Só a partir da 1.0.0. Com a versão 1.x.y publicada, mova a `v1` para o mesmo commit, com o ok do dono: `git tag -f v1 'vX.Y.Z^{commit}' && git push --force origin refs/tags/v1`. Uma versão 2.0.0 cria a `v2` e deixa a `v1` na última 1.x. O passo a passo está na seção Release do `CONTRIBUTING.md`.

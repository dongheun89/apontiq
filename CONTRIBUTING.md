# Contribuindo com o Apontiq

Obrigado pelo interesse. O Apontiq é uma CLI em Node 24 + TypeScript, sem dependências de runtime, e o produto fala pt-BR: mensagens, relatório, help e documentação. Identificadores no código ficam em inglês.

Antes de mudar comportamento, abra uma [issue](https://github.com/douglaskurotaki/apontiq/issues/new/choose) ou comente numa existente: o [Roadmap](https://apontiq.com/roadmap) lista o que já está planejado. Correção de texto, de documentação ou de bug pequeno pode ir direto para PR. Vulnerabilidade não vem por issue: veja o [SECURITY.md](SECURITY.md).

Para uma primeira contribuição, comece pelas issues com [`good first issue`](https://github.com/douglaskurotaki/apontiq/issues?q=is%3Aopen+label%3A%22good+first+issue%22) e [`help wanted`](https://github.com/douglaskurotaki/apontiq/issues?q=is%3Aopen+label%3A%22help+wanted%22). Dúvidas, ideias e o jeito como você usa o Apontiq vão para as [Discussions](https://github.com/douglaskurotaki/apontiq/discussions).

## Rodar localmente

Precisa de Node 24 ou mais novo e do `git`.

```bash
git clone https://github.com/douglaskurotaki/apontiq.git
cd apontiq
npm ci
npm run dev -- --help                  # roda a CLI direto de src/, sem build
npm run dev -- scan --repo dono/nome --no-classify
```

O Node 24 roda os `.ts` direto (type stripping); o build só é preciso para publicar, para o `npm link` e para o smoke.

Para rodar contra um repositório de verdade sem misturar com o seu cache em `~/.cache/apontiq`, use um cache temporário, e `--no-classify` quando a classificação não importar (sem ele, o `scan` e o `status` chamam o `claude -p` pela sua assinatura):

```bash
APONTIQ_CACHE_DIR="$(mktemp -d)" npm run dev -- status 42 --repo dono/nome --no-classify
```

## Testes e verificações

```bash
npm test                 # node:test em test/**/*.test.ts
npm run typecheck        # tsc --noEmit em src/ e test/
npm run build            # gera dist/
npm run smoke            # empacota, instala o tarball num projeto temporário e roda o apontiq instalado
npm pack --dry-run       # lista o que vai para o npm: só o build, o package.json, os dois READMEs e a licença
```

Um arquivo só: `node --disable-warning=ExperimentalWarning --test test/closure.test.ts`.

O CI roda typecheck, testes, build e smoke em cada PR. Nenhum teste chama a rede, o GitHub ou um modelo de verdade: a orquestração é testada com fakes de GraphQL e de classificador, e as fixtures usam dados inventados (`acme/api`). Dados de repositórios reais (PRs, comentários, relatórios) nunca entram neste repositório, que é público.

## Código

As regras de código, as proteções do `--run` e dos classificadores e o vocabulário estão no [`AGENTS.md`](AGENTS.md), que vale para pessoas e agentes e que o [`CLAUDE.md`](CLAUDE.md) importa. Regras por área, skills e o hook do Claude Code ficam em `.claude/`. O essencial:

- Só sintaxe que o type stripping apaga: nada de `enum`, `namespace` ou parameter properties. Imports relativos com extensão `.ts` e `import type` para tipos.
- Nenhuma dependência de runtime sem uma ADR em `docs/adr/`.
- Mensagens ao usuário em pt-BR. Use os termos do [`GLOSSARY.md`](GLOSSARY.md) (achado, fechamento, grave…).
- Saídas `--json` só ganham campos; renomear ou remover um campo sobe a `schemaVersion`.
- Decisão técnica difícil de reverter vira ADR em `docs/adr/NNNN-slug.md`, com numeração sequencial.

```
src/
  cli.ts, main.ts          entrada e registro de comandos
  commands/                um módulo por comando + contexto e helpers comuns
  config.ts, git.ts        .apontiq.json e acesso ao git
  child-env.ts             ambiente dos processos filhos, sem tokens do GitHub nem chaves de API
  github/                  GraphQL (token, retry), REST, PRs mergeados, PR aberto, remote origin
  classify/                prompt + schema, adaptadores claude -p e codex exec, fábrica, lotes, cache de classificação
  domain/                  funções puras: taxonomia, fechamento, priors, review previsto, Regras do time
  rules/                   Regras do time a partir do histórico git do clone local
  report/                  agregados e markdown do relatório e dos briefs
  agent/run.ts             o --run: entrega o brief ao agente, que só edita arquivos
  init/templates.ts        o que o init escreve no repositório
  action/                  a GitHub Action (status --post em cada PR)
  store/cache.ts           cache por repositório fora do repo
test/                      um arquivo por área, com fakes de GitHub e do classificador
site/                      documentação (VitePress), publicada no GitHub Pages
```

## Documentação

Mudança de comportamento atualiza os dois READMEs, `README.md` e `README.pt-BR.md` (se tocar no essencial), e a página do comando em `site/`, nas duas línguas: o inglês na raiz e o pt-BR em `site/pt-BR/`. O site é publicado em <https://apontiq.com/> a cada merge na `main`; para ver localmente:

```bash
cd site
npm ci
npm run dev       # http://localhost:5173/
npm run build     # falha com link quebrado entre páginas
```

A identidade visual fica em `.github/assets/brand/` (veja o [README da pasta](.github/assets/brand/README.md)). O GIF do README sai de `.github/assets/demo.tape`: `vhs .github/assets/demo.tape`, com dados inventados e sem rede.

## Branch, commit e PR

- **Issue primeiro.** O trabalho é planejado em issues: specs com o rótulo `spec` e tickets como sub-issues.
- **Branch:** `<tipo>/<issue>-<slug>`, saindo da `main`, com `feat`, `fix`, `docs`, `chore` ou `refactor`. Exemplos: `feat/13-preflight`, `fix/77-reply-guard`.
- **Commits:** mensagens curtas em inglês, no imperativo, uma mudança por commit. Exemplo: `Add path priors to scan report`.
- **Título do PR:** `[#<issue>] <tipo>: <o que muda, em inglês>`. Exemplo: `[#77] fix: let reply record a decision on threads resolved or changed without one`.
- **Descrição do PR:** em pt-BR, começando com `Closes #<issue>` (ou `Refs #<issue>`, quando o PR não fecha a issue), com as seções Por que, O que muda, Como revisar e Verificação. O [template](.github/pull_request_template.md) traz o checklist.
- O merge é por squash, com o número do PR no fim do título.

## Release

Uma versão sai de uma tag. O workflow `.github/workflows/release.yml` roda typecheck, testes, build e o smoke do pacote, publica no npm e cria a release no GitHub com a seção do CHANGELOG.

1. Ajuste `version` no `package.json` (por exemplo `0.2.0`).
2. No `CHANGELOG.md`, mova o que está em `[Não lançado]` para uma seção `## [0.2.0] - AAAA-MM-DD`. Sem essa seção o workflow falha.
3. Troque a tag dos exemplos da Action (`douglaskurotaki/apontiq@v…`) no `README.md`, no `README.pt-BR.md`, em `site/github-action.md` e em `site/pt-BR/github-action.md` pela versão nova. O `test/action-docs.test.ts` falha enquanto ela não bater com o `package.json`.
4. Faça o commit, abra o PR e, depois do merge, marque a tag: `git tag v0.2.0 && git push origin v0.2.0`. A tag precisa ser `v` mais a versão do `package.json`, senão o workflow falha.
5. Num PR de docs, troque o SHA do exemplo "fixar pelo commit" de `site/github-action.md` e de `site/pt-BR/github-action.md` pelo commit da tag nova (`git rev-parse 'v0.2.0^{commit}'`) e o comentário pela versão nova.

As tags `vX.Y.Z` não se movem nem se apagam: um ruleset do repositório bloqueia, e as releases são imutáveis. Uma versão errada se corrige com outra.

**Tag maior `v1`.** Existe só a partir da 1.0.0, para quem usa `douglaskurotaki/apontiq` com `@v1` receber as versões compatíveis sem trocar a referência. Na 0.x não há tag maior, porque uma minor ainda pode mudar o comportamento. Depois que o workflow de cada versão 1.x.y terminar verde, mova a `v1` para o mesmo commit:

```bash
git fetch origin --tags
git tag -f v1 'v1.2.3^{commit}'
git push --force origin refs/tags/v1
```

A `v1` não dispara o `release.yml`, cujo gatilho é `v*.*.*`, e fica fora do ruleset das tags de versão, por isso pode andar. Ela não tem Release própria. Uma versão incompatível (2.0.0) cria a `v2`, e a `v1` para na última 1.x.

**Publicação sem token.** O npm aceita o `release.yml` deste repositório pelo OIDC do GitHub (trusted publishing): nenhum token fica guardado em secret, e cada versão publicada sai com atestado de proveniência. A relação de confiança é criada uma vez, por quem mantém o pacote no npm, com 2FA ligado na conta e npm 11.15.0 ou mais novo (o Node 24.0 vem com o 11.3):

```bash
npm install -g npm@11   # o npm trust pede 11.15.0 ou mais novo
npm trust github apontiq --file release.yml --repo douglaskurotaki/apontiq --allow-publish
```

Ela aponta para o arquivo pelo nome: renomear o `release.yml` quebra a publicação. Uma versão que já está no npm é pulada com um aviso, e a release no GitHub sai do mesmo jeito.

## Conduta

Quem participa segue o [Código de Conduta](CODE_OF_CONDUCT.md).

O código do Apontiq v1 (o visualizador de reviews colados) saiu do repositório e continua no histórico do git, até o commit `59a7a35`.

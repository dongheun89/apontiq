# Começar

Do zero até o primeiro PR com todos os achados decididos.

## Requisitos

- Node 24 ou mais novo.
- Acesso ao repositório no GitHub: login do [`gh`](https://cli.github.com) ou `GH_TOKEN`/`GITHUB_TOKEN`. Leitura basta para o `scan`, o `preflight` e o `status`. O `reply` e o `status --post` escrevem no PR, então o token precisa também de escrita em pull requests (`reply`) e em commit statuses (`status --post`).
- Para classificar: [Claude Code](https://claude.com/claude-code) logado com a sua conta (padrão, `claude -p`, assinatura Pro ou Max) ou [Codex CLI](https://github.com/openai/codex) logado com o ChatGPT (`--classifier codex`, `codex exec`). Nos dois casos usa a sua assinatura, não créditos de API, a não ser que você peça uma [chave de API](/pt-BR/guia/privacidade#modo-api-key) com `--classifier-auth api-key` ou `"auth": "api-key"` dentro de `classifier` no `.apontiq.json`.
- `git`: o `preflight`, o `init` e as Regras do time leem o clone local.

## Instalação

```bash
npm install -g apontiq
apontiq --version
```

Para experimentar sem instalar, use o `npx` (o Node 24 continua sendo requisito):

```bash
npx apontiq@latest scan --no-classify
```

O pacote não tem dependências de runtime e leva só o build (`dist/`), o `package.json`, o README e a licença. As mudanças ficam no [`CHANGELOG.md`](https://github.com/douglaskurotaki/apontiq/blob/main/CHANGELOG.md). Licença: [MIT](https://github.com/douglaskurotaki/apontiq/blob/main/LICENSE).

**Pelo código-fonte.**

```bash
git clone https://github.com/douglaskurotaki/apontiq.git
cd apontiq
npm ci
npm run build
npm link            # deixa o comando `apontiq` disponível
```

Sem build, direto do código: `npm run dev -- scan --repo dono/nome`.

## Comece em 5 minutos

**1. Veja o diagnóstico do seu repositório.** Lê os PRs mergeados dos últimos 6 meses e classifica as threads de review pela sua assinatura.

```bash
cd ~/codigo/meu-repo
apontiq scan --model haiku --out diagnostico.md
```

Com o Codex no lugar do Claude Code, troque o classificador e tire o `--model haiku`, que é um modelo do Claude: `apontiq scan --classifier codex --out diagnostico.md`.

O relatório segue o [idioma](/pt-BR/comandos/#idioma) da CLI: pt-BR com locale `pt*`, inglês nos outros.

**2. Prepare o repositório para os agentes.** Cria o `.apontiq.json`, a skill do Claude Code e um bloco no AGENTS.md. Versione os três.

```bash
apontiq init --dry-run      # mostra o que vai criar
apontiq init
# com o Codex: defina "classifier": { "provider": "codex" } no .apontiq.json agora
git add .apontiq.json .claude/skills/apontiq AGENTS.md
git commit -m "Prepara o repositório para o Apontiq"
```

Com o Codex, edite o `.apontiq.json` antes do `git add`, como diz o comentário, para a configuração entrar no commit de todos os clones. O `--classifier` só vale no comando em que é passado; sem ele, o `status` e o `resolve` usam o provedor do `.apontiq.json`, que é o Claude Code quando o arquivo não diz outro ([Configuração](/pt-BR/guia/configuracao)).

**3. Feche o ciclo de um PR.**

```bash
apontiq preflight                     # antes de abrir o PR: o review previsto para o diff
gh pr create                          # abra o PR e espere o review
apontiq status                        # achados do PR da branch atual, pendentes primeiro
apontiq resolve                       # brief com os pendentes, para o seu agente
# corrija, faça commit e push
apontiq reply a-94181a2 --sha 3f9c2ab                   # registra a correção na thread
apontiq reply a-b252de6 --refuse "fora do escopo"       # ou a recusa, com motivo
apontiq status --post                 # publica o commit status apontiq/fechamento
```

Com a skill do `init`, o Claude Code roda o `preflight`, o `resolve` e o `reply` sozinho. Num repositório com poucos PRs mergeados, o `preflight` diz que ainda não há histórico para prever temas; o resto funciona igual.

**4. Opcional: a Action.** Para publicar o `apontiq/fechamento` em cada PR sem rodar nada na máquina, copie o workflow da [GitHub Action](/pt-BR/github-action).

## Próximos passos

- [Como funciona](/pt-BR/guia/como-funciona): o ciclo, os estados de um achado e o que é grave.
- [Comandos](/pt-BR/comandos/): a referência de cada comando, com opções e exemplos de saída.
- [Dados e privacidade](/pt-BR/guia/privacidade): o que vai ao modelo, o que fica em cache e em nome de quem a CLI publica no GitHub.

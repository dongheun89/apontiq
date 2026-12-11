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

**Ou a skill como plugin do Claude Code.** Se você só usa o Claude Code, o plugin substitui o `init` para a skill. Instale-o para o repositório (escopo de projeto), a partir da raiz dele:

```bash
claude plugin marketplace add douglaskurotaki/apontiq --scope project
claude plugin install apontiq@apontiq --scope project
git add .claude/settings.json
git commit -m "Liga o plugin do Apontiq"
```

Os dois comandos gravam no `.claude/settings.json` do repositório: o primeiro declara o marketplace, e o segundo liga o plugin. Com o arquivo versionado, a skill vale só neste repositório, e cada colega roda o mesmo `claude plugin install` uma vez no próprio clone. Numa sessão do Claude Code, o `/plugin install apontiq` abre os detalhes do plugin, onde dá para escolher o mesmo escopo.

Para ter a skill em todos os repositórios que você abrir, instale-a para você (escopo de usuário) numa sessão do Claude Code. Aí a skill aparece também nos repositórios que não usam o Apontiq:

```
/plugin marketplace add douglaskurotaki/apontiq
/plugin install apontiq@apontiq
```

O plugin traz só a skill, em inglês: o mesmo texto que o `init` grava com a CLI em inglês. Para a skill em pt-BR, use o `init` com a CLI em pt-BR. Sem o `init`, a CLI usa os padrões da [configuração](/pt-BR/guia/configuracao), e o Codex e os outros agentes ficam sem o bloco do AGENTS.md. Fique com o plugin ou com a skill do `init`, não com os dois, ou o Claude Code carrega as mesmas instruções duas vezes. Para pegar uma skill mais nova: `/plugin marketplace update apontiq`.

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

Com a skill, do `init` ou do plugin, o Claude Code roda o `preflight`, o `resolve` e o `reply` sozinho. Num repositório com poucos PRs mergeados, o `preflight` diz que ainda não há histórico para prever temas; o resto funciona igual.

**4. Opcional: a Action.** Para publicar o `apontiq/fechamento` em cada PR sem rodar nada na máquina, copie o workflow da [GitHub Action](/pt-BR/github-action).

## Próximos passos

- [Como funciona](/pt-BR/guia/como-funciona): o ciclo, os estados de um achado e o que é grave.
- [Comandos](/pt-BR/comandos/): a referência de cada comando, com opções e exemplos de saída.
- [Dados e privacidade](/pt-BR/guia/privacidade): o que vai ao modelo, o que fica em cache e em nome de quem a CLI publica no GitHub.

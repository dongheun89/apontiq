<p align="center">
  <a href="https://apontiq.com/pt-BR/">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/douglaskurotaki/apontiq/main/.github/assets/brand/banner-dark.pt-BR.svg">
      <source media="(prefers-color-scheme: light)" srcset="https://raw.githubusercontent.com/douglaskurotaki/apontiq/main/.github/assets/brand/banner-light.pt-BR.svg">
      <img alt="Apontiq: o review que aprende e fecha. Ciclo scan, preflight, status, resolve e reply." src="https://raw.githubusercontent.com/douglaskurotaki/apontiq/main/.github/assets/brand/banner-light.pt-BR.svg" width="100%">
    </picture>
  </a>
</p>

<p align="center"><a href="README.md">English</a> · <b>Português</b></p>

<p align="center">
  <a href="https://www.npmjs.com/package/apontiq"><img alt="Versão no npm" src="https://img.shields.io/npm/v/apontiq?color=8B7CFF&label=npm"></a>
  <a href="https://github.com/douglaskurotaki/apontiq/actions/workflows/ci.yml"><img alt="Estado do CI" src="https://github.com/douglaskurotaki/apontiq/actions/workflows/ci.yml/badge.svg?branch=main"></a>
  <a href="https://github.com/douglaskurotaki/apontiq/blob/main/LICENSE"><img alt="Licença MIT" src="https://img.shields.io/npm/l/apontiq?color=34D399"></a>
  <a href="https://nodejs.org"><img alt="Node 24 ou mais novo" src="https://img.shields.io/node/v/apontiq"></a>
  <a href="https://scorecard.dev/viewer/?uri=github.com/douglaskurotaki/apontiq"><img alt="OpenSSF Scorecard" src="https://api.scorecard.dev/projects/github.com/douglaskurotaki/apontiq/badge"></a>
  <a href="https://www.bestpractices.dev/projects/17995"><img alt="OpenSSF Best Practices" src="https://www.bestpractices.dev/projects/17995/badge"></a>
</p>

<p align="center">
  <a href="#por-que">Por que</a> ·
  <a href="#como-funciona">Como funciona</a> ·
  <a href="#instalação">Instalação</a> ·
  <a href="#começo-rápido">Começo rápido</a> ·
  <a href="#comandos">Comandos</a> ·
  <a href="#dados-e-privacidade">Privacidade</a> ·
  <a href="#roadmap">Roadmap</a> ·
  <a href="https://apontiq.com/pt-BR/">Documentação</a>
</p>

O Apontiq é uma CLI que lê o histórico de code review do seu repositório no GitHub, prevê o que os revisores vão apontar no próximo PR e acompanha cada apontamento até ter uma decisão. É para times que revisam com Claude Code, Codex e bots de review e não querem achado grave chegando ao merge sem resposta. Roda na sua assinatura do Claude Code ou do Codex, sem servidor e sem crédito de API.

<p align="center">
  <img alt="Terminal com o Apontiq num PR de exemplo: o preflight prevê os temas do diff, o status lista os achados com um grave pendente, o reply registra a correção e o status --post mostra o commit status que seria publicado." src="https://raw.githubusercontent.com/douglaskurotaki/apontiq/main/.github/assets/demo.gif" width="100%">
</p>
<p align="center"><sub>Dados inventados (<code>acme/api</code>). A gravação sai de <a href="https://github.com/douglaskurotaki/apontiq/blob/main/.github/assets/demo.tape"><code>.github/assets/demo.tape</code></a>, com o <a href="https://github.com/charmbracelet/vhs">VHS</a>.</sub></p>
<p align="center"><sub>Dados reais: no próprio repositório, 44 threads do CodeRabbit em 9 PRs, 93% corrigidas e 6,8% recusadas com motivo, nenhuma ignorada (<a href="https://apontiq.com/pt-BR/guia/como-funciona#no-proprio-apontiq">detalhes</a>).</sub></p>
<p align="center"><sub>Estudo aberto: o que aconteceu com 18.498 threads de review em 24 repositórios públicos que recebem review de bots (<a href="https://apontiq.com/pt-BR/estudo">método e números</a>).</sub></p>

## Por que

Cada sessão de agente enxerga um PR, numa passada só, e começa do zero. O Apontiq fica uma camada acima de qualquer revisor e olha para o que nenhuma sessão vê: **o histórico**.

- **O review não fecha.** Quantos achados terminam sem decisão no merge, inclusive os graves?
- **O review é previsível.** Os caminhos que um PR toca dizem que comentários ele vai receber.
- **O review não aprende.** A regra escrita no CLAUDE.md chega a quem revisa, não a quem escreve.

O Apontiq não é mais um revisor de IA e não pede nenhuma entrada manual.

## Como funciona

```mermaid
flowchart TB
  scan["apontiq scan<br/>diagnóstico do histórico"] --> preflight["apontiq preflight<br/>review previsto"]
  preflight --> pr["PR aberto<br/>agentes, bots e colegas revisam"]
  pr --> status["apontiq status<br/>achados e fechamento"]
  status --> resolve["apontiq resolve<br/>brief para o agente"]
  resolve --> reply["apontiq reply<br/>SHA ou recusa na thread"]
  reply -->|novo push ou review| status
  status -->|nada pendente| merge(["merge"])
  merge -.->|vira histórico| scan
```

O `scan` classifica cada thread de review dos PRs mergeados por tema e guarda o resultado num cache local. O `preflight` usa esse histórico para dizer ao agente, antes do PR, o que os caminhos do diff costumam receber. Depois do review, o `status` mostra o estado de cada achado (corrigido, recusado, resolvido ou alterado sem registro, pendente), o `resolve` entrega os pendentes ao agente e o `reply` registra cada decisão na thread. Os detalhes estão em [Como funciona](https://apontiq.com/pt-BR/guia/como-funciona).

## Instalação

```bash
npm install -g apontiq          # instala o comando apontiq
npx apontiq@latest --help       # ou roda sem instalar
```

Pelo código-fonte:

```bash
git clone https://github.com/douglaskurotaki/apontiq.git
cd apontiq
npm ci && npm run build && npm link
```

## Requisitos

- Node 24 ou mais novo.
- Acesso ao repositório no GitHub: login do [`gh`](https://cli.github.com) ou `GH_TOKEN`/`GITHUB_TOKEN`. Leitura basta, menos para o `reply` e o `status --post`, que escrevem no PR.
- Para classificar: [Claude Code](https://claude.com/claude-code) logado com a sua assinatura (padrão) ou [Codex CLI](https://github.com/openai/codex) logado com o ChatGPT (`--classifier codex`, ou `"classifier": { "provider": "codex" }` no `.apontiq.json` para todos os comandos). Sem assinatura, o `--classifier-auth api-key` (ou `"auth": "api-key"` dentro de `classifier`) classifica com a chave de API ou a conta do Bedrock, do Vertex ou do Foundry que estiver no ambiente, cobrado nela.

## Começo rápido

```bash
cd ~/codigo/meu-repo
apontiq scan --model haiku --out diagnostico.md   # 1. diagnóstico dos últimos 6 meses
apontiq init                                       # 2. .apontiq.json, skill do Claude Code e bloco no AGENTS.md

apontiq preflight                                  # 3. antes do PR: o review previsto para o diff
apontiq status                                     # 4. depois do review: os achados do PR
apontiq resolve                                    # 5. brief com os pendentes, para o seu agente
apontiq reply a-94181a2 --sha 3f9c2ab              # 6. registra a correção (ou --refuse "motivo")
```

Com a skill do `init`, o Claude Code roda o `preflight`, o `resolve` e o `reply` sozinho. A mesma skill vem também como plugin do Claude Code, sem o `init` e com a skill em inglês. Para o repositório em que você está, rode `claude plugin marketplace add douglaskurotaki/apontiq --scope project` e `claude plugin install apontiq@apontiq --scope project` e versione o `.claude/settings.json`. O passo a passo está em [Começar](https://apontiq.com/pt-BR/guia/comecar).

## Comandos

| Comando | O que faz |
|---|---|
| [`scan`](#scan) | Diagnóstico de review a partir dos PRs mergeados |
| [`init`](#init) | Prepara o repositório para o Claude Code e o Codex |
| [`preflight`](#preflight) | Review previsto para o diff local, antes de abrir o PR |
| [`status`](#status) | Achados e fechamento de um PR; publica o commit status `apontiq/fechamento` |
| [`resolve`](#resolve) | Brief com todos os achados pendentes, para o agente do dev |
| [`reply`](#reply) | Registra a decisão (SHA ou recusa) na thread de um achado |

`apontiq <comando> --help` mostra todas as opções. A referência completa, com exemplos de saída, está na [documentação](https://apontiq.com/pt-BR/comandos/).

A CLI fala inglês, ou pt-BR com locale `pt*`: decide primeiro o `APONTIQ_LANG`, depois `LC_ALL`, `LC_MESSAGES` e `LANG` (`APONTIQ_LANG=pt-BR apontiq status`). Com o sistema em pt-BR, nada muda. Os identificadores são os mesmos nos dois idiomas: os estados e os slugs de tema no `--json` (`corrigido`, `autorizacao-tenant`), o commit status `apontiq/fechamento` e o `.apontiq.json`. O detalhe está em [Idioma](https://apontiq.com/pt-BR/comandos/#idioma).

### `scan`

Mede o review dos PRs mergeados: quanto fecha, o quanto cada revisor (cada bot, os colegas, o autor do PR) é ouvido, sobre o que é, onde cada tema aparece, as Regras do time (CLAUDE.md, AGENTS.md, skills, `.claude/rules/`) e o efeito delas.

```bash
apontiq scan --since 90d --out diagnostico.md
apontiq scan --classifier codex      # classifica pelo Codex
apontiq scan --no-classify           # só o fechamento, sem chamar modelo
```

[Referência do `scan`](https://apontiq.com/pt-BR/comandos/scan)

### `init`

Cria o `.apontiq.json`, a skill `.claude/skills/apontiq/SKILL.md` e um bloco marcado no `AGENTS.md`. Nunca sobrescreve a configuração; rodar de novo só atualiza o bloco.

```bash
apontiq init --dry-run
apontiq init
```

[Referência do `init`](https://apontiq.com/pt-BR/comandos/init)

### `preflight`

Cruza os caminhos do diff com o histórico e escreve um brief para o agente: os temas que costumam ser apontados ali, a probabilidade histórica e exemplos. Sem `--run`, não chama a rede nem o modelo.

```bash
apontiq preflight
apontiq preflight --base develop --window 6m
apontiq preflight --run              # entrega o brief ao agente, que só edita arquivos
```

[Referência do `preflight`](https://apontiq.com/pt-BR/comandos/preflight)

### `status`

Lista os achados do PR com o estado, o tema, a marca de grave e as duplicatas agrupadas. Com `--post`, publica o commit status `apontiq/fechamento`: `failure` enquanto houver grave pendente.

```bash
apontiq status
apontiq status 42 --json
apontiq status --post --dry-run
```

[Referência do `status`](https://apontiq.com/pt-BR/comandos/status)

### `resolve`

Escreve, para o agente do dev, um brief com todos os achados que ainda pedem decisão, graves primeiro. O brief pede ao agente que avalie tudo, corrija num passe só e registre cada decisão com o `reply`.

```bash
apontiq resolve
apontiq resolve 42 --run codex
```

O `--run codex` pede o Codex 0.156.0 ou mais novo.

[Referência do `resolve`](https://apontiq.com/pt-BR/comandos/resolve) · [`--run`](https://apontiq.com/pt-BR/comandos/run)

### `reply`

Responde na thread com a sua conta, no formato que o `status` reconhece. Nunca resolve a thread.

```bash
apontiq reply a-94181a2 --sha 3f9c2ab
apontiq reply a-94181a2 --refuse "fora do escopo"
```

[Referência do `reply`](https://apontiq.com/pt-BR/comandos/reply)

### GitHub Action

Publica o `apontiq/fechamento` em cada PR, sem nada instalado na máquina do time, com `uses: douglaskurotaki/apontiq@v0.3.0` e, num secret opcional, uma chave da Claude API (para repositório de time) ou o token da assinatura (para um pessoal). A entrada `language` define o idioma da descrição do status e do log: `en` por padrão, ou `pt-BR`. O workflow completo está em [GitHub Action](https://apontiq.com/pt-BR/github-action), junto com o de [repositório público](https://apontiq.com/pt-BR/github-action#repositorio-publico), onde comentário de fora não pode rodar a classificação.

Este repositório usa o próprio Apontiq: o workflow [`apontiq.yml`](https://github.com/douglaskurotaki/apontiq/blob/main/.github/workflows/apontiq.yml) publica o `apontiq/fechamento` em cada PR aberto de uma branch daqui, como no [#108](https://github.com/douglaskurotaki/apontiq/pull/108). Como o repositório é público, o job só roda nos eventos de quem tem acesso e de apps instalados, e pula o PR de fork, como no workflow de [repositório público](https://apontiq.com/pt-BR/github-action#repositorio-publico).

## Configuração

Um `.apontiq.json` opcional na raiz do repositório muda os padrões; as flags têm precedência.

```json
{
  "classifier": { "provider": "claude", "model": "sonnet" },
  "graveThemes": ["n-mais-1"],
  "check": { "mode": "aviso" },
  "preflight": { "window": "90d", "minLift": 2, "minSupport": 3 },
  "run": { "agent": "claude" }
}
```

O cache fica fora do repositório, em `~/.cache/apontiq/<dono>/<nome>` (ou em `$XDG_CACHE_HOME/apontiq`, ou em `APONTIQ_CACHE_DIR`). Cada chave está em [Configuração](https://apontiq.com/pt-BR/guia/configuracao).

## Dados e privacidade

- **O que vai para o modelo.** Para classificar, o `scan`, o `status` e o `resolve` mandam ao seu Claude Code (ou Codex) o caminho do arquivo e o texto de cada thread: o comentário de abertura, as 3 respostas mais recentes e, se nenhuma for de pessoa, a resposta de pessoa mais recente, sem o login de quem escreveu. Dentro de um clone, o `scan` manda também o texto das Regras do time. Os arquivos do repositório e o diff não vão, mas um trecho de código escrito no próprio comentário, fora de `<details>`, vai junto com o texto. Com `--no-classify`, nada vai para classificar, mas o brief de um `--run` vai para o agente do mesmo jeito.
- **O que fica no cache local.** Em `~/.cache/apontiq/<dono>/<nome>`: os PRs lidos, a classificação de cada thread e de cada regra, e o registro das execuções do `preflight`. Nada é gravado no repositório analisado, a não ser pelo `init`, pelo agente de um `--run` e pelo `scan --out`, que grava o relatório onde você indicar.
- **Em nome de quem a CLI publica.** Só o `status --post` e o `reply` escrevem no GitHub, pela conta do token em uso (`GH_TOKEN`, `GITHUB_TOKEN` ou o login do `gh`). Na GitHub Action, o status sai como `github-actions[bot]`.
- **O que nunca sai.** As chaves de API (`ANTHROPIC_API_KEY`, `ANTHROPIC_AUTH_TOKEN`, `OPENAI_API_KEY`, `CODEX_API_KEY`), as variáveis que mandam o Claude Code para o Bedrock, o Vertex, o Foundry, o Claude Platform on AWS ou o Claude Models on Google Cloud, com as credenciais que as páginas deles documentam, as do perfil e da federação da Anthropic (`ANTHROPIC_PROFILE`, `ANTHROPIC_FEDERATION_RULE_ID`, `ANTHROPIC_ORGANIZATION_ID` e as que elas usam), as da identidade de workload do Codex (`OPENAI_FEDERATION_RULE_ID`, `OPENAI_IDENTITY_TOKEN_FILE`) e os tokens do GitHub saem do ambiente do modelo e do agente: por padrão a conta é a assinatura, e o texto dos comentários não alcança o GitHub. Só no modo api-key (`"auth": "api-key"` dentro de `classifier` no `.apontiq.json`, ou `--classifier-auth api-key`) o classificador mantém as credenciais do próprio provedor; o agente do `--run` nunca as recebe.

Para repositórios da empresa, confirme antes se pode enviar o texto do review à Anthropic ou à OpenAI. O detalhe está em [Dados e privacidade](https://apontiq.com/pt-BR/guia/privacidade).

## Roadmap

Os seis comandos e a GitHub Action estão entregues e testados. Os próximos passos:

| Item | Issue |
|---|---|
| Validar em escala: rodar num segundo repositório e medir os critérios de pronto | [#85](https://github.com/douglaskurotaki/apontiq/issues/85) |
| Duplicata semântica | [#86](https://github.com/douglaskurotaki/apontiq/issues/86) |
| Dados de produção sob demanda | [#87](https://github.com/douglaskurotaki/apontiq/issues/87) |
| Painel web | [#88](https://github.com/douglaskurotaki/apontiq/issues/88) |
| GitHub App com servidor (adiado, [ADR-0009](https://github.com/douglaskurotaki/apontiq/blob/main/docs/adr/0009-sem-servidor-por-enquanto.md)) | [#10](https://github.com/douglaskurotaki/apontiq/issues/10) |

O que muda a cada versão fica no [CHANGELOG](https://github.com/douglaskurotaki/apontiq/blob/main/CHANGELOG.md).

## Contribuindo

Issues e PRs são bem-vindos. O [CONTRIBUTING](https://github.com/douglaskurotaki/apontiq/blob/main/CONTRIBUTING.md) explica como rodar localmente, os testes e as convenções de branch e de commit. Para começar, veja as issues com [`good first issue`](https://github.com/douglaskurotaki/apontiq/issues?q=is%3Aopen+label%3A%22good+first+issue%22). Dúvidas e ideias vão para as [Discussions](https://github.com/douglaskurotaki/apontiq/discussions). Vulnerabilidades vão por relato privado, como diz o [SECURITY](https://github.com/douglaskurotaki/apontiq/blob/main/SECURITY.md). Quem participa segue o [Código de Conduta](https://github.com/douglaskurotaki/apontiq/blob/main/CODE_OF_CONDUCT.md).

## Licença

[MIT](https://github.com/douglaskurotaki/apontiq/blob/main/LICENSE) © Douglas Kurotaki

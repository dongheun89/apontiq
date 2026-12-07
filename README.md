# Apontiq

O review que aprende e fecha.

Hoje quase todo code review é feito por agentes: o revisor roda Claude Code ou Codex e o agente posta comentários no PR; o agente do autor aplica as correções; bots comentam no mesmo PR. Cada sessão enxerga um PR, numa passada só, e começa do zero. O Apontiq fica uma camada acima de qualquer revisor e olha para o que nenhuma sessão vê: **o histórico**.

- **O review não fecha.** Quantos achados terminam sem decisão no merge, inclusive os graves?
- **O review é previsível.** Os caminhos que um PR toca dizem que comentários ele vai receber.
- **O review não aprende.** A regra escrita no CLAUDE.md chega a quem revisa, não a quem escreve.

O Apontiq não é mais um revisor de IA e não exige nenhuma entrada manual. O desenho completo está em [`docs/product/2026-12-06-apontiq-v2-mvp.md`](docs/product/2026-12-06-apontiq-v2-mvp.md).

## Status

Primeira fase (M1): `apontiq scan`, o diagnóstico de review de um repositório. Em seguida, `apontiq preflight`, o review previsto para o diff local antes de abrir o PR. Os próximos comandos são o fechamento de PR (`status`) e a resolução em lote (`resolve`).

## Requisitos

- Node 24 ou mais novo.
- Acesso de leitura ao repositório no GitHub: login do [`gh`](https://cli.github.com) ou `GH_TOKEN`/`GITHUB_TOKEN`.
- Para classificar: [Claude Code](https://claude.com/claude-code) logado com a sua conta (padrão, `claude -p`, assinatura Pro ou Max) ou [Codex CLI](https://github.com/openai/codex) logado com o ChatGPT (`--classifier codex`, `codex exec`). Nos dois casos usa a sua assinatura, não créditos de API.

## Uso

```bash
npm install
npm run build
npm link            # deixa o comando `apontiq` disponível

cd ~/codigo/meu-repo
apontiq scan                          # últimos 6 meses do remote origin
apontiq scan --since 90d --out diagnostico.md
apontiq scan --repo dono/nome --max-prs 100 --model haiku
apontiq scan --classifier codex       # classifica pelo Codex em vez do Claude
apontiq scan --no-classify            # só o fechamento, sem chamar o classificador
```

Sem build, direto do código: `npm run dev -- scan --repo dono/nome`.

| Opção | Padrão | O que faz |
|---|---|---|
| `--repo <dono/nome>` | remote `origin` | Repositório analisado |
| `--since <janela>` | `6m` | `90d`, `6w`, `6m` ou `AAAA-MM-DD` |
| `--max-prs <n>` | todos | Limita os PRs lidos, dos mais novos para os mais antigos |
| `--classifier <nome>` | `claude` | `claude` (`claude -p`) ou `codex` (`codex exec`) |
| `--model <modelo>` | `sonnet` no claude; o do próprio codex no codex | Modelo do classificador (`haiku`, `sonnet`, `opus`… no Claude) |
| `--batch-size <n>` | `30` | Threads por chamada ao classificador |
| `--concurrency <n>` | `2` | Chamadas em paralelo |
| `--reclassify` | — | Classifica de novo o que já está no cache |
| `--no-classify` | — | Não chama o classificador; mostra só o fechamento |
| `--json` | — | Relatório em JSON |
| `--out <arquivo>` | stdout | Grava o relatório num arquivo |

Para referência de tempo: 80 PRs de um repositório público grande deram 289 threads, classificadas em cerca de 1 minuto.

## O que o relatório mostra

**Fechamento.** É o estado de cada achado (thread de review) no merge, por tipo de revisor: bot, colega ou o próprio autor do PR (self-review).

| Estado | Como é detectado |
|---|---|
| Corrigido | Uma resposta cita um commit do PR (SHA ou link), ou o classificador lê na resposta que a correção foi feita |
| Recusado | A resposta recusa ou adia, com motivo |
| Resolvido sem registro | Thread resolvida sem resposta com decisão |
| Alterado sem registro | O código da linha mudou (thread desatualizada) sem resposta com decisão |
| Ignorado | Nada disso: sem decisão, sem resolver e com o código intocado |

**Achados graves ignorados.** São os temas de autorização/tenant, segredo ou dado sensível, quebra de contrato, corrida/lock, transação/efeito colateral, nil/caso de borda e validação de entrada. O relatório traz o link de cada PR onde algum deles foi ignorado.

**Temas.** O tema de cada achado vem de uma taxonomia de 26 temas (`src/domain/taxonomy.ts`). O que não se encaixa vira um rótulo novo sugerido.

**Review previsto por caminho.** Lista os temas que aparecem pelo menos 2× mais num diretório do que no repositório todo, por exemplo "em `db/migrate`, 64% das threads são sobre migration". O caminho precisa de pelo menos 10 threads, e o tema de pelo menos 3. É a base do `apontiq preflight`.

## Review previsto: `apontiq preflight`

Antes de abrir o PR, o `preflight` lê os arquivos que a branch muda em relação à base e cruza os caminhos com o histórico de review do cache do `scan`. A saída é um brief escrito para o agente do dev (Claude Code, Codex): os temas que costumam ser apontados nesses caminhos, a probabilidade histórica de cada um, o que verificar e até dois comentários passados do mesmo caminho como exemplo (limpos, curtos e sem nome de autor).

```bash
apontiq scan --since 6m             # uma vez, para ter o cache com temas
apontiq preflight                   # diff da branch atual contra a branch padrão do origin
apontiq preflight --base develop --window 6m
apontiq preflight --json            # para o agente ou uma automação
```

| Opção | Padrão | O que faz |
|---|---|---|
| `--repo <dono/nome>` | remote `origin` | Repositório do cache usado |
| `--base <ref>` | branch padrão do origin (`origin/HEAD`), ou `origin/main` | Base do diff: conta a partir do merge-base com ela |
| `--window <janela>` | `90d` | Histórico considerado: `90d`, `6w`, `6m` ou `AAAA-MM-DD` |
| `--json` | — | Brief em JSON |

Como funciona:

- **Diff:** arquivos mudados entre o merge-base com a base e a árvore de trabalho, incluindo mudanças não commitadas e arquivos novos não ignorados. Os caminhos são cortados em prefixos de até 3 diretórios, como no relatório do scan.
- **Previsão:** um tema entra quando aparece pelo menos 2× mais no prefixo do que no repositório todo (lift), com pelo menos 3 threads do tema no prefixo e 10 no prefixo, contando só os PRs mergeados na janela. A probabilidade histórica é a fatia das threads do prefixo que tiveram aquele tema.
- **Sem rede e sem LLM:** só lê o git local e o cache. Sem cache do scan, o comando sai com erro e manda rodar `apontiq scan` primeiro. Quando nenhum tema passa do corte, o brief diz isso em uma linha.
- **Registro:** cada execução grava branch, head SHA, base, temas previstos e horário em `preflight-runs.json`, no cache do repositório (fora do repositório analisado). É o que vai permitir medir se os temas previstos caíram no review.

Exemplo de saída:

```markdown
# Review previsto: feat/indice-email

Brief do Apontiq para o agente que vai abrir o PR de `feat/indice-email` em acme/api (base `origin/main`, 3 arquivo(s) no diff).

Histórico usado: 42 PRs mergeados desde 08/09/2026, 310 threads classificadas.

Os caminhos que este diff toca costumam receber os temas de review abaixo. Antes de abrir o PR, verifique cada um no diff e corrija o que encontrar. Um tema previsto não é um defeito confirmado: se ele não se aplica a este diff, siga em frente sem mudar nada.

## 1. `migration-schema` em `db/migrate`

- **Probabilidade histórica:** 60% das threads em `db/migrate` (12 de 20), 7,5× a média do repositório.
- **O que verificar:** migration perigosa (lock em tabela grande, alteração não instantânea), schema editado à mão, índice faltando.
- **Arquivos do diff:** `db/migrate/20261201_add_email_index.rb`
- **Comentários passados nesse caminho:**

  > Esse índice em `users` sem `algorithm: :concurrently` trava a tabela durante o deploy.

  > A coluna nova com default em tabela grande reescreve a tabela inteira; separe em duas migrations.
```

O `--json` traz os mesmos dados, com estas chaves estáveis: `repo`, `branch`, `headSha`, `base`, `mergeBase`, `since`, `until`, `history`, `cut`, `files` e `predictions` (cada uma com `theme`, `description`, `grave`, `prefix`, `files`, `share`, `lift`, `threads`, `prefixThreads`, `examples` e `rules`). O campo `rules` fica vazio por enquanto: é o lugar das regras do time ligadas ao tema.

## Configuração

Um `.apontiq.json` opcional na raiz do repositório muda os padrões. As flags têm precedência sobre ele.

```json
{
  "classifier": { "provider": "claude", "model": "sonnet" },
  "graveThemes": ["n-mais-1"],
  "check": { "mode": "aviso" },
  "preflight": { "window": "90d", "minLift": 2, "minSupport": 3 }
}
```

| Chave | Padrão | O que faz |
|---|---|---|
| `classifier.provider` | `claude` | `claude` ou `codex` |
| `classifier.model` | `sonnet` no claude; o do próprio codex no codex | Modelo do classificador |
| `graveThemes` | `[]` | Temas que este time também trata como graves, além dos da taxonomia |
| `check.mode` | `aviso` | `aviso` ou `bloqueio`, para o check de fechamento |
| `preflight.window` | `90d` | Janela do histórico do `preflight` (a flag `--window` tem precedência) |
| `preflight.minLift` | `2` | Lift mínimo para um tema entrar no review previsto |
| `preflight.minSupport` | `3` | Mínimo de threads do tema no caminho |

## Privacidade e custo

- **Nada é gravado no repositório analisado.** O cache fica em `~/.cache/apontiq/<dono>/<nome>`, ou em `$XDG_CACHE_HOME`, ou em `APONTIQ_CACHE_DIR`. Lá ficam os PRs lidos, as classificações e o registro das execuções do `preflight`. Rodar de novo só classifica as threads novas.
- **O texto dos comentários vai para a Anthropic pelo seu Claude Code** (ou para a OpenAI, com `--classifier codex`), como em qualquer uso dessas ferramentas. Para repositórios da empresa, confirme antes se isso é permitido.
- **A chamada `claude -p` roda isolada.** Ela usa `--safe-mode` (sem CLAUDE.md, skills, hooks ou MCP) e `--tools ""`, a partir de um diretório temporário.
- **A chamada `codex exec` também roda isolada.** Ela usa `--sandbox read-only`, `--ephemeral`, `--ignore-user-config` e `--ignore-rules`, a partir de um diretório temporário.
- **A conta usada é sempre a assinatura.** O Apontiq tira `ANTHROPIC_API_KEY` (e `OPENAI_API_KEY` e `CODEX_API_KEY`, no Codex) do ambiente dessa chamada, para que ela não seja cobrada como uso de API.

## Desenvolvimento

```bash
npm install
npm test            # node:test, roda os .ts direto (type stripping do Node 24)
npm run typecheck   # tsc --noEmit
npm run build       # gera dist/; necessário para publicar, porque o Node não remove tipos dentro de node_modules
```

Não há dependências de runtime; `typescript` e `@types/node` são só de desenvolvimento.

```
src/
  cli.ts, main.ts          entrada e registro de comandos
  commands/                um módulo por comando (scan, preflight) + contexto e helpers comuns
  config.ts, git.ts        .apontiq.json e acesso ao git
  github/                  GraphQL (token, retry), PRs mergeados, PR aberto, remote origin
  classify/                prompt + schema, adaptadores claude -p e codex exec, fábrica, lotes, cache de classificação
  domain/                  tipos, taxonomia, regras de fechamento, janela de tempo, priors por caminho, review previsto
  report/                  agregados (fechamento, temas) e markdown do relatório e do brief
  store/cache.ts           cache por repositório fora do repo
test/                      um arquivo por área, com fakes de GitHub e do classificador
```

Convenções de contribuição: [`AGENTS.md`](AGENTS.md). Arquitetura para agentes: [`CLAUDE.md`](CLAUDE.md). Vocabulário do domínio: [`GLOSSARY.md`](GLOSSARY.md). Decisões: [`docs/adr/`](docs/adr/). O trabalho é planejado em issues do GitHub: specs com o rótulo `spec` e tickets como sub-issues. O CI roda typecheck, testes e build em cada PR.

O código do Apontiq v1 (o visualizador de reviews colados) saiu do repositório e continua no histórico do git, até o commit `59a7a35`.

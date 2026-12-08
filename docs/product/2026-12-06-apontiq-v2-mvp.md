# Apontiq v2 — desenho do MVP

- **Data:** 2026-12-06
- **Status:** M1 (`apontiq scan`) implementado. Código v1 removido; as decisões estão na seção 12. O estado em 2026-12-07 está na seção 14.
- **Substitui:** o Apontiq v1, um visualizador de reviews colados à mão. O v1 continua no histórico do git, até o commit `59a7a35`.

## 1. Problema

Hoje o code review é feito quase todo por agentes: um dev roda Claude Code ou Codex no terminal, o agente revisa e posta os comentários no PR, e o agente do autor aplica as correções. Bots revisores comentam no mesmo PR. Cada sessão de agente enxerga um PR, numa passada só, e começa do zero.

### Evidência: diagnóstico num repositório piloto

O piloto é um repositório Rails privado. A análise cobriu 971 PRs mergeados em 6 meses e 3.365 threads de review, com um aprofundamento de 100 PRs e 292 threads. Os dados do piloto não ficam neste repositório.

| Achado | Número |
|---|---|
| Comentários de IA errados (amostra detalhada) | ~1%. A qualidade do review **não** é o gargalo. |
| Threads causadas por falta da intenção do autor | ~3% |
| Threads que citam regra escrita ou que uma ferramenta determinística pegaria | 5% |
| Regra "comentário não afirma fato de outro arquivo sem spec" | **1,0% → 3,4%** das threads depois de entrar no CLAUDE.md (7,6% no último mês) |
| Regras de migration | 2,7% → 3,5% depois de entrarem no CLAUDE.md |
| PR que toca `db/migrate` | 64% das threads ali são sobre migration/schema |
| PR que toca `app/graphql/types` | 35% N+1, 15% quebra de contrato |
| PR que toca `app/graphql/mutations` | 15% autorização entre tenants (3,4× a média) |
| Threads sem nenhuma resposta | **30%** (bots 41%, colegas 25%, self-review 6%) |
| Threads de temas graves ignoradas (sem resposta, não resolvidas, código intocado) | 13%, em 57 PRs |
| PRs de quem faz self-review e fecha cada thread com SHA ou recusa explícita | 7% sem resposta, contra 35% no resto do time |

O que os números mostram:

1. **O review não aprende.** A regra escrita ensina quem revisa, não quem escreve. O comentário continua aparecendo, só que uma rodada depois.
2. **O review é previsível.** Os caminhos que o PR toca dizem quais comentários ele vai receber.
3. **O review não fecha.** Um terço dos achados termina sem decisão, inclusive achados graves.
4. **O antídoto já existe, mas é manual.** Quem faz self-review e fecha cada thread quase não perde achado.

## 2. Tese

**O review que aprende e fecha.** O Apontiq fica uma camada acima de qualquer revisor, seja humano, agente local ou bot, e não exige nenhuma entrada manual.

O Apontiq **não**:
- é mais um revisor de IA;
- tenta substituir a revisão de lógica de negócio (23% das threads, o review de verdade);
- audita alucinação de comentário;
- tem upload ou colagem de review.

## 3. Componentes

> **Ordem decidida (seção 12):** o piloto começa só com a CLI, em repositórios pessoais, sem instalar App. O que o App faria (fechamento, check) roda primeiro como comando da CLI, publicando pela conta do próprio dev. O desenho abaixo é o destino; o App entra depois da validação.

```
                ┌──────────────── GitHub ────────────────┐
  revisores ──► │  PR · threads · respostas · commits    │ ◄── check "Apontiq — fechamento"
  (agentes,     └───────────────┬────────────────────────┘
   bots, devs)          webhooks│                ▲ API
                                ▼                │
                     ┌─────────────────────┐     │
                     │  apontiq-server     │─────┘
                     │  (GitHub App)       │──► Claude API (classificação)
                     │  ledger · temas ·   │
                     │  priors por caminho │◄──┐
                     └─────────┬───────────┘   │ API do servidor
                               │ Postgres      │
                     ┌─────────┴───────────┐   │
                     │  apontiq (CLI)      │───┘
                     │  scan · preflight · │──► agente local do dev
                     │  status · resolve   │    (Claude Code / Codex)
                     └─────────────────────┘
```

### 3.1 GitHub App (`apontiq-server`)

**Eventos consumidos:** `pull_request` (opened, synchronize, closed), `pull_request_review`, `pull_request_review_comment`, `pull_request_review_thread` (resolved, unresolved) e `check_run` (rerequested).

**Permissões mínimas:**
- Pull requests: leitura;
- Contents: leitura (diff e histórico do CLAUDE.md/AGENTS.md);
- Checks: escrita;
- Metadata: leitura.

Responder threads pelo App fica fora do MVP.

**Pipeline de cada evento:**

```
upsert finding → classificar (tema, classe de gravidade) → atualizar estado de fechamento
              → candidatos a duplicata → recalcular check run do PR
```

### 3.2 CLI (`apontiq`)

| Comando | O que faz | Precisa do App? |
|---|---|---|
| `apontiq scan [--since 6m]` | Faz o backfill pela API do GitHub, classifica as threads em lote e gera o relatório de diagnóstico (o da seção 1, automatizado) | Não |
| `apontiq preflight` | Lê o diff contra a base e gera o brief de "review previsto" para o agente local | Não (usa o cache do `scan`); usa o App se existir |
| `apontiq status` | Mostra a lista de achados do PR da branch atual: pendentes, graves e duplicatas | Sim |
| `apontiq resolve` | Gera um brief com **todos** os achados pendentes para o agente resolver junto; `apontiq reply <id> --sha <sha>` / `--refuse "<motivo>"` registra a decisão na thread | Sim |
| `apontiq init` | Cria o `.apontiq.yml` e instala a integração com os agentes | Não |

**Integração com agentes, sem chamar LLM.** O `preflight` e o `resolve` não chamam LLM. Eles geram um brief em markdown ou JSON, e quem executa é o agente que o dev já usa. O `init` instala:
- uma skill para o Claude Code (`.claude/skills/apontiq/SKILL.md`), com a instrução "antes de abrir o PR, rode `apontiq preflight`; ao resolver review, rode `apontiq resolve`";
- o trecho equivalente no `AGENTS.md`, para o Codex.

A flag opcional `--run claude|codex` chama o agente sem interação (`claude -p` / `codex exec`).

Assim a ferramenta funciona com qualquer agente e não gera custo de LLM nesses comandos.

## 4. Modelo de dados (Postgres)

| Tabela | Campos principais |
|---|---|
| `repos` | `github_id`, `owner`, `name`, `installation_id`, `settings` (jsonb) |
| `pull_requests` | `repo_id`, `number`, `author`, `base_ref`, `head_sha`, `state`, `created_at`, `merged_at` |
| `findings` | `pr_id`, `thread_node_id`, `reviewer`, `reviewer_kind` (self, peer, bot), `path`, `line`, `body`, `created_at`, `theme`, `severity_class`, `state`, `decision_sha`, `decision_reason`, `decided_at`, `duplicate_of` |
| `finding_events` | `finding_id`, `kind` (reply, resolved, unresolved, outdated, merged), `at`, `payload` |
| `themes` | `slug`, `description`, `severity_class`, `origin` (seed, learned), `repo_id` (null = global), `taxonomy_version` |
| `rules` | `repo_id`, `source_path`, `text`, `added_at`, `commit_sha`, `theme` |
| `path_theme_stats` | `repo_id`, `path_prefix`, `theme`, `count`, `share`, `lift`, `window` (materialized view) |
| `preflight_runs` | `repo_id`, `branch`, `head_sha`, `predicted_themes`, `pr_id` (preenchido depois), para medir acerto |

### Estados de um achado

```
pendente ──► corrigido              (resposta cita SHA de commit do PR, ou o agente registrou via reply)
        ├──► recusado               (resposta recusa ou adia, com motivo)
        ├──► resolvido_sem_registro (thread resolvida sem resposta)
        └──► alterado_sem_registro  (thread ficou outdated sem resposta)
no merge: pendente ──► ignorado
```

A maior parte da detecção é mecânica: regex de SHA, flags `isResolved` e `isOutdated`. O LLM só entra para dizer se uma resposta ambígua é aceite ou recusa.

**Classe de gravidade:** vem do tema. São graves autorização/tenant, segredo ou dado sensível, quebra de contrato, corrida/lock, transação/efeito colateral, nil/caso de borda e validação de entrada. Cada repositório pode ajustar a lista no `.apontiq.yml`.

## 5. Classificação

### 5.1 Na CLI: `claude -p` com a assinatura do dev (implementado)

Sem custo de API: o `scan` classifica pelo Claude Code do próprio dev.

- **Uma chamada por lote** de 30 threads, sem estado:
  - `claude -p --safe-mode --tools "" --no-session-persistence --output-format json --model sonnet --effort low --system-prompt <taxonomia> --json-schema <schema>`;
  - as threads vão pelo stdin;
  - a resposta vem em `structured_output`.
- **O schema** tem `tema` (enum dos slugs + `outro`), `novo_rotulo` e `resposta` (`aceite`, `recusa`, `ambigua` ou `sem_resposta`).
- **Isolamento:**
  - `--safe-mode` desliga CLAUDE.md, skills, hooks e MCP do dev;
  - o cwd é um diretório temporário;
  - `ANTHROPIC_API_KEY` sai do ambiente, para a chamada não ser cobrada como API.
  - `--bare` não serve, porque ignora o login da assinatura.
- **Medido:** 289 threads de 80 PRs de um repositório público grande, em 10 lotes, levaram cerca de 1 minuto.
- **Cache:** fica em `~/.cache/apontiq/<dono>/<nome>`, com chave no node id da thread. Rodar de novo só classifica o que é novo ou o que foi classificado com outra versão da taxonomia.
- **Trocar de provedor:** basta implementar a interface `Classifier`. Codex (`codex exec`) e Claude API ficam para quando houver demanda.

### 5.2 No App: Claude API (futuro)

- **Uma chamada por achado**, com **structured outputs** (`output_config.format`). O JSON schema tem:
  - `tema`: enum com os slugs da taxonomia + `outro`;
  - `novo_rotulo`: string ou null;
  - `resposta`: `aceite`, `recusa`, `ambigua` ou `sem_resposta`.
- **A taxonomia vai no system prompt com `cache_control`.** O prefixo precisa passar do mínimo cacheável do modelo escolhido; abaixo disso o cache não acontece, sem erro. Conferir `usage.cache_read_input_tokens`.
- **O backfill (`scan`) usa a Message Batches API.** Custa 50% menos, e os resultados voltam fora de ordem, chaveados por `custom_id` = id do achado. Os webhooks usam chamada síncrona, porque o volume é baixo (dezenas de threads por dia) e o check de merge depende da classificação.
- **Modelo:** o padrão é `claude-opus-5-5` com `effort: low`. No Opus 5.5 o thinking não pode ser desligado; o effort é o controle. O modelo é configurável por rota.
  - Estimativa para o backfill do piloto (~3,4 mil threads em batch): **~US$ 10 com Opus 5.5**.
  - **Menos de US$ 1 com `claude-haiku-5-5`.** Trocar de modelo é decisão em aberto (seção 12).
- **Credenciais:**
  - no servidor, `ANTHROPIC_API_KEY`;
  - na máquina do dev, `ant auth login` (ou `ANTHROPIC_API_KEY`).
- **Taxonomia versionada.** A semente são os ~27 temas do piloto. Cada repositório pode aprender temas próprios a partir dos `novo_rotulo` recorrentes. Quando a versão muda, tudo é reclassificado em batch.

## 6. Review previsto (`preflight`)

1. Pega os prefixos de caminho do diff local (2 a 3 segmentos, por exemplo `app/graphql/types`).
2. Consulta `path_theme_stats` numa janela padrão de 90 dias. Seleciona temas com `lift ≥ 2` e suporte mínimo, ambos configuráveis.
3. Para cada tema previsto, monta no brief:
   - a probabilidade histórica;
   - até 2 comentários passados curtos, como exemplo;
   - as regras do time ligadas ao tema (tabela `rules`).
4. Registra a previsão em `preflight_runs`.
5. Quando o PR recebe review, compara os temas previstos com os temas reais.

O relatório acompanha, por tema, se ele caiu nos PRs que passaram por preflight. **Essa é a métrica do produto.**

## 7. Regras do time e o efeito delas

- Lê o histórico de commits do `CLAUDE.md`, do `AGENTS.md` e das skills do repositório. Extrai as regras adicionadas (linhas do diff), com data, e mapeia cada uma para um tema.
- O relatório mostra a fatia do tema antes e depois de cada regra, por exemplo: "a regra X entrou em 21/08; o tema passou de 1,0% para 3,4% das threads: não funcionou na hora de escrever o código".
- As regras ligadas a temas previstos entram no brief do `preflight`. A regra passa a ser cobrada **na escrita**, não só no review.

## 8. Fechamento e check de merge

- O check run "Apontiq — fechamento" fica:
  - `success` quando não há achado grave pendente;
  - `neutral` (modo aviso) ou `failure` (modo bloqueio) quando há. O modo é configurado no `.apontiq.yml`.
- O resumo do check lista os pendentes com link para cada thread.
- **Duplicatas:** são candidatas as threads do mesmo PR com o mesmo tema, o mesmo arquivo e linhas a até ±10 de distância. O check mostra o grupo como um item só. A confirmação semântica fica para a fase 2.
- A opção "Require conversation resolution before merging" do GitHub é complementar: ela é binária e não entende tema, gravidade nem duplicata.

## 9. Privacidade e implantação

- **CLI (fase atual):** não há servidor. O cache é local, fora do repositório analisado. O texto dos comentários vai para a Anthropic pelo Claude Code do dev, como em qualquer uso dele.
- **Self-hosted primeiro (App):** um serviço Node + Postgres, numa imagem Docker.
- **O que o servidor guarda:** texto dos comentários, caminhos, linhas e metadados do PR. Código-fonte não é guardado.
- **Retenção configurável:** dá para apagar o `body` depois da classificação e manter só tema e estado.
- **Classificar envia o texto dos comentários para a Claude API.** Cada time precisa aprovar isso antes de instalar.
- O `preflight` lê o diff só localmente.

## 10. Stack

- **Decidido:** Node 24 + TypeScript, com build só no publish.
- **A CLI não tem dependência de runtime.** Ela usa `fetch` para o GraphQL do GitHub, `node:child_process` para o `claude -p` e `node:util` (`parseArgs`) para os argumentos.
- **O App, quando vier,** usa `@anthropic-ai/sdk`, `@octokit/app` + `@octokit/webhooks` e `pg`.
- No desenvolvimento, o Node 24 roda `.ts` direto (type stripping), sem build. Testado neste ambiente: funciona, com um aviso de recurso experimental.
- Para **publicar a CLI no npm é preciso build**: o Node se recusa a fazer type stripping dentro de `node_modules` (também testado). A saída é `tsc` só no publish, ou JS com tipos em JSDoc.
- Para o MVP, um pacote só, com dois binários (`apontiq` e `apontiq-server`) e um núcleo compartilhado: taxonomia, classificação, regras de fechamento e priors por caminho.
- Testes com `node:test`, como hoje.

## 11. Fases

| Fase | Entrega | Critério de pronto |
|---|---|---|
| **M1** | `apontiq scan`: backfill, classificação em lote e relatório. **Feito**, exceto as regras do time (seção 7) | Rodar num **segundo** repositório e reproduzir (ou refutar) os achados da seção 1 |
| **M2** | `apontiq status [PR]`: lista de achados e fechamento de um PR aberto. `--post` publica um commit status `apontiq/fechamento` pela conta do dev, em modo aviso: `failure` quando há grave pendente, mas sem ser obrigatório na proteção de branch, então não bloqueia o merge. O App vem depois, com o mesmo núcleo | Nos repositórios pessoais, cai a fatia de achados graves sem decisão no merge |
| **M3** | `apontiq preflight` com medição | Temas previstos caem nos PRs que passaram por preflight, comparados com a linha de base |
| **M4** | `apontiq resolve` / `reply` | Menos rodadas de review por PR; menos cascatas de "a correção gera o próximo bug" |
| Depois | Dados de produção sob demanda (7% das threads da amostra se resolveram com eles), duplicata semântica, painel web | — |

O M1 vem primeiro porque é o mais barato, não exige instalar nada no GitHub e é o gancho para outros times: "rode no seu repositório e veja o seu diagnóstico".

## 12. Decisões (2026-12-06)

1. **Stack:** TypeScript, com build só no publish.
2. **Classificação:**
   - por enquanto pela assinatura do dev, via `claude -p`, sem gastar com API;
   - o modelo padrão é `sonnet` com `--effort low`, configurável por `--model`;
   - a Claude API fica para o App.
3. **Piloto:**
   - primeiro em repositórios pessoais, só com a CLI e sem instalar App;
   - o que precisar publicar no PR sai da conta do próprio dev;
   - repositórios pessoais ainda não têm threads de review, então o `scan` foi validado num repositório público.
   - A empresa entra depois.
4. **Check de merge:** modo aviso.

## 13. Transição do repositório (feita em 2026-12-06)

- Sem tag `legacy`: o v1 foi apagado por completo e continua só no histórico do git.
- `README.md`, `CLAUDE.md` e `AGENTS.md` foram reescritos para o v2.

## 14. Estado em 2026-12-07

As seções acima são o desenho de 2026-12-06 e ficam como estão. Esta seção registra o que saiu dele um dia depois. O uso de cada comando está no [README](../../README.md).

### Entregue, por comando

| Comando | O que saiu |
|---|---|
| `apontiq scan` | Fechamento por tipo de revisor, achados graves ignorados, temas, review previsto por caminho, Regras do time com o efeito antes e depois (seção 7), medição do preflight contra a linha de base (seção 6). Classificação pelo `claude -p` ou pelo `codex exec` (`--classifier codex`), as duas pela assinatura. Com isso a fase M1 fica completa, inclusive as regras do time |
| `apontiq init` | Cria o `.apontiq.json` (não `.apontiq.yml`, como dizem as seções 3.2 e 4), instala a skill do Claude Code e escreve um bloco marcado no AGENTS.md |
| `apontiq preflight` | Brief com os temas previstos, a probabilidade histórica, exemplos e as Regras do time ligadas ao tema ou que citam um caminho do diff. Cada execução fica registrada no cache para a medição do `scan` |
| `apontiq status` | Achados e fechamento de um PR, com duplicatas agrupadas e contagens por achado. Grave também quando o bot escreve a severidade mais alta (P0, Critical: [ADR-0007](../adr/0007-severidade-do-bot-como-sinal-de-grave.md)). `--json` estável (`schemaVersion: 2`). `--post` publica o commit status `apontiq/fechamento` pela conta do dev |
| `apontiq resolve` | Brief com todos os pendentes para o agente do dev |
| `apontiq reply` | Registra a decisão (`--sha` ou `--refuse`) na thread e avisa quando a thread já não pede resposta |
| `--run claude\|codex` | No `preflight` e no `resolve`: entrega o brief ao agente, que só edita arquivos ([ADR-0006](../adr/0006-run-so-edita.md)) |
| GitHub Action | `uses: douglaskurotaki/apontiq@<ref>` publica o `apontiq/fechamento` em cada PR, com cache de classificação e o token da assinatura opcional |
| Pacote e release | Tarball do `npm pack` com só o build, smoke no CI e workflow de release por tag. O pacote continua privado |

O que mudou em relação ao desenho:

- **Commit status no lugar do check run.** Sem App, o fechamento sai como commit status pela conta do dev ([ADR-0001](../adr/0001-cli-primeiro-sem-app.md)). Não há estado `neutral`: o modo aviso é um status fora da lista de obrigatórios, e o modo bloqueio é marcá-lo como obrigatório na proteção de branch.
- **A Action antecipa parte do App.** O fechamento em cada PR já roda sem nada na máquina do dev, sem servidor, publicando como `github-actions[bot]`. Em 2026-12-08 ela rodou de ponta a ponta no sandbox com o token da assinatura ([#37](https://github.com/douglaskurotaki/apontiq/issues/37)): classificou, publicou `failure` com o grave pendente e `success` depois de uma recusa e de um `reply --sha`.
- **O texto dos comentários é tratado como dado não confiável.** O `preflight` e o `resolve` dizem isso ao agente, e o `--run` não pode fazer commit, push nem responder no PR.

### Depende do dono

- **Primeira publicação no npm** ([#35](https://github.com/douglaskurotaki/apontiq/issues/35)). A licença é MIT e o pacote é público; falta o dono publicar a 0.1.0 da própria máquina, porque o npm só aceita trusted publishing para um pacote que já existe, e criar a relação de confiança com o `release.yml`. As versões seguintes saem da tag, sem token.

### Sem servidor por enquanto

O GitHub App ([#10](https://github.com/douglaskurotaki/apontiq/issues/10)) ficou adiado ([ADR-0009](../adr/0009-sem-servidor-por-enquanto.md)): a Action entrega o fechamento em cada PR de uma branch do próprio repositório, sem hospedagem e sem custo de API (em PRs de fork ela não publica o status). O desenho das seções 3.1, 4 e 5.2 continua sendo o destino quando aparecer um destes casos: um time que precise de instalação em um clique, muitos PRs de fork ou orçamento para classificar pela Claude API.

### Limites conhecidos

- **Pouco dado de review.** Os repositórios pessoais quase não têm threads, e o sandbox tem três PRs abertos e nenhum mergeado. O `status`, o `resolve`, o `reply` e o `init` foram conferidos ali; os priors por caminho, o efeito das Regras do time e a medição do preflight foram testados com fixtures, e só a classificação do `scan` rodou num repositório grande (o público da seção 5.1). Nada disso foi validado em escala.
- **Os critérios de pronto da seção 11 ainda não foram medidos.** Rodar num segundo repositório (M1), ver cair a fatia de graves sem decisão (M2), ver os temas previstos caírem (M3) e menos rodadas de review (M4) dependem de uso real ao longo de semanas.

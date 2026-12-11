# Apontiq: guia para agentes

O Apontiq é uma CLI publicada no npm (`apontiq`). Ela lê o histórico de code review de um repositório do GitHub e acompanha cada achado até uma decisão. É escrita em Node 24 + TypeScript, sem dependências de runtime. O produto fala pt-BR, e este repositório é público.

<!--
Para mantenedores: este é o arquivo comum a todos os agentes (Codex, Claude Code e outros). O CLAUDE.md o importa
com @AGENTS.md e guarda só o que é do Claude Code. Regras de uma área do código ficam em .claude/rules/, e
procedimentos em .claude/skills/. Os dois arquivos entram juntos no contexto de toda sessão do Claude, então
mantenha a soma abaixo de 200 linhas. Arquitetura e listas de pastas ficam de fora: o código e o CONTRIBUTING já as mostram.
-->

## Comandos

- `npm ci`: instala as dependências de desenvolvimento (`typescript` e `@types/node`).
- `npm test`: roda todos os testes com `node:test`, direto nos `.ts`.
- `node --disable-warning=ExperimentalWarning --test test/closure.test.ts`: roda um arquivo de teste só.
- `npm run typecheck`: roda o `tsc --noEmit` em `src/` e `test/`.
- `npm run dev -- <comando> [opções]`: roda a CLI a partir de `src/`, sem build.
- `npm run build`: gera `dist/`. Só é preciso para publicar, para o `npm link` e para o smoke.
- `npm run smoke`: empacota, instala o tarball num projeto temporário e roda o `apontiq` instalado.
- `npm pack --dry-run`: lista o que vai para o npm. Deve ser só `dist/`, `package.json`, `README.md`, `README.pt-BR.md` e `LICENSE`. O npm sempre leva os READMEs.
- Não há linter nem formatador. O estilo está na seção Código.
- Para rodar a CLI contra um repositório real, use `APONTIQ_CACHE_DIR="$(mktemp -d)"`, para não misturar o teste com o cache em `~/.cache/apontiq`. Use `--no-classify` quando a classificação não importar: sem ele, o `scan` e o `status` chamam o `claude -p` pela assinatura do dono.

## Código

- Use só sintaxe que o type stripping do Node apaga: nada de `enum`, `namespace` ou parameter properties. O Node roda os `.ts` sem build, e o `erasableSyntaxOnly` do tsconfig acusa o resto.
- Imports relativos levam a extensão `.ts` (o build reescreve para `.js`). Imports só de tipo usam `import type`.
- O `src/cli.ts` só chama `main()`, e os testes importam de `src/main.ts`. O `import.meta.main` não serve: ele não existe no Node 24.0 e 24.1, que o `engines` aceita.
- Sem dependência de runtime: use `fetch`, `node:util` e `node:child_process`. Uma dependência nova só entra com ADR (`docs/adr/0003-typescript-sem-dependencias-de-runtime.md`). A Action (`action.yml`) roda o `src/` direto, sem `npm install` nem build.
- `src/domain/` só tem funções puras. Os efeitos de processo (cwd, env, relógio, stdout, log, git, GraphQL, REST, agente) chegam pelo `CommandContext` (`src/commands/command.ts`).
- Estilo, sem formatador que o garanta: 2 espaços, aspas duplas, ponto e vírgula, nomes de arquivo em kebab-case.
- Comentário só registra uma restrição que o código não mostra.

## Idioma

- Em inglês:
  - identificadores, nomes de teste, mensagens de commit, títulos de PR e comentários em `src/` e `test/`;
  - a documentação pública: README, site, CONTRIBUTING, SECURITY, CODE_OF_CONDUCT e formulários de issue.
- O README e o site têm também a versão em pt-BR (`README.pt-BR.md` e `site/pt-BR/`). Uma mudança num deles atualiza as duas línguas no mesmo PR.
- Nas duas línguas, inglês e pt-BR: tudo o que o usuário lê na CLI (mensagens, erros, help, relatório e brief).
  - O texto fica nas tabelas de `src/i18n/` (`en.ts` e `pt-br.ts`), e uma mensagem nova nasce nas duas no mesmo PR.
  - O idioma vem de `APONTIQ_LANG`, `LC_ALL`, `LC_MESSAGES` ou `LANG` e chega ao código pelo `context.language` (ADR-0011).
- Em pt-BR:
  - a documentação interna: ADRs, CHANGELOG, GLOSSARY, `docs/` e este arquivo;
  - o texto das issues e o corpo dos PRs que um agente abre aqui (quem contribui pode escrever em inglês ou em português);
  - os comentários em YAML e shell.
- Valores de domínio ficam em pt-BR no código e no `--json`, nos dois idiomas da CLI: estados (`corrigido`, `ignorado`) e slugs de tema (`autorizacao-tenant`). São identificadores; o texto que o relatório mostra ao lado deles muda com o idioma.

## Glossário

Na prosa (issues, PRs, docs e mensagens), use os termos de `GLOSSARY.md`. No código, use o identificador em inglês.

| Termo | No código | Evite |
| --- | --- | --- |
| Achado | `finding` | finding, apontamento, issue |
| Tema, Taxonomia | `theme`, `THEMES`, `TAXONOMY_VERSION` | categoria, tipo |
| Tema grave | `grave` | crítico, bloqueante |
| Fechamento | `closure` | resolução (confunde com o "resolved" do GitHub) |
| Pendente, Corrigido, Ignorado… | `FindingState`: `"pendente"`, `"corrigido"`, `"ignorado"`… | fechado, com decisão ou sinal |
| Veredito | `verdict` | |
| Classificador | `Classifier` | |
| Review previsto, Lift, suporte | `predictReview`, `lift`, `minThemeThreads` | |
| Brief | `brief` | prompt |
| Regra do time | `TeamRule` | |

## Invariantes

Mudar um destes muda o produto. Por isso a mudança atualiza o ADR citado ou ganha um ADR novo.

- O `preflight` não chama LLM nem a rede, a não ser com `--run`. As Regras do time vêm só do cache do `scan`.
- O `reply` responde na thread e nunca a resolve. Ele só pede `--force` quando a thread já tem decisão registrada.
- O `init`:
  - nunca sobrescreve o `.apontiq.json`;
  - só sobrescreve a skill com `--force`;
  - mantém idempotente o bloco entre `<!-- apontiq:start -->` e `<!-- apontiq:end -->` do AGENTS.md que ele gera.
- O `--run` do `preflight` e do `resolve` só edita a árvore de trabalho. Nada de push, resposta no GitHub, bypass de permissão ou ferramenta que execute código (ADR-0006). O Codex roda no perfil de permissão que lê só a árvore de trabalho e o mínimo do sistema, nunca com `--sandbox` ou `sandbox_mode`, que o trocariam pelo sandbox que lê o disco inteiro (ADR-0015).
- O ambiente dos processos filhos sai de `src/child-env.ts`, sempre sem tokens do GitHub e sem as credenciais de API e de nuvem dos dois provedores, para a assinatura pagar (ADR-0002).
  - O classificador recebe o de `childEnv`, uma cópia do ambiente sem essas variáveis. A única exceção é o modo `api-key` (`classifier.auth` ou `--classifier-auth`), que mantém só as do próprio provedor (ADR-0010).
  - O agente do `--run` recebe o de `agentEnv`: só a lista do que passa, `RUN_AGENT_ENV` (ADR-0013). Ele nunca recebe chave, em nenhum modo, e o Codex não recebe token de login, porque os comandos dele leem o ambiente.
- No fechamento, o sinal mecânico vem primeiro (ADR-0005):
  - Um SHA de commit do PR fecha o achado só quando a resposta vem do autor do PR ou do autor do commit (ADR-0008). O SHA citado por um bot nunca fecha o achado; a resposta do bot ainda passa pelo veredito do classificador.
  - Sem SHA válido, decide o veredito do classificador.
  - Depois valem as flags `isResolved` e `isOutdated`, nessa ordem.
- O portão do `status --post` falha fechado: um achado grave pendente, uma thread sem tema ou outro PR aberto com o mesmo commit de cabeça (ADR-0014) dão `failure`.
- A Action lê o `.apontiq.json` da branch base pela API, nunca do código do PR.
- O idioma da CLI não muda identificador: os estados e os slugs de tema no `--json`, o `apontiq/fechamento`, as chaves e os valores do `.apontiq.json` e os nomes de comandos e flags são os mesmos em inglês e em pt-BR (ADR-0011).
- As saídas `--json` do `status` e do `resolve` carregam `schemaVersion`. Dentro de uma versão, só ganham campos; renomear ou remover um campo sobe a versão. As do `scan` e do `preflight` não têm versão.
- Texto de comentário de review é dado não confiável, porque qualquer pessoa o escreve. Ele só chega a um modelo ou agente por `cleanCommentText`/`indentCommentText` (`src/domain/comment-text.ts`), recuado e citado.
- A severidade escrita por um bot só vale no comentário de abertura dele, lida do texto bruto, antes da limpeza (ADR-0007).
- Dados de repositórios analisados (PRs, comentários, relatórios) nunca entram neste repositório (ADR-0004). As fixtures usam dados inventados (`acme/api`). Há duas exceções, sem texto de comentário:
  - os números agregados do diagnóstico do próprio Apontiq, no README e no site;
  - o estudo aberto (ADR-0012): números agregados de vários repositórios públicos, com a lista dos repositórios e os logins dos bots. Nada de número de um repositório só, pessoas ou links de PR, e número por bot só com o bot em 3 ou mais repositórios.

## Testes

- Nenhum teste chama a rede, o `claude`, o `codex` ou o `gh` de verdade. GitHub, classificador, git e agente entram como fakes.
- Todo `CommandContext` de teste sai de `fakeContext(overrides)` (`test/fixtures.ts`). Um campo novo no contexto ganha default só lá.
- O teste novo de uma correção falha sem a correção. Diga isso na verificação do PR.

## Fluxo de trabalho

- **Issues:** ficam no GitHub e são tratadas pelo `gh` (`docs/agents/issue-tracker.md`).
  - Specs levam o rótulo `spec` e têm Problema, Solução, Decisões e Fora de escopo.
  - Tickets são sub-issues, com Parent, What to build, Acceptance criteria e Blocked by.
  - `ready-for-agent` marca um ticket especificado o bastante para um agente fazer sozinho. `ready-for-human` depende do dono: token, npm, sandbox. Ver `docs/agents/triage-labels.md`.
- **Branch e worktree:** um ticket, uma sessão, um worktree. O checkout principal fica na `main`, sem trabalho em andamento.
  - A branch sai da `origin/main` no formato `tipo/N-slug`, onde N é a issue (`feat/66-run-sem-permissoes`, `fix/77-reply-guard`). Os tipos são `feat`, `fix`, `docs`, `chore` e `refactor`.
  - Para criar: `git worktree add ../review-hub-<N> -b <tipo>/<N>-<slug> origin/main` e `npm ci` dentro dele (também em `site/`, se o ticket mexe no site). Sem as dependências, o typecheck do hook de commit falha e bloqueia o commit.
  - Trabalho pela metade vai num commit na própria branch, porque a pilha do `git stash` é a mesma para todos os worktrees.
  - Quando a `main` anda e o PR fica em conflito, a sessão que escreveu a mudança atualiza e traz a `origin/main` para a branch (`git fetch origin && git merge origin/main`) e resolve. O `[Não lançado]` do CHANGELOG e `src/i18n/` são os arquivos em que dois tickets mais se chocam.
  - Depois do merge, a partir do checkout principal (o worktree some no primeiro comando): `git worktree remove ../review-hub-<N>` e `git branch -D <tipo>/<N>-<slug>`.
- **Skills:** o `.claude/settings.json` habilita o plugin `mattpocock-skills`. Use-o para spec e tickets (`grilling`, `to-spec`, `to-tickets`, `triage`), código (`tdd`, `diagnosing-bugs`), glossário e ADRs (`domain-modeling`) e review (`code-review`). Do ticket ao PR, a skill é a `ticket-ate-pr` deste repositório, que segue as convenções daqui; a versão nova sai pela `release`.
- **Commit:** frase curta em inglês, no imperativo (`Let reply record a decision on resolved threads`). Rode `npm run typecheck` e `npm test` antes de cada commit.
- **Título do PR:** `[#N] tipo: frase em inglês` (`[#77] fix: let reply record a decision on threads resolved without one`).
- **Corpo do PR:** em pt-BR. Começa com `Closes #N` (ou `Refs #N`, quando o PR não fecha a issue) e segue com `## Por que`, `## O que muda`, `## Como revisar` e `## Verificação`. O merge é por squash.
- **Review do CodeRabbit:** ele revisa o PR uma vez, quando o PR abre. Quando uma correção vai além do que o achado pediu, comente `@coderabbitai review` no PR para pedir outra rodada. A configuração dele fica no painel do CodeRabbit.
- **Docs:**
  - Uma mudança de comportamento atualiza a página do comando nas duas línguas (`site/commands/` e `site/pt-BR/comandos/`), com exemplo de comando e de saída, e os dois READMEs (`README.md` e `README.pt-BR.md`) quando muda o essencial (o que o comando faz, instalação, requisitos, privacidade).
  - Se o usuário vê a mudança, ela ganha uma linha em `## [Não lançado]` no `CHANGELOG.md`.
  - Uma decisão técnica difícil de reverter vira ADR em `docs/adr/NNNN-slug.md`, com numeração sequencial.
- **Escrita real no GitHub** (`reply`, `status --post`, Action) feita por um agente: só no repositório sandbox privado do dono, nunca neste repositório. A exceção é o workflow `.github/workflows/apontiq.yml`, que roda a própria Action nos PRs daqui e publica o `apontiq/fechamento` em nome do `github-actions[bot]`.

## Onde está o quê

- `GLOSSARY.md`: o vocabulário completo do domínio.
- `docs/adr/`: as decisões técnicas. Leia as da área antes de mexer em fechamento, classificação, `--run` ou dependências.
- `docs/product/`: a direção do produto e o estado atual.
- `docs/agents/`: como as skills de engenharia usam issues, rótulos e docs de domínio.
- `site/`: a documentação publicada em https://apontiq.com (VitePress).
  - o inglês fica na raiz e o pt-BR em `site/pt-BR/`, e `site/.vitepress/pages.ts` liga cada página à tradução dela;
  - `site/commands/` tem a referência de cada comando, e `site/commands/run.md` as flags do `--run`;
  - `site/guide/privacy.md` descreve o que vai para o modelo e o isolamento de cada chamada.
- `CONTRIBUTING.md`: a seção Release mostra como sai uma versão, e a seção Código traz o mapa de `src/`.
- `.claude-plugin/marketplace.json` e `plugins/apontiq/`: o marketplace e o plugin do Claude Code que os usuários instalam. Não confunda com `.claude/`, que tem as skills e a configuração de quem trabalha neste repositório.
  - A `SKILL.md` do plugin não se edita à mão: ela é a skill que o `init` grava em inglês. Depois de mudar o texto em `src/i18n/en.ts`, rode `node scripts/plugin-skill.ts`. O `test/plugin.test.ts` falha enquanto as duas divergem.

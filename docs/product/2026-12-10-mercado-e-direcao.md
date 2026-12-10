# Mercado e direção (dezembro de 2026)

- **Data:** 2026-12-10
- **Status:** aceita em 2026-12-10, com as decisões da seção 8.
- **Complementa:** o [desenho do MVP](2026-12-06-apontiq-v2-mvp.md), que continua valendo como registro do que foi construído.

## 1. Resumo

1. **A dor que o Apontiq ataca cresceu e está documentada.** Com agentes escrevendo e revisando código, o review virou o gargalo, e o ruído dos bots é a queixa número um. Comentário de bot raramente vira mudança de código.
2. **A camada de review virou commodity, e a camada acima dela está sendo ocupada.** O GitHub mede o fechamento dos achados do Copilot, a Anthropic lançou o PR Steward e o Claude Approvals, e o Qodo mede o efeito de regras. Cada um mede só a si mesmo.
3. **O espaço livre é a neutralidade.** Ninguém mede todos os revisores, humanos e bots, no histórico do próprio time; ninguém junta o mesmo achado vindo de fornecedores diferentes; ninguém mede antes e depois do commit que adicionou uma regra.
4. **O Apontiq tem a tese certa e zero usuários.** Seis comandos e uma Action prontos, nenhum uso externo, CLI só em pt-BR e uma dependência da assinatura do Claude Code que a própria Anthropic trata como zona cinzenta.
5. **A proposta é estreitar, não pivotar.** A porta de entrada passa a ser um diagnóstico em inglês, em um comando, com o **Placar dos revisores**: o quanto cada revisor é ouvido. O portão de fechamento fica como o uso no dia a dia. O `resolve --run` e o preflight como comando perdem prioridade, porque o mercado já os oferece.

## 2. O que o mercado mostra

### 2.1 O review virou o gargalo

- **Volume:** 1,3 bilhão de PRs mergeados no GitHub em 2026, contra 538 milhões no ano anterior; mais de 40% dos PRs de setembro começaram como rascunho de um agente ([Octoverse 2026](https://github.blog/news-insights/octoverse/octoverse-commits-pushes-reach-new-highs-in-2026-as-developers-build-with-agents/), 2026-10-28).
- **Tempo:** times com muita IA mergeiam 98% mais PRs, mas o tempo de review sobe 91% ([Faros AI](https://www.faros.ai/blog/ai-productivity-paradox-report-2025), 2025-07). No estudo seguinte, o tempo mediano em review subiu 441% e os PRs mergeados sem review, 31% ([Faros AI](https://faros.ai/blog/ai-acceleration-whiplash-takeaways), 2026-04).
- **Espera:** PRs escritos com IA esperam mais de 16 horas por um revisor, contra cerca de 200 minutos dos outros ([LinearB](https://linearb.io/blog/8-million-prs-engineering-productivity), 2026-05, 8,1 milhões de PRs).
- **Ruído:** 70% dos líderes se preocupam com ruído e falso positivo, 24% não medem nada do review e 43% dizem que é cedo para julgar o retorno ([LeadDev AI Code Review Report](https://leaddev.com/wp-content/uploads/2026/11/FINALL-AI-Code-Review-Report-2026.pdf), 2026-11, patrocinado pelo CodeRabbit). 84% das organizações da amostra usam Claude Code.
- **Comentário de bot raramente vira código:** entre 0,9% e 19,2% dos comentários válidos de bots levam a uma mudança, contra 60% dos comentários humanos ([arXiv 2508.18771](https://arxiv.org/html/2508.18771), revisado em 2026-04).
- **Bots repetem o que já foi recusado:** o Copilot reabre os mesmos pontos a cada push ([discussão no GitHub](https://github.com/orgs/community/discussions/189767), 2026-03) e o Bugbot volta a apontar achados já dispensados ([fórum do Cursor](https://forum.cursor.com/t/bugbot-should-filter-out-previously-resolved-dismissed-issues/147748)).
- **Vários bots no mesmo PR:** o Bun roda CodeRabbit, GitHub Code Review e Claude Code Review nos mesmos PRs, e outro time desligou o review por IA por causa do ruído ([Pragmatic Engineer](https://newsletter.pragmaticengineer.com/p/what-is-happening-with-code-reviews), 2026-09).

Isso bate com o piloto do [desenho do MVP](2026-12-06-apontiq-v2-mvp.md): muitas threads sem resposta, mais nas de bots, e regras escritas no CLAUDE.md que não reduziram o tema delas.

Uma rodada exploratória do `scan`, sem classificador, em nove repositórios públicos ativos que recebem review de bots repetiu o padrão do piloto. Os números ficam fora deste repositório (ADR-0004; a #135 propõe publicá-los). Três coisas apareceram:

- Os bots abrem a maior parte das threads, e uma fatia grande delas fica sem nenhuma resposta, perto da do piloto.
- **O caminho mais comum não é deixar a thread aberta, é resolvê-la sem responder.** Poucas threads chegam ao merge pendentes; muitas são resolvidas em silêncio, sem dizer se houve correção ou dispensa.
- Em PRs com dois ou mais bots, eles apontam o mesmo arquivo e a mesma linha com frequência, e parte dessas repetições fica sem resposta de ninguém.

### 2.2 Quem já faz o quê

| | Aprende com o histórico | Mede se os achados dele foram tratados | Portão de merge | Vê os outros revisores | Entrega a correção a um agente |
|---|---|---|---|---|---|
| CodeRabbit | Sim (learnings) | Só os próprios | Sim (pre-merge checks) | Não | Sim |
| Greptile | Sim | Só os próprios | Não | Não | Sim |
| Bugbot (Grok Build) | Sim (regras aprendidas) | Só os próprios | Opcional | Lê como contexto | Sim |
| Copilot (GitHub) | Sim (Memory, Dreaming) | Só os próprios, com motivo (Addressed, Won't fix, Incorrect) | Pela regra nativa de conversas | Não | Sim |
| Qodo | Sim (Rule Miner; importa AGENTS.md e CLAUDE.md) | Por regra, 30 dias | ? | Não | Sim |
| Claude Code Review, PR Steward, Approvals | Não (REVIEW.md, CLAUDE.md) | Parcial | Approvals: por aprovação, não por thread | Steward age sobre comentários de pessoas e bots, sem registrar decisão | Sim (Steward) |
| Devin Review | Não | Não | Não | Corrige comentários de qualquer bot | Sim |
| Swarmia, Jellyfish, LinearB | — | Presença e volume por agente, sem medir se o achado foi tratado | — | Sim, sem fechamento | — |

Fontes e datas na seção 9. Os planos e preços mudam rápido: o CodeRabbit mudou de preço 17 vezes desde maio.

**Rotatividade.** Em 2026 o Cursor foi comprado pela SpaceX e virou Grok Build, o Gemini Code Assist está sendo encerrado, o app do Amazon Q para GitHub deixa de ter suporte em janeiro, o Korbit fechou e o Ellipsis pivotou. Times trocam de revisor; o histórico de review fica.

### 2.3 O que ninguém faz

Sem prova de ausência, mas sem nenhum exemplo encontrado:

- **Sinal e ruído por revisor, neutro:** o quanto cada revisor, humano ou bot, é ouvido no histórico do próprio time. Cada fornecedor mede só a si, e a única comparação entre fornecedores publicada (a do Cursor, em repositórios públicos) põe o Cursor em primeiro.
- **O mesmo achado vindo de fornecedores diferentes**, contado uma vez só.
- **Um portão que falha fechado em achado grave resolvido em silêncio**, com o registro de SHA ou motivo de cada decisão. A regra nativa do GitHub ("Require conversation resolution") é binária e aceita o clique em "Resolve" como decisão. O portão do Apontiq também não faz isso hoje: ele só falha com grave pendente, e um grave resolvido sem resposta conta como resolvido sem registro, que passa.
- **Antes e depois do commit que adicionou uma regra** ao CLAUDE.md ou ao AGENTS.md. O Qodo chega perto, mas mede só os achados dele, numa janela móvel.

## 3. O Apontiq hoje, pilar por pilar

| Pilar | No mercado | Proposta |
|---|---|---|
| Fechamento (`status`, Action, portão) | A regra nativa do GitHub e o Copilot cobrem parte; o Approvals e o Steward chegam perto, sem registro por thread | **Manter** como o uso do dia a dia. Diferencial: todos os revisores, tema grave, registro com SHA ou motivo, duplicatas. Limite: num time que resolve threads em silêncio, o portão quase não dispara; o valor ali está em separar a resolução com a linha alterada da resolução sem mudança, que o Placar mostra |
| Diagnóstico (`scan`) | Ninguém faz neutro | **Virar a porta de entrada**, com o Placar dos revisores |
| Regras do time e o efeito delas | Só o Qodo, parcial | **Manter e destacar**: é o pilar mais diferente |
| Review previsto (`preflight`) | Copilot Memory e Dreaming, MCP do Greptile e do Unblocked | **Reenquadrar**: entregar como regras por caminho que todo agente já lê, sem comando a lembrar. Medir antes de investir mais |
| `resolve --run` | Commodity: Fix with AI, Steward, Devin, Copilot | **Rebaixar.** Manter o `resolve` como brief e o `reply` como registro da decisão; não competir em corrigir |
| `reply` | Ninguém registra a decisão para todos os revisores | **Manter**, como o registro que o portão lê |

## 4. Riscos

1. **Ninguém usa.** O repositório tem 0 estrelas e, nos últimos 14 dias, 1 visitante único. Os downloads do npm (399 no último mês) devem ser, em grande parte, CI e espelhos. Nenhum critério de pronto da seção 11 do desenho foi medido (#85).
2. **Idioma.** A documentação está indo para o inglês (#117), mas a saída da CLI é só pt-BR. Quem não lê português para no primeiro `scan`.
3. **Dependência da assinatura.**
   - A documentação da Anthropic diz que quem constrói produto "should use API key authentication" e que não permite rotear pedidos pelas credenciais de assinatura em nome dos usuários. Ela também diz que nada impede o usuário de entrar no binário original do Claude Code com a própria assinatura. O Apontiq chama o `claude` original na conta do próprio dev: parece permitido, mas não está escrito ([legal and compliance](https://code.claude.com/docs/en/legal-and-compliance)).
   - Em maio a Anthropic anunciou que o `claude -p` passaria a usar um crédito separado; recuou em junho ([The Register](https://www.theregister.com/ai-ml/2026/05/14/anthropic-tosses-agents-into-the-api-billing-pool/5240748)).
   - O `--bare` "will become the default for `-p` in a future release", e no modo bare o Claude Code "never reads OAuth credentials". Não há opção documentada para desligar ([headless](https://code.claude.com/docs/en/headless.md)). No dia em que isso mudar, a classificação pela assinatura para.
   - Para a Action num time, a própria documentação recomenda chave de API em vez do token pessoal ([github-actions](https://code.claude.com/docs/en/github-actions.md)). No Codex, o login do ChatGPT em CI "não" deve ser usado em repositório público ([OpenAI](https://learn.chatgpt.com/docs/auth/ci-cd-auth)).
4. **Absorção.** O GitHub já calcula o fechamento dos achados do Copilot, com motivo. Estender isso a todos os revisores é um passo curto. A Anthropic, com o Steward e o Approvals, ocupa o resto da camada para quem paga Team ou Enterprise.
5. **Produto largo para nenhum usuário.** Cada comando novo aumenta o que manter antes de saber o que alguém usa.

## 5. Direção proposta

**Não virar revisor, não subir servidor agora, não pivotar.** Estreitar para o que é neutro e ninguém faz, e tirar o atrito de chegar lá.

**Posicionamento:** o Apontiq mede todos os revisores do seu time, humanos e bots, no seu próprio histórico, e mantém o `apontiq/fechamento` em falha enquanto houver achado grave pendente. Nenhum revisor vai te dar esse placar sobre si.

O portão tem três limites. Sem classificador, ele só reconhece como grave o que o bot marcou com a severidade máxima (`Critical`, `P0`; um `Major` ou `P1` não basta, ADR-0007) ou o que já tem tema grave no cache de uma classificação anterior. O status só é recalculado quando o PR ou um review muda: reabrir uma thread não dispara a Action. E num PR vindo de fork o token é somente leitura, então o status não é publicado e o fechamento aparece só no log do job.

Em uma frase para a capa: **"Which of your reviewers is worth listening to?"**

### Apostas, em ordem

| # | Aposta | Por quê | Spec |
|---|---|---|---|
| 1 | **Placar dos revisores** no `scan`: por login de bot, quantos achados abre, quanto é corrigido, recusado, resolvido com a linha alterada ou sem mudança, ignorado, grave, e quanto repete o que outro revisor já apontou | O espaço livre mais claro, e já cabe nos dados que o `scan` lê. Sem classificador saem o corrigido por SHA, as duas formas de resolvido, o alterado sem registro e o ignorado; o recusado, o grave e a repetição dependem do classificador | #126 |
| 2 | **Primeiro uso sem atrito, em inglês**: `npx apontiq scan --repo dono/nome` que retoma depois do limite da API, relatório que não engana sem classificador, HTML estático para compartilhar e saída da CLI em inglês | Hoje o primeiro uso para no limite da API, engana sem classificador e fala só pt-BR | #137, #136 |
| 3 | **Classificação resiliente**: proteger contra o `--bare` padrão e aceitar, por opção explícita, chave de API ou provedor de nuvem | Tira o risco de a classificação parar de um dia para o outro e destrava o uso em times | #129 |
| 4 | **Regras por caminho aprendidas**: transformar o histórico em regras por caminho nos formatos que cada agente já carrega (`.claude/rules/`, `.cursor/rules/`, `.github/instructions/`), medidas pelo efeito das Regras do time | O review previsto chega ao agente sem ninguém lembrar de rodar um comando; o efeito já é medido pelo `scan` | #131 |
| 5 | **Validação com times reais**: cinco conversas com quem usa dois ou mais revisores, com o `scan` rodando no repositório deles | Testar se o Placar e o portão resolvem algo pelo qual alguém trocaria tempo ou dinheiro | #132 |
| 6 | **Distribuição**: plugin do Claude Code e Agent Skill, e um estudo aberto com números agregados de repositórios públicos | Os canais que deram tração a ferramentas de um autor só em 2026; o estudo é o lançamento | #133 |

### O que perde prioridade

- Duplicata semântica (#86): o Placar já precisa da sobreposição entre revisores; a confirmação pelo modelo espera uso real.
- Dados de produção (#87): longe da porta de entrada.
- Painel web (#88): vira o HTML estático da aposta 2.
- GitHub App com servidor (#10): continua adiado pelo ADR-0009.
- Novas flags no `resolve --run`.

## 6. Como saber se deu certo

O Apontiq não tem telemetria: não coleta nada sobre o uso. Com a classificação ligada, o texto dos comentários vai ao modelo pelo Claude Code ou pelo Codex de quem roda, e o `--no-classify` evita esse envio. O `--no-classify` não vale para o `resolve --run`: ele manda ao agente o texto das threads pendentes de qualquer jeito. Os sinais de uso vêm de fora:

- **Ativação:** um `scan` completo, em inglês, em menos de 5 minutos, sem classificador, num repositório que a pessoa não clonou.
- **Uso:** repositórios públicos com `uses: douglaskurotaki/apontiq` num workflow (busca de código no GitHub), issues abertas por gente de fora, estrelas.
- **Validação:** das cinco conversas, quantas pedem para manter o Placar ou o portão rodando depois do teste.
- **Produto:** os critérios de pronto de #85, agora medidos nos repositórios de quem participar.

## 7. Monetização, mais tarde

Não agora. Se a validação mostrar uso, o caminho do mercado é um relatório hospedado por organização (vários repositórios, evolução no tempo, exportação de evidência de que cada achado grave teve decisão), cobrado por dev, com a CLI aberta. A demanda por evidência de auditoria é afirmada pelos fornecedores, não por compradores: precisa aparecer nas conversas da aposta 5 antes de qualquer código.

## 8. Decisões do dono

O dono decidiu em 2026-12-10:

1. **Saída da CLI em inglês por padrão**, com pt-BR por variável ou pelo locale: **sim** (#136). Os estados e os slugs de tema não mudam, então o `--json` também não muda.
2. **Chave de API por opção explícita** na classificação: **sim** (#129). Um ADR novo atualiza o ADR-0002, que hoje tira a `ANTHROPIC_API_KEY` do ambiente.
3. **Estudo aberto com números agregados de repositórios públicos**, e retomar a divulgação: **sim** (#135). Um ADR novo atualiza o ADR-0004, que hoje só permite os números do próprio Apontiq.
4. **Quem chamar para as cinco conversas:** o dono escolhe e faz o contato. O agente prepara o roteiro e uma lista de candidatos (#132).

## 9. Fontes

Consultadas em 2026-12-10, com a data de publicação quando havia.

- Review e ruído: [Octoverse 2026](https://github.blog/news-insights/octoverse/octoverse-commits-pushes-reach-new-highs-in-2026-as-developers-build-with-agents/) · [Faros AI 2025](https://www.faros.ai/blog/ai-productivity-paradox-report-2025) · [Faros AI 2026](https://faros.ai/blog/ai-acceleration-whiplash-takeaways) · [LinearB](https://linearb.io/blog/8-million-prs-engineering-productivity) · [LeadDev](https://leaddev.com/wp-content/uploads/2026/11/FINALL-AI-Code-Review-Report-2026.pdf) · [arXiv 2508.18771](https://arxiv.org/html/2508.18771) · [arXiv 2607.21997](https://arxiv.org/abs/2607.21997) · [Pragmatic Engineer](https://newsletter.pragmaticengineer.com/p/what-is-happening-with-code-reviews)
- CodeRabbit: [métricas](https://docs.coderabbit.ai/guides/dashboard-metrics) · [pre-merge checks](https://docs.coderabbit.ai/pr-reviews/pre-merge-checks) · [Agentic Change Management](https://coderabbit.ai/blog/introducing-agentic-change-management) (2026-08-12)
- Greptile: [changelog](https://greptile.com/changelog) · [Series B](https://greptile.com/blog/series-b) (2026-10-19)
- Bugbot: [aprendizado](https://cursor.com/blog/bugbot-learning) (2026-04-08) · [docs](https://docs.grok.com/build/agents-window/bugbot)
- GitHub Copilot: [motivos de resolução](https://github.blog/changelog/2026-08-27-copilot-code-review-resolution-reasons-and-expanded-capabilities) · [auto-resolução](https://github.blog/changelog/2026-09-11-auto-resolution-and-analysis-updates-in-copilot-code-review) · [resultados nos insights](https://github.blog/changelog/2026-11-17-track-copilot-code-review-outcomes-in-repository-insights) · [Memory e Dreaming](https://github.blog/changelog/2026-10-28-github-intelligence-puts-your-code-context-and-history-to-work)
- Qodo: [Rule Miner](https://docs.qodo.ai/governance/rule-enforcement/rule-miner) · [analytics de regras](https://docs.qodo.ai/governance/rule-enforcement/analytics)
- Anthropic: [Claude Ship](https://code.claude.com/docs/en/claude-ship.md) · [PR Steward](https://code.claude.com/docs/en/pr-steward.md) · [Approvals](https://code.claude.com/docs/en/approvals.md) · [headless](https://code.claude.com/docs/en/headless.md) · [legal and compliance](https://code.claude.com/docs/en/legal-and-compliance) · [GitHub Actions](https://code.claude.com/docs/en/github-actions.md)
- Devin: [autofix de comentários de qualquer bot](https://cognition.com/blog/closing-the-agent-loop-devin-autofixes-review-comments) (2026-02-10)
- Análise de engenharia: [Swarmia](https://swarmia.com/changelog/2026-05-29-ai-review-agent-metrics) · [Jellyfish](https://jellyfish.co/blog/how-to-unlock-the-power-of-code-review-agent-insights-in-jellyfish)
- OpenAI: [Codex em CI](https://learn.chatgpt.com/docs/auth/ci-cd-auth)

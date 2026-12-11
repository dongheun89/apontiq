# Changelog

Todas as mudanças relevantes do Apontiq ficam neste arquivo, mantido à mão. O formato segue o [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/).

## [Não lançado]

### Adicionado

- Plugin do Claude Code: o repositório é também um marketplace, e o plugin `apontiq@apontiq` instala a skill do Apontiq sem rodar o `init`. A página Começar recomenda o escopo de projeto (`claude plugin marketplace add douglaskurotaki/apontiq --scope project` e `claude plugin install apontiq@apontiq --scope project`), que liga o plugin só no repositório pelo `.claude/settings.json` versionado. O escopo de usuário (`/plugin marketplace add douglaskurotaki/apontiq` e `/plugin install apontiq@apontiq`) fica como opção para ter a skill em todos os repositórios. A skill do plugin é a mesma que o `init` grava com a CLI em inglês; para a skill em pt-BR, continua o `init`. O plugin não vai para o pacote do npm.
- Página da GitHub Action: workflow para repositório público. O job só roda em PR de uma branch do próprio repositório e nos eventos de quem tem acesso (dono, membro, colaborador ou app instalado), com o `concurrency` dentro do job. Assim, o comentário de uma conta de fora não roda a classificação cobrada na chave do time nem cancela a execução em andamento. O push na branch do PR (`synchronize`) roda o job seja quem for o autor do PR, porque atualizar essa branch exige escrita no repositório: o push no PR de um membro com o vínculo privado também roda o job. O exemplo de repositório privado não muda.
- Página da GitHub Action: seção "Resolver ou reabrir uma thread". Resolver ou reabrir uma thread não dispara o workflow, então o `apontiq/fechamento` só se atualiza no próximo push, review ou comentário de revisão (o comentário geral no PR não conta e, no workflow de repositório público, só valem os de quem tem acesso), ou ao refazer a última execução (`gh run rerun <id>`, só com escrita no repositório).
- Placar dos revisores: com classificador, as colunas "repete" e "único". Repete é a fatia dos achados de um revisor que repetem um achado aberto antes por outro revisor no mesmo PR, pela regra de duplicata do `status` (mesmo tema, mesmo arquivo, linhas a até 10 de distância); único é a fatia dos que nenhum outro revisor apontou. O bot que aponta duas vezes o mesmo ponto não repete ninguém, e o colega que repete outro colega conta, sem nome. Sem achados classificados (nem no cache), as colunas somem, como as de tema grave. No `--json`, cada linha do `reviewerScorecard` ganha `repeats` e `unique`.

### Mudado

- O Codex do `--run` roda num perfil de permissão do Codex no lugar do sandbox `workspace-write`, que lia o disco inteiro. Os comandos dele leem e escrevem só no repositório, leem o mínimo do sistema e não alcançam mais a home (`~/.npmrc`, `~/.aws`, `~/.ssh`, o `auth.json` do Codex), com a rede desligada (ADR-0015). O `--run codex` pede o Codex 0.131.0 ou mais novo: da 0.122.0 à 0.130.x, o agente não consegue editar a árvore. Dentro do sandbox, o agente não roda mais o `git` nem ferramentas fora do mínimo do sistema (Homebrew, nvm), e não escreve no `/tmp`. O Apontiq chama o Codex pelo caminho real do binário no `PATH`, seguindo o link simbólico de instalações como a do Homebrew. O `--run` dos dois agentes para, antes de chamar o agente, quando a raiz do repositório é a home ou a contém, e quando o `PATH` tem uma entrada vazia ou relativa (como `.`), que rodaria um binário da árvore de trabalho.
- O agente do `--run` (`preflight` e `resolve`) recebe só uma lista do que passa do ambiente: sistema e terminal, as pastas `XDG_CONFIG_HOME`, `XDG_DATA_HOME`, `XDG_CACHE_HOME`, `XDG_STATE_HOME` e `XDG_RUNTIME_DIR` (as outras `XDG_*` ficam fora), proxy e certificados, as recusas de telemetria e a pasta de configuração da própria CLI, com o `CLAUDE_CODE_OAUTH_TOKEN` no Claude Code (ADR-0013). O resto do shell, como `NPM_TOKEN`, `DATABASE_URL` ou as credenciais de nuvem, não chega mais a ele, e quem dependia de outra variável no agente do `--run` deixa de tê-la. O Codex do `--run` não recebe mais o `CODEX_ACCESS_TOKEN`: grave o login antes, passando o token pelo stdin: `printf '%s' "$CODEX_ACCESS_TOKEN" | codex login --with-access-token`. A lista completa está em <https://apontiq.com/guide/privacy>.

### Mudado

- O que vai ao modelo: além do comentário de abertura e das 3 respostas mais recentes de cada thread, o classificador recebe a resposta de pessoa mais recente quando nenhuma das 3 é de pessoa, antes delas e com a mesma limpeza do texto. Assim, a decisão de uma pessoa seguida de três respostas de bots (um resumo, um agradecimento, um aviso de CI) chega aos dois vereditos: o Placar dos revisores e o `status` a leem. O envio cresce no máximo uma resposta, de até 500 caracteres, por thread. No primeiro `scan` ou `status` depois de atualizar, só as threads em que isso muda o envio são classificadas de novo, uma vez; com `--no-classify`, o placar decide essas threads pelas flags.

### Corrigido

- Classificador pela assinatura: o perfil e a federação da Anthropic (`ANTHROPIC_PROFILE`, `ANTHROPIC_FEDERATION_RULE_ID` e `ANTHROPIC_ORGANIZATION_ID`, com a pasta de perfis, o token de identidade, a conta de serviço e o workspace que eles usam) e a identidade de workload do Codex (`OPENAI_FEDERATION_RULE_ID` e `OPENAI_IDENTITY_TOKEN_FILE`) saem do ambiente do classificador, como as chaves de API. Elas vêm antes do login da assinatura e cobravam outra conta. Com `--classifier-auth api-key`, ficam as do próprio provedor, e um perfil em `ANTHROPIC_PROFILE`, a federação completa da Anthropic ou a do Codex contam como credencial. Nesse modo, o classificador perde o token da assinatura do próprio provedor (`CLAUDE_CODE_OAUTH_TOKEN` ou `CODEX_ACCESS_TOKEN`), que o Claude Code escolheria antes de um perfil ou de uma federação. Fora desse modo, o Claude Code do classificador e o do agente do `--run` recebem o `ANTHROPIC_CONFIG_DIR` apontando para uma pasta vazia, criada para a execução na pasta temporária do sistema e apagada no fim, para que um perfil de federação ativo em `~/.config/anthropic` também não venha antes da assinatura.
- `scan` sem classificador (`--no-classify` ou lote que falhou): a thread em que uma pessoa respondeu sem citar SHA não aparece mais como ignorada. No Fechamento e no Placar dos revisores, a coluna Ignorado se divide em "Sem resposta" e "Com resposta, sem veredito", e resposta de bot não conta como resposta. Uma linha no topo do relatório diz que, sem classificador, o Corrigido só conta o SHA citado pelo autor. No `--json`, cada contagem de fechamento ganha `repliedWithoutVerdict`; os estados não mudam.
- `status --post`: outro PR aberto do repositório com o mesmo commit de cabeça não sobrescreve mais o `apontiq/fechamento`. O commit status é do commit, então a execução de um PR sem achados deixava verde outro PR com um achado grave pendente. Agora o status sai `failure` com o outro PR no começo da descrição ("outro PR aberto tem este mesmo commit · PR #57"), e o comando sai com código 1, também na GitHub Action. Sem `--post`, o relatório avisa abaixo do link do PR. Um PR que só contém o commit, com mais commits por cima (uma branch empilhada), não conta. No `--json`, o `pullRequest` ganha `sameHeadPullRequests`, e a `schemaVersion` continua 2. O `--post` relê esses PRs logo antes de publicar, e, se a releitura falha, o status também sai `failure`. A proteção tem limites, descritos no ADR-0014: o outro PR que publica na janela curta entre a releitura e a publicação ainda vale por último, o PR de outra branch com o mesmo commit não aparece quando esse commit já está na branch padrão, e o PR de fork com o mesmo commit não conta.
- `scan`: a linha de progresso `N PRs lidos (mais antigo: <data>)` mostra a data do PR mais antigo lido dentro da janela. Antes, a página que chegava ao início da janela mostrava a data de um PR anterior a ela. O `--json` ganha os percentuais com o mesmo arredondamento do markdown (`closurePercentages`, `closureByKindPercentages` e um `percent` ou `percentages` ao lado de cada contagem que o relatório mostra em porcentagem, inclusive `noReply` e `repliedWithoutVerdict`, as duas partes de Ignorado), sem mudar as contagens nem os valores exatos de `share`.

## [0.2.0] - 2026-12-10

### Adicionado

- Classificação por chave de API, por opção explícita: `"classifier": { "auth": "api-key" }` no `.apontiq.json` ou `--classifier-auth api-key` no `scan`, no `status` e no `resolve`. O classificador usa a `ANTHROPIC_API_KEY` ou a conta do Bedrock, do Vertex ou do Foundry do ambiente (no Codex, `CODEX_API_KEY` ou `OPENAI_API_KEY`), e o comando para antes de qualquer chamada quando não há credencial. O padrão continua a assinatura, e o agente do `--run` nunca recebe a chave (ADR-0010).
- A GitHub Action aceita o input `anthropic-api-key`, recomendado para repositório de time, como alternativa ao `claude-code-oauth-token`, que fica para o repositório pessoal.
- Placar dos revisores no diagnóstico do `scan` (markdown e campo `reviewerScorecard` no `--json`): uma linha por bot, pelo login, e as pessoas agrupadas em colegas e autor do PR, sem nome, com a fatia de cada fechamento, o resolvido sem registro separado entre linha alterada e sem mudança, a coluna "mudou o código" e, com classificador, a fatia em tema grave e a de graves ignorados. Resposta de bot não conta como resposta de ninguém, nem no veredito: o placar lê o veredito só sobre as respostas de pessoas.
- Quando o `claude -p` ou o `codex exec` falha por autenticação (sem login, login não lido, sessão expirada, chave de API pedida), o `scan` e o `status` param no primeiro lote com uma mensagem que diz a causa e o próximo passo (`claude` ou `codex login`, ou `--no-classify`). Os outros erros de lote seguem como antes.
- `scan`: os PRs lidos vão para o cache a cada página, e o `scan` seguinte pede ao GitHub só os PRs mergeados ou atualizados depois do anterior e os que ainda faltam na janela. `--refresh` ignora os PRs do cache e lê a janela de novo.
- Estudo aberto no site (<https://apontiq.com/study>, em pt-BR em `/pt-BR/estudo`): o `scan`, sem classificador, em 24 repositórios públicos que recebem review de bots, com os números agregados por tipo de revisor e por bot, o critério de escolha escrito antes de rodar, os limites e como reproduzir. O ADR-0012 diz o que pode ser publicado.

### Mudado

- A GitHub Action se fixa a partir da `v0.2.0`: as tags `v0.1.x` não existem mais no repositório. Um workflow com `@v0.1.2` ou com o SHA dela precisa passar para a `@v0.2.0`. As versões 0.1.x continuam no npm.
- Fora do modo `api-key`, os classificadores e o agente do `--run` também saem sem `ANTHROPIC_AUTH_TOKEN` e sem as variáveis do Bedrock, do Vertex e do Foundry (`CLAUDE_CODE_USE_BEDROCK` e afins), que antes passavam e cobravam a conta de nuvem no lugar da assinatura. Quem classificava por elas passa a usar `--classifier-auth api-key`.
- O `status` e o `resolve` validam o classificador antes de procurar o PR da branch no GitHub.
- O classificador devolve, na mesma chamada, um segundo veredito, só sobre as respostas de pessoas, e o cache o guarda. A seção Fechamento e o `status` continuam com o veredito sobre todas as respostas. No primeiro `scan` depois de atualizar, só as threads com resposta de bot e de pessoa são classificadas de novo, uma vez; com `--no-classify`, o placar decide essas threads pelas flags. O `status` não lê esse veredito e não reclassifica nada por causa dele.
- O banner do README e a prévia social passam para inglês ("Code review that learns and closes the loop."). O `README.pt-BR.md` mostra o banner em pt-BR, e as páginas do site em `/pt-BR/` usam a prévia social em pt-BR.
- A CLI escolhe o idioma pelo ambiente: `APONTIQ_LANG`, depois `LC_ALL`, `LC_MESSAGES` e `LANG`. Um locale `pt*` dá pt-BR; qualquer outro, ou nenhum, dá inglês, e quem usa com o sistema em pt-BR não vê diferença. Toda a saída segue o idioma: o help geral, o `--help` de cada comando, os erros de leitura dos argumentos (comando ou opção desconhecidos, opção sem valor ou com valor a mais, argumento inesperado) e o que as entradas abaixo descrevem. Estados, slugs de tema, `apontiq/fechamento` e as chaves do `.apontiq.json` não mudam com o idioma.
- O progresso e o relatório do `scan` também seguem o idioma: título, seções, cabeçalhos de tabela, rótulos dos estados e dos tipos de revisor, o Placar dos revisores, as Regras do time e a medição do preflight. Em inglês, os percentuais usam ponto decimal (`3.3%`) e as datas saem como `Dec 7, 2026`; em pt-BR, a saída fica como estava. O `--json` do `scan` é o mesmo nos dois idiomas, e por isso o `teamRules.reason`, quando o histórico das regras não pode ser lido, deixa de ser uma frase em pt-BR e vira um código: `no-local-clone`, com `repo`, ou `git-history-unreadable`, com `root` e `error`.
- O `init` segue o idioma da CLI: a saída (`created`, `updated`, `unchanged`, `skipped` em inglês), as notas, os erros, a skill `.claude/skills/apontiq/SKILL.md` e o bloco do AGENTS.md. O `.apontiq.json` não muda. Rodar o `init` no outro idioma troca o bloco do AGENTS.md no lugar, sem duplicar, e pula a skill a não ser com `--force`, dizendo em que idioma ela está.
- O `preflight` e o `resolve` também seguem o idioma: os briefs, os erros e, no `--run`, a seção final que vai ao agente, as mensagens, o aviso de caminhos sensíveis e os próximos passos. Quem usa a CLI em inglês entrega ao agente um brief em inglês, e a seção do `--run` proíbe as mesmas coisas nos dois idiomas (commit, push, `apontiq reply` e resolver threads). O texto dos comentários citados no brief vai como o revisor escreveu, sem tradução. Em inglês, cada tema previsto do `preflight` traz o que verificar em inglês; o `--json` dos dois comandos é o mesmo nos dois idiomas, com a `description` da taxonomia e o `label` da severidade em pt-BR.
- Os erros que todos os comandos compartilham também seguem o idioma: o `.apontiq.json` inválido (todos os problemas de uma vez, como antes), a validação dos valores das opções (`--max-prs 0`, `--since` e `--window`, número do PR, `--classifier`, `--classifier-auth`), o acesso ao GitHub e ao git (sem token, token inválido, limite da API e a hora em que ele volta, repositório ou PR não encontrado, `origin` fora do GitHub, HEAD destacado), e o progresso e as falhas do classificador, inclusive a falha de autenticação e a falta de credencial no modo `api-key`. Em inglês, a hora do limite sai como `03:42 PM`. As chaves e os valores do `.apontiq.json` citados nos erros (`check.mode`, `aviso`, `bloqueio`), o texto do próprio GitHub e a linha que o `claude` ou o `codex` imprimiram continuam como vieram. O prompt do classificador não muda.
- O erro de cache travado por outra execução do Apontiq também segue o idioma e diz o que fazer: esperar a outra execução terminar e rodar o comando de novo.
- O `reply` escreve a resposta no idioma da CLI: `Fixed in <sha>.` e `Won't apply: <motivo>` em inglês, `Corrigido em <sha>.` e `Não vou aplicar: <motivo>` em pt-BR. Os avisos e os erros dele seguem o mesmo idioma. O `status` e a guarda de thread já decidida do `reply` reconhecem as duas formas: o SHA de um commit do PR, numa resposta do autor do PR ou do commit, fecha o achado qualquer que seja a frase, mesmo no motivo de uma recusa, e a recusa sem SHA, nas duas línguas, segue pelo veredito do classificador.
- O `status` também segue o idioma: o relatório, as linhas de progresso (inclusive as que ele divide com o `resolve`), os avisos, os erros, a confirmação do `--post` e a descrição do commit status, que continua com no máximo 140 caracteres e com a causa da falha no começo. O contexto `apontiq/fechamento`, o estado (`success` ou `failure`) e o `--json` (chaves, estados, slugs de tema e `schemaVersion` 2) são os mesmos nos dois idiomas.
- A GitHub Action ganha a entrada `language`, `en` por padrão ou `pt-BR`, que chega à CLI como `APONTIQ_LANG` e vale para a descrição do commit status e para o log do job. Quem já usa a Action passa a ver a descrição e o log em inglês ao atualizar; para mantê-los em pt-BR, passe `language: pt-BR`. A proteção de branch continua valendo, porque ela exige o contexto `apontiq/fechamento`, que não muda.
- O site e os READMEs dizem que a CLI fala inglês por padrão e pt-BR pelo locale, como escolher o idioma (`APONTIQ_LANG`, `LC_ALL`, `LC_MESSAGES`, `LANG`) e o que faz a entrada `language` da Action. As páginas em inglês mostram a saída e os exemplos em inglês, e o glossário de saída (<https://apontiq.com/commands/#output-glossary>) fica só com os valores que continuam em pt-BR nos dois idiomas: os estados, os slugs de tema, o veredito e a severidade do bot no `--json`, o `apontiq/fechamento` e os valores de `check.mode` (`aviso`, `bloqueio`). O GIF do README continua mostrando a saída em pt-BR.
- O cache de PRs do `scan` passa do arquivo único `pull-requests.json` para um arquivo por PR em `pull-requests/`. O primeiro `scan` desta versão lê a janela de novo e apaga o arquivo antigo; até lá, o `preflight` continua lendo o antigo.
- O `--max-prs` do `scan` usa os n PRs mais novos da janela, do cache ou do GitHub; num cache vazio, o `scan` lê páginas inteiras de 20 PRs até cobri-los.

### Corrigido

- No limite da API do GitHub, o `scan` para dizendo quantos PRs já estão no cache e a que horas o limite volta, e rodar o mesmo comando de novo continua de onde parou. Antes, ele saía com a mensagem do GitHub em inglês, sem a hora, e perdia tudo o que tinha lido. Os outros comandos também dizem a que horas o limite volta.
- O `scan`, o `status`, o `resolve` e o `reply` não param mais com "Not Found" quando o e-mail de um commit do PR está ligado a uma conta que o GitHub não devolve mais (suspensa ou apagada). O autor desse commit fica desconhecido, como num e-mail sem conta: só o autor do PR fecha um achado com esse SHA. Os outros erros do GitHub continuam parando o comando.
- O limite da API que o GitHub avisa só pela mensagem ("API rate limit already exceeded"), sem `RATE_LIMITED` nem `retry-after` e com consultas ainda sobrando na janela, também para o `scan` com a contagem do cache e a orientação de retomada, em vez da mensagem crua do GitHub.

## [0.1.2] - 2026-12-10

### Adicionado

- Identidade visual: símbolo (um "a" cuja haste é um check), logo, banners para os temas claro e escuro e prévia social, em `.github/assets/brand/`.
- Site de documentação em <https://apontiq.com/> (VitePress, em `site/`), publicado no GitHub Pages pelo workflow `docs.yml`, com a referência de cada comando, da configuração, da GitHub Action e de dados e privacidade.
- GIF de demonstração no README, gravado com o VHS a partir de `.github/assets/demo.tape`, com dados inventados e sem rede.
- `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md` (Contributor Covenant 2.1), `SECURITY.md`, formulários de issue (bug e sugestão) e template de PR.
- O log da GitHub Action começa com a versão do Apontiq que rodou e o caminho da fonte.

### Mudado

- README só com o essencial: o que é, como funciona, instalação, começo rápido, comandos, configuração, dados e privacidade e roadmap. A referência completa foi para o site.
- `package.json`: `description` nova, `homepage` no site de documentação e `author` com URL.
- Os exemplos da GitHub Action no README e no site usam a tag da versão (`@v0.1.2`) em vez de `@main`. O site mostra como fixar pelo SHA do commit e como vai funcionar a tag `v1`.
- A GitHub Action fixa pelo SHA completo as actions que usa por dentro (`actions/setup-node` e `actions/cache`).
- O site de documentação fica em inglês na raiz e em pt-BR em `/pt-BR/`, com seletor de idioma em cada página. Os endereços antigos (`/comandos/scan`, `/guia/comecar`) levam à página em pt-BR.
- O README e a `description` do pacote no npm passam para inglês. O README em pt-BR fica em `README.pt-BR.md`, e cada um tem um link para o outro no topo.
- `CONTRIBUTING.md`, `SECURITY.md`, `CODE_OF_CONDUCT.md` (o texto oficial do Contributor Covenant 2.1) e os formulários de issue passam para inglês. Issues e PRs podem ser escritos em inglês ou em português.

### Corrigido

- O aviso de caminhos sensíveis do `--run` passa a ver os arquivos ignorados pelo git dentro de `.github/`, `.husky/`, `.claude/` e `.codex/`, como o `.claude/settings.local.json` e os hooks do husky em `.husky/_/`, e os hooks do git (`.git/hooks/`, ou a pasta do `core.hooksPath`), inclusive um hook que só ganhou permissão de execução.
- O texto de comentário que vai ao modelo e o cabeçalho de onde sai a severidade do bot perdem os comentários HTML até não sobrar nenhum. Antes, um comentário montado com pedaços de outro (`<!-<!-- x -->- y -->`) sobrava depois da limpeza.

## [0.1.1] - 2026-12-08

Mesmo código da 0.1.0. É a primeira versão publicada pelo workflow de release, por trusted publishing, com atestado de proveniência.

## [0.1.0] - 2026-12-08

Primeira versão no npm: `npm install -g apontiq`. Licença MIT. Publicada da máquina do dono, pelo staged publishing do npm, sem proveniência.

### Adicionado

- `apontiq scan`: diagnóstico de review de um repositório a partir dos PRs mergeados, com fechamento dos achados, temas por caminho e classificação das threads (cache fora do repositório).
- `--classifier codex` no `scan`: classifica pelo Codex CLI (`codex exec`) em vez do Claude Code, com a mesma assinatura e sem créditos de API.
- Regras do time no diagnóstico: regras adicionadas ao CLAUDE.md, ao AGENTS.md e às skills, lidas do histórico git, ligadas a um tema e com o efeito medido antes e depois.
- `apontiq preflight`: review previsto para o diff local, com os temas que costumam ser apontados nos caminhos tocados, a probabilidade histórica e exemplos.
- Medição do preflight no diagnóstico: os temas previstos ainda caem no review? Comparação com a linha de base dos PRs sem preflight.
- `apontiq status`: lista de achados de um PR e o fechamento, com `--post` para publicar o commit status `apontiq/fechamento`.
- `apontiq resolve`: brief com os achados pendentes de um PR, para o agente do dev.
- `apontiq reply`: registra a decisão (SHA ou recusa) na thread de um achado.
- `apontiq init`: cria o `.apontiq.json` com os padrões, instala a skill do Claude Code e escreve um bloco marcado no AGENTS.md, com o fluxo de `preflight`, `resolve` e `reply` para os agentes.
- `--run [claude|codex]` no `preflight` e no `resolve`: entrega o brief ao agente do dev (`claude -p` ou `codex exec`), que só edita a árvore de trabalho; commit, push e os `apontiq reply` ficam com o dev, que recebe os próximos passos. O agente padrão vem de `run.agent` no `.apontiq.json`.
- GitHub Action reutilizável (`uses: douglaskurotaki/apontiq@<ref>`) que publica o `apontiq/fechamento` em cada PR, com cache de classificação e `CLAUDE_CODE_OAUTH_TOKEN` opcional.
- Texto de comentário endurecido: o prompt do classificador recua cada linha do comentário (nenhum comentário abre uma thread nova), o brief do `resolve` mantém a sugestão commitável dos bots sem o prompt para agentes, o `status --json` traz `groupState` em cada achado e a skill e o bloco do AGENTS.md do `init` dizem que o texto dos comentários é dado de revisor.
- Pacote npm com só o build, e `npm run smoke`, que empacota, instala num projeto temporário e roda `apontiq --help` e `apontiq --version`. O CI executa o smoke em cada mudança.
- Workflow de release por tag (`v*.*.*`): roda as verificações, publica no npm por trusted publishing (OIDC do GitHub, sem token guardado, com atestado de proveniência), pula a versão que já está no npm e cria a release no GitHub com a seção do CHANGELOG.

### Mudado

- README na ordem do ciclo de um PR (`scan`, `init`, `preflight`, `status`, `resolve`, `reply`), com um "Comece em 5 minutos" no topo e exemplos de saída conferidos com a saída atual; o documento de produto ganha a seção "Estado em 2026-12-07".
- `apontiq status`: as contagens saem de uma conta só, em que um grupo de duplicatas é um achado no estado do grupo e "decidido" é todo achado que já não pede decisão. O cabeçalho mostra achados e threads (`6 achados em 7 threads: 2 pendentes (1 grave) · 4 decididos (…)`), as seções viram Pendentes e Decididos com as mesmas contagens, e a descrição do `--post` bate com elas.
- Os ids de achado ganham o prefixo `a-` (`a-f750f21`), para não se confundirem com SHA de commit no `apontiq reply <id> --sha <sha>`. O `reply` aceita também o id sem prefixo, como saía antes.
- `status --json` e `resolve --json` passam para `schemaVersion: 2`: o `id` traz o prefixo `a-`; no `status`, o `summary` conta achados (`findings` e `byState`) e ganha `threads`, `pending` e `decided`; no `resolve`, cada thread ganha `duplicateOf`.
- O portão do `apontiq/fechamento` falha fechado: o `status`, o `resolve` e o `reply` leem todas as páginas de threads, de comentários de cada thread e de commits do PR (um "Corrigido em <sha>" no 21º comentário ou o SHA de um commit antigo passam a contar). Com classificador, `status --post` publica `failure` quando alguma thread ficou sem tema (lote que falhou, id que o modelo pulou), diz quantas na descrição e sai com código 1. O `scan` mantém os cortes por PR e avisa no relatório quantos PRs tinham mais threads, comentários ou commits do que ele lê.
- `apontiq reply` avisa e para quando a thread já está corrigida ou recusada; `--force` responde mesmo assim, e o `--dry-run` mostra o aviso. Thread resolvida ou desatualizada sem registro passa sem `--force`: a resposta é o registro que falta, e o push da correção desatualiza a thread antes do `reply --sha`. No brief do `resolve`, a thread duplicata leva "duplicata de `<id>`".

[Não lançado]: https://github.com/douglaskurotaki/apontiq/compare/v0.2.0...HEAD
[0.2.0]: https://github.com/douglaskurotaki/apontiq/releases/tag/v0.2.0
[0.1.2]: https://www.npmjs.com/package/apontiq/v/0.1.2
[0.1.1]: https://www.npmjs.com/package/apontiq/v/0.1.1
[0.1.0]: https://www.npmjs.com/package/apontiq/v/0.1.0

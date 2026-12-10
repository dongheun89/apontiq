import type { Messages } from "./en.ts";

export const ptBR: Messages = {
  cli: {
    help: (commands) => `apontiq: o review que aprende e fecha

Uso:
  apontiq <comando> [opções]

Comandos:
${commands}

  apontiq <comando> --help   ajuda de um comando
  apontiq --version          mostra a versão

GitHub: usa GH_TOKEN, GITHUB_TOKEN ou o login do \`gh\`.
Cache: ~/.cache/apontiq/<dono>/<nome> (fora do repositório).
Configuração opcional: .apontiq.json na raiz do repositório.
Idioma: pt-BR com locale pt*, senão inglês (APONTIQ_LANG, LC_ALL, LC_MESSAGES, LANG).
`,
    unknownCommand: (name) => `comando desconhecido "${name}". Veja apontiq --help.`,
    seeCommandHelp: (command) => `Veja apontiq ${command} --help.`,
    unknownOption: (option) => `Opção desconhecida: ${option}.`,
    optionTakesNoValue: (option) => `A opção ${option} não recebe valor.`,
    optionNeedsValue: (option) => `A opção ${option} precisa de um valor.`,
    unexpectedArgument: (value) => `Argumento inesperado: ${value}.`,
  },
  commands: {
    scan: {
      summary: "diagnóstico de review a partir dos PRs mergeados",
      help: `apontiq scan: diagnóstico de review a partir dos PRs mergeados

Lê os PRs mergeados e as threads de review pela API do GitHub, classifica
cada thread por tema com o seu Claude Code (claude -p) ou Codex (codex exec), na sua assinatura,
e imprime o relatório: fechamento dos achados, Placar dos revisores (o
quanto cada bot, os colegas e o autor do PR são ouvidos), temas e review
previsto por caminho. Dentro de um clone local do repositório, a seção
Regras do time lê o histórico git do CLAUDE.md, do AGENTS.md e das
skills e mostra, por regra, a fatia do tema antes e depois de ela entrar.

Os PRs lidos ficam no cache, página a página. O scan seguinte busca só os
PRs mergeados ou atualizados depois do anterior, e os mais antigos que
ainda faltam na janela. Se o limite da API do GitHub parar o scan, rodar o
mesmo comando de novo continua de onde parou.

  --repo <dono/nome>   repositório (padrão: remote origin do diretório atual)
  --since <janela>     90d, 6w, 6m, 1y ou AAAA-MM-DD (padrão: 6m)
  --max-prs <n>        usa só os n PRs mais novos da janela
  --refresh            ignora os PRs do cache e lê a janela de novo no GitHub
  --classifier <nome>  claude ou codex (padrão: .apontiq.json ou claude)
  --model <modelo>     haiku, sonnet, opus... no claude (padrão: sonnet);
                       no codex é opcional (padrão: o do próprio codex)
  --classifier-auth <modo>
                       subscription ou api-key (padrão: .apontiq.json ou
                       subscription); api-key classifica com a chave do ambiente
                       (ANTHROPIC_API_KEY, Bedrock ou Vertex; no codex,
                       CODEX_API_KEY ou OPENAI_API_KEY)
  --batch-size <n>     threads por chamada ao classificador (padrão: 30)
  --concurrency <n>    chamadas em paralelo (padrão: 2)
  --reclassify         classifica de novo, mesmo o que já está no cache
  --no-classify        só busca e mede o fechamento, sem chamar o classificador
  --json               relatório em JSON no lugar de markdown
  --out <arquivo>      grava o relatório no arquivo em vez de imprimir
`,
    },
    preflight: {
      summary: "review previsto para o diff local, antes de abrir o PR",
      help: `apontiq preflight: review previsto para o diff local, antes de abrir o PR

Lê os arquivos que a branch atual muda em relação à base (commits, mudanças
não commitadas e arquivos novos) e cruza os caminhos com o histórico de
review do cache do \`apontiq scan\`. Imprime um brief para o agente do dev
(Claude Code, Codex): os temas que costumam ser apontados nesses caminhos, a
probabilidade histórica e exemplos de comentários passados.

Quando o diretório é um clone do repositório, liga cada tema previsto às
Regras do time (CLAUDE.md, AGENTS.md, skills) que o \`apontiq scan\` já
classificou naquele tema.

Também mostra as Regras do time em vigor cujo texto cita um caminho do diff
(arquivo, diretório ou nome de arquivo), mesmo sem tema previsto, e conta as
demais.

Não chama LLM nem a rede, a não ser com --run. Cada execução fica
registrada no cache do repositório, para medir depois se os temas previstos
apareceram no review.

  --repo <dono/nome>   repositório do cache (padrão: remote origin do diretório atual)
  --base <ref>         base do diff (padrão: branch padrão do origin, ou origin/main)
  --window <janela>    histórico considerado: 90d, 6w, 6m, 1y ou AAAA-MM-DD
                       (padrão: .apontiq.json ou 90d)
  --json               brief em JSON no lugar de markdown
  --run [claude|codex] entrega o brief ao agente (claude -p ou codex exec), que
                       só edita os arquivos; commit, push e o PR ficam com você
                       (padrão do agente: run.agent do .apontiq.json, ou claude)
`,
    },
    status: {
      summary: "achados e fechamento de um PR, em geral aberto",
      help: `apontiq status: achados e fechamento de um PR

Lê as threads de review do PR e mostra o estado de cada achado (pendente,
corrigido, recusado, resolvido sem registro, alterado sem registro), com
tema, marca de grave, link da thread e duplicatas agrupadas. Pendentes
primeiro, graves no topo. Usa o mesmo classificador e o mesmo cache do
scan: só threads novas chamam o classificador.

  apontiq status [PR]  número do PR (padrão: PR aberto da branch atual)

  --repo <dono/nome>   repositório (padrão: remote origin do diretório atual)
  --classifier <nome>  claude ou codex (padrão: .apontiq.json ou claude)
  --model <modelo>     haiku, sonnet, opus... no claude (padrão: sonnet);
                       no codex é opcional (padrão: o do próprio codex)
  --classifier-auth <modo>
                       subscription ou api-key (padrão: .apontiq.json ou
                       subscription); api-key classifica com a chave do ambiente
                       (ANTHROPIC_API_KEY, Bedrock ou Vertex; no codex,
                       CODEX_API_KEY ou OPENAI_API_KEY)
  --no-classify        só o fechamento mecânico e o cache, sem chamar o classificador
  --json               saída em JSON (formato estável, schemaVersion 2)
  --post               publica o commit status apontiq/fechamento no head do PR
                       (failure com algum grave pendente ou thread que o classificador
                       deixou sem tema, senão success); só PR aberto
  --dry-run            com --post, mostra o que seria publicado sem publicar
`,
    },
    resolve: {
      summary: "brief com todos os achados pendentes de um PR",
      help: `apontiq resolve: brief com os achados pendentes de um PR

Escreve, para o agente do dev (Claude Code, Codex), todos os achados do PR que
ainda pedem decisão: duplicatas viram um item só, agrupados por arquivo, graves
primeiro, cada um com tema, local, link da thread e o texto do comentário. O
brief manda o agente avaliar tudo antes de mexer, corrigir o que aceitar num
passe só, fazer commit e push, e registrar cada decisão com \`apontiq reply\`.
Não resolve threads. Um PR mergeado não tem o que resolver.

  apontiq resolve [PR]  número do PR (padrão: PR aberto da branch atual)

  --repo <dono/nome>   repositório (padrão: remote origin do diretório atual)
  --classifier <nome>  claude ou codex (padrão: .apontiq.json ou claude)
  --model <modelo>     haiku, sonnet, opus... no claude (padrão: sonnet);
                       no codex é opcional (padrão: o do próprio codex)
  --classifier-auth <modo>
                       subscription ou api-key (padrão: .apontiq.json ou
                       subscription); api-key classifica com a chave do ambiente
                       (ANTHROPIC_API_KEY, Bedrock ou Vertex; no codex,
                       CODEX_API_KEY ou OPENAI_API_KEY)
  --no-classify        só o fechamento mecânico e o cache, sem chamar o classificador
  --json               saída em JSON (formato estável, schemaVersion 2)
  --run [claude|codex] entrega o brief ao agente (claude -p ou codex exec), que
                       só edita os arquivos; commit, push e os \`apontiq reply\`
                       ficam com você, e o comando imprime os próximos passos
                       (padrão do agente: run.agent do .apontiq.json, ou claude);
                       o agente roda pela assinatura e nunca recebe chave de API,
                       nem com --classifier-auth api-key
`,
    },
    reply: {
      summary: "registra a decisão (SHA ou recusa) na thread de um achado",
      help: `apontiq reply: registra a decisão sobre um achado na thread do PR

Responde na thread, com a sua conta, de um jeito que o status reconhece:
com --sha o achado vira corrigido, com --refuse vira recusado. Nunca
resolve a thread. O SHA só fecha o achado quando a sua conta é a autora
do PR ou do commit citado; se não for, o comando avisa antes de responder.

  apontiq reply <id> --sha <sha>
  apontiq reply <id> --refuse "<motivo>"

  <id>                 id que o status mostra (a-f750f21; aceita também sem o a-),
                       ou o id completo da thread
  --sha <sha>          commit do PR que corrige o achado (7 a 40 caracteres)
  --refuse <motivo>    por que você não vai aplicar
  --message <texto>    texto extra depois da frase padrão
  --pr <n>             número do PR (padrão: PR aberto da branch atual)
  --repo <dono/nome>   repositório (padrão: remote origin do diretório atual)
  --force              responde mesmo numa thread que já está corrigida ou recusada
                       (sem --force, o comando avisa e para)
  --dry-run            mostra a resposta, o alvo e o aviso, sem publicar
`,
    },
    init: {
      summary: "prepara o repositório: .apontiq.json, skill do Claude Code e bloco no AGENTS.md",
      help: `apontiq init: prepara o repositório para os agentes do dev

Na raiz do repositório git (funciona de qualquer subpasta):

  .apontiq.json                     configuração com os padrões; nunca sobrescreve
                                    um arquivo existente
  .claude/skills/apontiq/SKILL.md   skill do Claude Code: quando rodar preflight,
                                    resolve e reply; uma skill existente com outro
                                    conteúdo só é sobrescrita com --force
  AGENTS.md                         o mesmo fluxo para o Codex e outros agentes,
                                    num bloco entre <!-- apontiq:start --> e
                                    <!-- apontiq:end -->; o resto do arquivo fica
                                    como está

Rodar de novo atualiza só o bloco do AGENTS.md. A saída diz, para cada
arquivo, se foi criado, atualizado, pulado ou ficou sem mudança.

  --force     sobrescreve a skill com a versão padrão
  --dry-run   mostra o que mudaria, sem gravar nada
`,
    },
  },
};

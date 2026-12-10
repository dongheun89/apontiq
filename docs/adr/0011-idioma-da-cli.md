# A CLI fala inglês por padrão e pt-BR pelo locale

Até a 0.1.2, tudo o que a CLI imprimia era em pt-BR. A documentação foi para o inglês na #117, e a #136 leva a saída da CLI junto: quem chega pelo npm, por um plugin ou por uma lista em inglês e não lê português para no primeiro comando.

A CLI passa a falar inglês e pt-BR:

- **O idioma vem do ambiente, uma vez.** Ele é resolvido no início do processo pela primeira destas variáveis que não estiver vazia: `APONTIQ_LANG`, `LC_ALL`, `LC_MESSAGES` e `LANG`. As três últimas seguem a precedência do POSIX.
  - Um valor que começa com `pt`, sem diferenciar maiúsculas (`pt_BR.UTF-8`, `pt-BR`, `pt`), dá pt-BR.
  - Qualquer outro valor (`en_US.UTF-8`, `C`, `fr_FR.UTF-8`), ou nenhuma variável, dá inglês.
  - Quem usa hoje com o sistema em pt-BR não vê diferença.
- **Só dois idiomas:** inglês e pt-BR.
- **Sem dependência de i18n** ([ADR-0003](0003-typescript-sem-dependencias-de-runtime.md)). Há uma tabela de mensagens por idioma em `src/i18n/` (`en.ts` e `pt-br.ts`).
  - O tipo das mensagens (`Messages`) vem da tabela em inglês. Uma chave que falta ou sobra em pt-BR é erro de tipo.
  - Um teste compara as chaves das duas tabelas e falha quando uma existe só num idioma.
  - Uma mensagem com valor variável é uma função na tabela, para cada idioma montar a frase na própria ordem.
- **O idioma chega pelo `CommandContext`** (`language`), como os outros efeitos de processo. O `src/domain/` continua puro: as funções que montam texto para o usuário recebem o idioma ou as mensagens por parâmetro. O `fakeContext` dos testes fala pt-BR.
- **Um erro lançado longe do contexto leva a frase dos dois idiomas.** A leitura do `.apontiq.json`, o acesso ao GitHub e ao git, a validação dos valores das opções, o `src/domain/` e os classificadores lançam erro sem saber o idioma. Eles lançam um `LocalizedError` (`src/i18n/localized-error.ts`), que guarda uma função da tabela de mensagens em vez da frase pronta. As classes de erro (`ConfigError`, `GitHubError`, `ClassifierError`…) herdam dele e mantêm o nome.
  - O `main` mostra o erro no idioma de `context.language`, e quem põe um erro numa linha de log usa `errorText(error, language)`.
  - O `message` guarda a frase em pt-BR, para o código que lê o erro sem idioma.
  - Onde o idioma já está à mão (o `run` de um comando, uma função que recebe o idioma), o erro segue como `new Error(<mensagem da tabela>)`.
  - O texto que vem de fora (a mensagem do GitHub, a linha que o `claude` ou o `codex` imprimiu) entra na frase como veio, nos dois idiomas.
- **O que é identificador não muda com o idioma.** Só muda o texto legível ao lado dele. Ficam fixos:
  - os estados (`corrigido`, `ignorado`…) e os slugs de tema no `--json`. Traduzi-los subiria a `schemaVersion` e quebraria quem lê o JSON;
  - o contexto do commit status, `apontiq/fechamento`. Renomeá-lo quebra a proteção de branch de quem o marcou como obrigatório;
  - as chaves e os valores do `.apontiq.json`, inclusive os de `check.mode` (`aviso`, `bloqueio`). Assim o mesmo arquivo serve a um time em que cada pessoa usa um idioma;
  - os nomes dos comandos e das flags, e o `schemaVersion`.
- **O `reply` escreve no idioma de quem roda** (`Fixed in <sha>.` ou `Corrigido em <sha>.`), e o `status` reconhece as duas formas. O fechamento pelo SHA já não depende da frase ([ADR-0005](0005-fechamento-mecanico-primeiro.md), [ADR-0008](0008-sha-so-fecha-pelo-autor.md)). A recusa, nas duas línguas, segue pelo veredito do classificador.
- **O brief do `preflight` e do `resolve` segue o idioma de quem roda**, e a seção final que o `--run` acrescenta para o agente também. Quem roda em inglês lê e entrega ao agente um brief em inglês. A seção proíbe as mesmas coisas nos dois idiomas ([ADR-0006](0006-run-so-edita.md)).
  - O texto dos comentários citados vai como o revisor escreveu, no idioma que for. Ele não é traduzido e continua passando pela limpeza, recuado e citado com `>`, como dado de revisor.
  - Em inglês, o "o que verificar" de cada tema previsto vem de uma tradução da descrição da taxonomia, com um teste que pede uma para cada tema. A descrição em pt-BR continua sendo a da taxonomia, que é também a do prompt do classificador.
  - O `--json` do `preflight` e do `resolve` não muda com o idioma. Por isso a `description` de cada tema previsto e o `label` da severidade seguem em pt-BR nele.
- **A GitHub Action ganha a entrada `language`**, com inglês por padrão. O runner não tem o locale do time.
- **O prompt do classificador não muda.** O usuário não o lê, e mudá-lo mexeria na classificação.

A migração saiu por partes, nas sub-issues da #136, e terminou em 2026-12-10. Desde então, só os identificadores (estados, slugs de tema, `apontiq/fechamento`, chaves do `.apontiq.json`), os campos do `--json` citados acima e o prompt do classificador ficam em pt-BR nos dois idiomas.

## Considered Options

- **pt-BR sempre por padrão, inglês por opção:** não muda nada para quem já usa, mas quem não lê português teria de descobrir a opção antes de entender o primeiro help.
- **Uma flag `--lang` em cada comando:** é explícita, mas vira mais uma flag em todos os comandos. O locale já diz o idioma de quem está no terminal, e `APONTIQ_LANG` cobre quem quer outro.
- **Ler o locale pelo `Intl` do Node:** depende do ICU embutido e do sistema, não das variáveis que o dev controla no terminal e no CI.
- **Uma biblioteca de i18n (formatação ICU, plurais):** seria uma dependência de runtime para dois idiomas (ADR-0003). Os plurais da CLI são poucos e cabem numa função da tabela.

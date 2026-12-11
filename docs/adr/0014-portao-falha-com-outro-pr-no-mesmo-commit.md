# O portão falha enquanto outro PR aberto tem o mesmo commit de cabeça

O `apontiq/fechamento` é um commit status, e o GitHub guarda o commit status por repositório, SHA e contexto, não por PR. Quando dois PRs abertos têm o mesmo commit de cabeça, a execução de um publica por cima da do outro, e vale a última. Num repositório público, qualquer conta abre um PR a partir de uma branch que já existe no repositório. O review de um bot instalado, ou um push na branch, roda o job desse PR, que não tem achados e publica `success` no SHA de um PR do time com um achado grave pendente. Com o status obrigatório, o merge do PR do time sai (#204).

A decisão vem da issue #204.

Antes de publicar, o `status --post` procura os outros PRs abertos do repositório cujo commit de cabeça é o SHA que vai receber o status. Se há algum, o status sai `failure` com essa causa no começo da descrição, e o comando sai com código 1. O relatório sem `--post` avisa abaixo do link do PR, e o `--json` lista esses PRs em `pullRequest.sameHeadPullRequests`.

Como os PRs são encontrados:
- **Duas listas do GitHub:** o `associatedPullRequests` do commit e o da branch de cabeça (`states: OPEN`). A do commit não filtra por estado e traz também os PRs que só contêm o commit (uma branch empilhada). Quando o commit já está na branch padrão, ela traz só o PR mergeado que o trouxe. A lista da branch cobre o PR aberto a partir da branch padrão. Conta o PR aberto, do mesmo repositório base, com o `headRefOid` igual ao SHA, menos o próprio PR.
- **Lidas duas vezes:**
  - junto com o PR, na mesma query, para o relatório e o `--json`;
  - de novo logo antes do POST, numa chamada a mais (1 ponto de rate limit), e é essa leitura que decide o estado, a descrição e o código de saída. Assim conta o PR que abriu ou fechou enquanto as threads eram classificadas.
- **Pelo SHA que recebe o status:** a segunda leitura busca o commit pelo SHA, não pela cabeça atual do PR, que um push durante a execução pode ter mudado.
- **Todas as páginas:** as duas listas são lidas até o fim, e uma lista cortada nunca passa por "nenhum outro PR".
- **Leitura que falha:**
  - Na releitura antes do POST, a falha (inclusive uma lista que o GitHub para de devolver no meio) não impede a publicação: o status sai `failure` com essa causa no começo da descrição, e o comando sai com código 1. Sem publicar, um `success` anterior continuaria no SHA.
  - Na primeira leitura, junto com o PR, a falha para o comando antes de classificar, como qualquer falha ao ler o PR.

O que fica de fora:
- **A corrida entre PRs diferentes não fecha.** Entre a segunda leitura e o POST sobra uma janela curta. Se o outro PR abre e publica `failure` nesse intervalo, este PR ainda publica por cima. Fechar essa janela pediria coordenar as publicações por SHA, e não há onde:
  - a CLI não tem servidor ([ADR-0009](0009-sem-servidor-por-enquanto.md));
  - a API de commit status não tem escrita condicional;
  - o `concurrency` do workflow agrupa por PR.

  A próxima execução de qualquer um dos dois PRs corrige o estado.
- **Status antigo quando nada sai.** Se a leitura do PR falha, ou se o próprio POST falha, o status anterior continua no SHA até a próxima execução.
- **A volta também espera uma execução.** Fechar o outro PR não dispara o workflow deste, então o `failure` fica até o próximo push, review ou comentário de revisão, ou até a execução ser refeita.
- **Branches irmãs com o commit já na branch padrão.** Duas branches diferentes podem apontar para um SHA que já está na branch padrão (duas branches de release no mesmo commit, por exemplo). Aí a lista do commit traz só o PR mergeado, e a da branch só os PRs da própria branch, então o PR da outra branch não aparece. Para cobrir esse caso, cada `status` teria de listar todos os PRs abertos do repositório.
- **PR de fork.** Lida do repositório base, a lista do commit só traz os PRs cuja branch de cabeça mora nele. Um PR de fork com o mesmo SHA não aparece, e a Action não publica o status num PR de fork.
- **Dois PRs legítimos da mesma branch** (um backport para outra base, por exemplo) ficam os dois `failure` até um deles fechar ou ganhar outro commit de cabeça.

## Considered Options

- **Avaliar os dois PRs e publicar o pior estado:** cobraria a classificação das threads do outro PR a cada execução e pediria a configuração da base dele, que pode ser outra. A ordem das publicações também continuaria decidindo o estado.
- **Falhar fechado (a escolhida):** é simples e determinístico, e segue o portão, que já falha na dúvida (uma thread sem tema). O custo é o fluxo raro de dois PRs legítimos no mesmo commit.
- **Um contexto por PR (`apontiq/fechamento` com o número do PR):** ficou fora de escopo na issue. O contexto é identificador, e é ele que a proteção de branch exige.

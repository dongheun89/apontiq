# Sem servidor por enquanto: a Action no lugar do GitHub App

Aplica o [ADR-0001](0001-cli-primeiro-sem-app.md) à pergunta que ele deixou para depois. O Apontiq chega aos times de dois jeitos:
- o pacote npm, para cada dev;
- a GitHub Action reutilizável, que publica o `apontiq/fechamento` em cada PR pelo runner do próprio time.

O GitHub App com servidor ([#10](https://github.com/douglaskurotaki/apontiq/issues/10)) fica adiado.

A Action já entrega o que motivou o App: o fechamento visível para o time todo, em cada PR aberto de uma branch do próprio repositório, sem a CLI na máquina de ninguém. Ela faz isso sem custo fixo. A exceção são os PRs de fork, veja abaixo. O App, em troca, exigiria três coisas:
- **Hospedagem** para receber webhooks.
- **Armazenamento por instalação**, para o ledger e o cache.
- **Classificação paga por créditos de API.** A assinatura do Claude Code de uma pessoa serve para o uso dela e do repositório dela, não para um serviço que classifica o review de outros times.

Hoje não existe usuário externo que pague por isso.

Reabrimos o #10 quando aparecer um destes casos:
- **Instalação em um clique.** Um time que não pode manter um workflow em cada repositório pede o Apontiq instalado de uma vez.
- **PRs de fork.** Um repositório com muitos PRs de fork precisa do fechamento nesses PRs. Neles, a Action não recebe secrets e o token do workflow é somente leitura: ela não classifica nem publica o status, e o fechamento aparece só no log do job.
- **Orçamento de API.** Passa a existir dinheiro para classificar pela Claude API: o App não pode depender da assinatura de ninguém.

O desenho do App continua no #10 e nas seções 3.1, 4 e 5.2 do documento de produto, e o núcleo (taxonomia, fechamento, priors) segue sem dependência de onde roda.

## Consequences

- **Token por repositório.** Cada repositório que quer classificação guarda o próprio `CLAUDE_CODE_OAUTH_TOKEN`, da assinatura de quem mantém o repositório. Sem ele, a Action publica só o fechamento mecânico.
- **Commit status, não check run.** O status sai como commit status do `github-actions[bot]`, sem o estado `neutral` dos check runs. O modo aviso continua sendo um status fora da lista de obrigatórios.
- **Sem histórico central de achados.** O cache de classificação fica no `actions/cache` de cada repositório, e o `scan` continua lendo o histórico direto do GitHub.
- **Sem servidor para manter.** Nada a hospedar e nenhum banco do Apontiq guardando dado de review ([ADR-0004](0004-dados-de-review-fora-do-repositorio.md)). Com a classificação ligada, o texto dos comentários vai ao modelo da Anthropic pelo `claude -p`, como na CLI.
- **PRs de fork sem status.** Neles a Action só escreve o fechamento no log do job.

## Considered Options

- **Fazer o App agora:** resolve instalação em um clique e PRs de fork, mas cria custo fixo de hospedagem e de API antes de haver quem o use.
- **App sem classificação** (só o fechamento mecânico, sem custo de API): ainda pede hospedagem e entrega menos que a Action com o token.
- **Servidor que roda a CLI com a assinatura do dono para outros repositórios:** usa uma assinatura individual como serviço para terceiros. Descartado.

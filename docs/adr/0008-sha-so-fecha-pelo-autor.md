# O SHA só fecha o achado quando vem do autor do PR ou do commit

Restringe o passo 1 do [ADR-0005](0005-fechamento-mecanico-primeiro.md). Pelo ADR-0005, qualquer resposta que citasse um SHA de commit do PR fechava o achado como corrigido. Isso valia de qualquer pessoa e em qualquer redação: o revisor escrevendo "ainda quebra em abc1234", um bot citando um commit, ou um estranho num repositório público. Um achado grave saía do portão do `apontiq/fechamento` sem ninguém ter corrigido nada.

A regra passa a ser: uma resposta que cita um commit do PR fecha o achado como corrigido só quando o autor da resposta é
- o autor do PR, ou
- o autor do commit citado, pela conta do GitHub ligada ao e-mail do commit.

Quem fez a correção afirma a correção. As outras respostas com SHA seguem o caminho de uma resposta sem SHA: o veredito do classificador decide.

Detalhes:
- **Bots nunca fecham pelo SHA**, nem quando são os autores do PR (Dependabot, Renovate). Um bot que cita um commit está relatando, não afirmando uma correção, e o texto dele é o mais fácil de manipular. Num PR de bot corrigido por uma pessoa, quem fecha é a pessoa que fez o commit.
- **O comentário de abertura nunca conta**, nem quando é do autor do PR: ele é o próprio review.
- **Commit sem conta do GitHub.** Quando o e-mail do commit não está ligado a nenhuma conta, o GitHub devolve `author.user` nulo e o autor do commit fica desconhecido: só o autor do PR fecha com esse SHA. O mesmo vale para os PRs no `pull-requests.json` gravado antes desta decisão, que não têm os autores dos commits, e para o e-mail ligado a uma conta que o GitHub não devolve mais (suspensa ou apagada): aí o `author.user` volta nulo com um erro `NOT_FOUND` nesse caminho, o resto da resposta vem certo, e o comando segue com o autor desconhecido.
- **`ghost`**, o login que o GitHub dá a toda conta apagada, nunca fecha: dois comentários de `ghost` podem ser de duas pessoas diferentes.
- **Logins comparados sem diferenciar maiúsculas**, como o GitHub faz.
- **`apontiq reply --sha`** responde pela conta do token. Quando essa conta não é a autora do PR nem do commit citado (ou é um bot), o comando avisa antes de responder que a resposta não fecha o achado pelo SHA, vai depender do classificador, e diz quem deveria responder. O aviso não impede a resposta.

## Considered Options

- **Manter o ADR-0005 (qualquer resposta com SHA fecha):** simples, mas qualquer comentário com um SHA tira um grave do portão.
- **Só o autor do PR:** deixa de fora o colega que empurrou a correção num PR alheio, um fluxo comum em pareamento e em PRs de bot.
- **Qualquer pessoa com permissão de escrita no repositório:** exige uma chamada a mais por autor e ainda aceita o revisor dizendo "ainda quebra em abc1234".

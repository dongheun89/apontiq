# A severidade que o bot escreve conta como sinal de grave

Os bots de review dizem a gravidade no próprio comentário: o Codex usa os selos P0 a P3, o CodeRabbit usa Critical, Major, Minor e Trivial. Grave era só o tema, então um P0 de `sem-teto` passava como leve e um P2 de `corrida-lock` derrubava o `apontiq/fechamento`. Como o grave decide esse status, mudar a regra muda o que bloqueia um PR.

Decisões:
- **A severidade do bot conta.** É a avaliação de quem leu o diff, escrita no texto, sem custo de classificação: vale até com `--no-classify`. O Apontiq a lê do texto bruto do comentário, antes da limpeza que tira os selos.
- **Só o nível mais alto.** Um achado é grave quando o tema é grave OU a severidade é P0 / Critical. P1 e Major aparecem no `status`, no `resolve` e no `--json`, mas não mudam o grave: bots marcam Major em muita coisa, e tratar tudo isso como grave faria o status falhar quase sempre e perder o sentido.
- **Só o comentário de abertura de um bot.** Uma pessoa pode colar um selo P0 num comentário (por engano ou para forçar um status vermelho), e o texto de resposta é de terceiros. A severidade vale quando o autor da abertura é um bot (`reviewerKind`). A leitura olha só o começo do corpo, onde os bots escrevem o selo, para não pegar uma citação mais abaixo.

Cada formato conhecido é uma linha na tabela de `src/domain/bot-severity.ts`; um bot novo é uma linha nova.

## Considered Options

- **Todo P0/P1/Critical/Major como grave:** mais sensível, mas o `apontiq/fechamento` passaria a falhar na maioria dos PRs com review de bot.
- **Pedir a severidade ao classificador:** gasta chamada, depende do cache e discorda do bot sem motivo. O bot já escreveu o valor.
- **Aceitar severidade em qualquer comentário:** deixaria qualquer pessoa no PR derrubar o status colando um selo.

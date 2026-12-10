# Estudo aberto: números agregados de repositórios públicos

Atualiza o [ADR-0004](0004-dados-de-review-fora-do-repositorio.md). Pelo ADR-0004, só os números agregados do `scan` do próprio Apontiq podem aparecer no README e no site. O estudo aberto (#135) roda o `apontiq scan` em repositórios públicos de outros donos e publica o resultado no site. O dado é público, mas é de terceiros: o estudo precisa de uma exceção com limites claros.

O dono decidiu em 2026-12-10.

Podem entrar no repositório e no site:
- números agregados de vários repositórios públicos, calculados com o `apontiq scan`;
- a lista dos repositórios analisados, no método, para quem quiser reproduzir;
- logins de bots, porque são produtos, não pessoas.

Não entram:
- números de um repositório só;
- texto de comentário de review;
- nome ou login de pessoa;
- links de PR ou de thread;
- a saída bruta do `scan` (o `--json`, o markdown e o cache), que fica fora do repositório como manda o ADR-0004.

Detalhes:
- **Número por bot só com o bot em 3 ou mais repositórios.** Um bot conta num repositório quando abriu pelo menos uma thread na janela. Com menos de 3, o número do bot é, na prática, o de um ou dois repositórios.
- **Repositório de conta pessoal.** O endereço `dono/nome` de um repositório de conta pessoal traz o login de uma pessoa. Ele entra só na lista do método, como endereço do projeto, e nunca ao lado de um número.
- **Mediana entre repositórios é agregado; mínimo e máximo não.** O mínimo e o máximo são o número de um repositório só.
- **Critério antes de rodar.** Os repositórios saem de um procedimento mecânico, escrito antes das buscas e publicado com os números, para ninguém poder dizer que foram escolhidos a dedo.
- **A exceção do ADR-0004 continua.** O diagnóstico do próprio Apontiq segue no README e no site, como antes.

## Considered Options

- **Manter o ADR-0004 como está:** nenhum dado de terceiros no site, e o lançamento fica sem o dado próprio que a #133 pede.
- **Publicar por repositório:** mais fácil de comparar, mas mede times que não pediram para ser medidos e convida a ler o número como nota do time.
- **Publicar sem a lista de repositórios:** protege mais, mas ninguém consegue reproduzir, e um estudo que não se reproduz não convence.
- **Esconder o nome dos bots:** tira o que o estudo tem de útil. Um bot é um produto, e o fornecedor já publica números sobre si.

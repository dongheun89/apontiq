# CLI primeiro, publicando pela conta do dev; GitHub App depois

O piloto roda em repositórios pessoais, sem instalar nada no GitHub. O que o App faria, como fechamento e check, começa como comando da CLI e publica pela conta do próprio dev (commit status, respostas em threads). Assim validamos o produto sem pedir aprovação de organização nem manter servidor.

O App vem depois, reaproveitando o mesmo núcleo: taxonomia, regras de fechamento e priors.

## Consequences

- Um commit status publicado por usuário não tem o estado `neutral` dos check runs. O modo aviso usa um status não obrigatório na proteção de branch.
- Tudo o que a CLI publica aparece com o nome do dev, não de um bot.

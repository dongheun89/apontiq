---
paths:
  - "src/main.ts"
  - "src/commands/**"
  - "src/report/**"
  - "src/action/**"
---

# Saída da CLI

- Erro para o usuário é `throw new Error("<frase em pt-BR>.")`. O `main` imprime `apontiq: <mensagem>` no stderr e sai com 1. Um comando desconhecido sai com 2.
- Quando um comando precisa de outro código de saída, ele o devolve em `run()`. O `--run` repassa o código do agente.
- O resultado vai para `context.stdout`. Progresso e avisos vão para `context.log` (stderr), uma linha por vez.
- Quando existe um próximo passo, a mensagem diz qual é, com o comando ("Rode `apontiq scan` primeiro", "Veja apontiq <comando> --help").
- Os erros do `parseArgs` chegam do Node em inglês, e o `userMessage` de `src/main.ts` os traduz. Um código de erro novo do `parseArgs` ganha um caso lá.
- Uma flag ou um comportamento novo atualiza o `help` do módulo do comando e a página dele nas duas línguas (`site/commands/` e `site/pt-BR/comandos/`), com exemplo de comando e de saída. Os dois READMEs só mudam quando muda o essencial.

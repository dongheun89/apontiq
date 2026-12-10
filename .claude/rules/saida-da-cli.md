---
paths:
  - "src/main.ts"
  - "src/commands/**"
  - "src/report/**"
  - "src/action/**"
  - "src/i18n/**"
---

# Saída da CLI

- Tudo o que o usuário lê sai das tabelas de `src/i18n/`, no idioma de `context.language` (ADR-0011). Uma mensagem nova nasce em `en.ts` e em `pt-br.ts` no mesmo PR. O tipo vem da tabela em inglês, então a chave que falta numa delas é erro de tipo. Mensagem com valor variável é uma função na tabela.
- O código que a #136 ainda não migrou imprime em pt-BR. Ao mexer numa mensagem dessas, leve-a para as tabelas.
- Os estados, os slugs de tema, o `apontiq/fechamento` e as chaves do `.apontiq.json` são identificadores: não passam pelas tabelas.
- Erro para o usuário é `throw new Error(<mensagem da tabela>)`. O `main` imprime `apontiq: <mensagem>` no stderr e sai com 1. Um comando desconhecido sai com 2.
- Quando um comando precisa de outro código de saída, ele o devolve em `run()`. O `--run` repassa o código do agente.
- O resultado vai para `context.stdout`. Progresso e avisos vão para `context.log` (stderr), uma linha por vez.
- Quando existe um próximo passo, a mensagem diz qual é, com o comando ("Run `apontiq scan` first" / "Rode `apontiq scan` primeiro", "See apontiq <command> --help" / "Veja apontiq <comando> --help").
- Os erros do `parseArgs` chegam do Node num inglês de programador, e o `userMessage` de `src/main.ts` os reescreve no idioma escolhido. Um código de erro novo do `parseArgs` ganha um caso lá.
- Uma flag ou um comportamento novo atualiza o help do comando nas duas tabelas (`commands.<nome>.help`) e a página dele nas duas línguas (`site/commands/` e `site/pt-BR/comandos/`), com exemplo de comando e de saída. Os dois READMEs só mudam quando muda o essencial.

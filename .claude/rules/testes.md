---
paths:
  - "test/**"
---

# Testes

- Monte os dados com os construtores de `test/fixtures.ts`:
  - `comment`, `thread` e `pullRequest` criam objetos do domínio;
  - `prNode` e `threadNode` criam respostas no formato do GraphQL;
  - `CODERABBIT_BODY` é uma abertura de bot realista.
- Para simular o GitHub, passe `graphql` ou `rest` com respostas fixas, no `fakeContext` ou nas deps de `run<Algo>`. Por padrão, os dois lançam "no network in tests".
- O classificador falso é um objeto que implementa `Classifier` (`src/classify/classifier.ts`) e devolve o mapa esperado.
- Processos filhos entram pela função injetada: `run` nos classificadores e `spawn` no agente. Grave as chamadas e confira os argumentos e o ambiente (veja `recorder` em `test/run-agent.test.ts`).
- O `fakeContext` fala pt-BR. Uma mensagem nova tem teste nos dois idiomas: para o inglês, passe `language: "en"` no `fakeContext` ou o idioma à função que monta o texto.
- `test/cli.test.ts` é o único teste que roda o CLI de verdade (`process.execPath`), e só para o help, o `--version` e os erros de argumento. Ele tira o locale do ambiente e passa o idioma de cada caso, para o locale de quem roda os testes não mudar o resultado.
- Nomes de teste ficam em inglês e descrevem o comportamento (`"logs one progress line per batch of rules"`).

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
- `test/cli.test.ts` é o único teste que roda o CLI de verdade (`process.execPath`), e só para `--help` e `--version`.
- Nomes de teste ficam em inglês e descrevem o comportamento (`"logs one progress line per batch of rules"`).

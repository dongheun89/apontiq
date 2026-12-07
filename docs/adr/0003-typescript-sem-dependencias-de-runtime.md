# TypeScript sem build no desenvolvimento e sem dependências de runtime

Em desenvolvimento, o Node 24 roda `.ts` direto (type stripping); o build com `tsc` acontece só para publicar, porque o Node se recusa a remover tipos dentro de `node_modules`. Por isso o código usa só sintaxe apagável: nada de `enum`, `namespace` ou parameter properties.

A CLI não tem dependência de runtime:
- `fetch` para o GraphQL do GitHub;
- `node:util` (`parseArgs`) para os argumentos;
- `node:child_process` para o `claude`.

Uma dependência nova precisa de ADR.

## Considered Options

- **JS com JSDoc:** dispensaria o build, mas perderia a checagem de tipos mais forte.
- **Octokit:** fica para o GitHub App, onde autenticação de instalação e webhooks justificam a dependência.

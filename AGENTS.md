# Repository Guidelines

## Estrutura

- O código fica em `src/`, separado por área: `github/`, `classify/`, `domain/`, `report/`, `store/` e `commands/`.
- `domain/` só tem funções puras, sem I/O.
- Os testes ficam em `test/`, com um arquivo por área e fixtures em `test/fixtures.ts`.
- A documentação de produto fica em `docs/product/`; as decisões técnicas, em `docs/adr/`; o vocabulário, em `GLOSSARY.md`.

## Comandos

- `npm install`: instala as dependências de desenvolvimento.
- `npm test`: suíte completa com `node:test`.
- `npm run typecheck`: checagem de tipos de `src/` e `test/`.
- `npm run build`: gera `dist/`, necessário para publicar e para o `npm link`.
- `npm run dev -- scan --repo dono/nome`: roda a CLI sem build.

## Estilo

- TypeScript só com sintaxe apagável: sem `enum`, `namespace` ou parameter properties. Imports relativos com extensão `.ts`.
- Indentação de dois espaços, aspas duplas, ponto e vírgula, funções pequenas.
- camelCase em funções e variáveis; arquivos em minúsculas com hífen.
- Mensagens ao usuário, relatório e help em pt-BR.
- Não adicione dependência de runtime sem uma ADR justificando. Hoje não há nenhuma.
- Comentários só quando registram uma restrição que o código não mostra.

## Testes

- Cubra as funções puras com testes unitários (fechamento, priors, prompt, parse de entrada).
- Teste a orquestração com fakes de `GraphQL` e de `Classifier`.
- Nenhum teste chama a rede nem o `claude` de verdade.
- Rode `npm test` e `npm run typecheck` antes de concluir qualquer mudança.

## Documentação

- Toda mudança de comportamento atualiza o `README.md`, com exemplos concretos de comando e de saída.
- Decisões técnicas difíceis de reverter viram ADR em `docs/adr/NNNN-slug.md` (numeração sequencial).
- Use os termos do `GLOSSARY.md` em código, issues e PRs.

## Commits e PRs

- Mensagens curtas no imperativo, por exemplo `Add path priors to scan report`.
- O PR traz um resumo, como foi verificado e o problema que resolve.

## Segurança e privacidade

- Não versione `.env`, tokens ou dados de repositórios analisados. O cache vive fora do repositório, em `~/.cache/apontiq`.
- Fixtures usam dados inventados.
- Mudanças em `classify/claude-code.ts` precisam manter duas proteções: a remoção de `ANTHROPIC_API_KEY` do ambiente do filho e o isolamento com `--safe-mode`, `--tools ""` e cwd temporário.
- Mudanças em `agent/run.ts` (o `--run`) precisam manter o agente só editando (ADR-0006): modo restrito sem MCP no Claude Code, configuração do usuário ignorada e rede desligada no Codex, nada de bypass de permissões, sandbox com acesso total ou ferramentas que executem código ou enviem algo para fora.
- Todo processo filho de modelo ou agente recebe o ambiente de `childEnv` (`src/child-env.ts`): sem as chaves de API e sem os tokens do GitHub.

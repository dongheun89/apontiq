---
paths:
  - "src/classify/**"
  - "src/agent/**"
  - "src/child-env.ts"
  - "src/domain/comment-text.ts"
  - "src/report/resolve.ts"
---

# Chamadas de modelo e de agente

- As flags de cada chamada de `claude -p` e `codex exec` estão no ADR-0002 (classificação), no ADR-0006 (`--run`) e no site: `site/guide/privacy.md` (classificação) e `site/commands/run.md` (`--run`), com a tradução em `site/pt-BR/`. Se mudar uma flag, atualize o ADR e as páginas no mesmo PR.
- `--bare` não serve: ele só aceita `ANTHROPIC_API_KEY` e ignora o login da assinatura. O classificador fica isolado com `--safe-mode`, `--tools ""` e cwd em `os.tmpdir()`.
- Com `ANTHROPIC_API_KEY` no ambiente, o Claude Code cobra como API, porque a chave tem precedência sobre o login. Por isso o ambiente do filho sai de `childEnv`, e isso tem teste.
- A resposta estruturada vem em `structured_output` no JSON de `--output-format json`. Quando `is_error` é true, a mensagem está em `result`.
- O prompt usa ids curtos (`t1`, `t2`…), e o `parseItems` descarta o que sai do schema. Um id que o modelo pulou fica fora do mapa, e o cache guarda só o que voltou. A thread que ficou sem entrada é classificada de novo na próxima execução. Com `--reclassify`, a thread pulada mantém a entrada antiga, que só é refeita se as respostas ou a taxonomia mudarem. No `scan`, uma entrada sem `peopleVerdict` também é refeita, mas só numa thread com resposta de bot e de pessoa (#146).
- O texto de comentário entra no prompt ou no brief só depois de `cleanCommentText` e `indentCommentText`, recuado e citado como dado do revisor.

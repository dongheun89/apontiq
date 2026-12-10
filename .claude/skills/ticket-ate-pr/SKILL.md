---
name: ticket-ate-pr
description: Leva uma issue do Apontiq com o rótulo ready-for-agent até um PR aberto. Lê o ticket e o spec pai, cria a branch, escreve o teste primeiro, roda as verificações, atualiza a documentação (site e README) e o CHANGELOG e abre o PR no formato do repositório. Use quando pedirem para pegar, implementar ou fazer um ticket ou issue (#N) do Apontiq.
---

# Do ticket ao PR

As convenções de branch, commit, PR e docs estão no `AGENTS.md`. Esta skill põe essas convenções em ordem.

1. **Ler.** Rode `gh issue view <N> --json number,title,body,labels,comments`.
   - Confira se a issue tem `ready-for-agent` e se todo item do `Blocked by` está fechado. Se faltar algo, pare e diga o que é.
   - Leia o spec pai (`## Parent`) e os ADRs que a issue cita ou que cobrem a área (`docs/adr/`).
   - Pronto quando você souber dizer, para cada critério de aceite, qual arquivo ele toca.
2. **Branch.** A partir da `main` atualizada: `git switch -c <tipo>/<N>-<slug>`.
3. **Teste primeiro.** Para cada critério com comportamento, escreva o teste em `test/` e veja-o ficar vermelho pelo motivo certo antes de mexer em `src/`.
   - Pronto quando todo critério testável tiver um teste que falhou sem a mudança.
4. **Implementar** até os testes ficarem verdes, dentro dos invariantes do `AGENTS.md`.
5. **Docs.**
   - A página do comando nas duas línguas (`site/commands/` e `site/pt-BR/comandos/`), com exemplo de comando e de saída. Os dois READMEs (`README.md` e `README.pt-BR.md`) só quando muda o essencial.
   - `cd site && npm run build`, que falha com link quebrado entre páginas.
   - Uma linha em `## [Não lançado]` do CHANGELOG, se o usuário vê a mudança.
   - ADR, se a decisão é difícil de reverter.
6. **Verificar.** Rode `npm run typecheck` e `npm test`. Se mexeu no empacotamento, rode também `npm run smoke`. Depois releia os critérios de aceite um por um.
   - Os critérios que pedem teste manual (E2E no sandbox, execução real de `--run`) ficam listados no PR para o dono.
   - Pronto quando cada critério estiver cumprido ou listado como pendente, com o motivo.
7. **Commit e PR.**
   - Commits curtos em inglês, no imperativo.
   - PR com título `[#N] tipo: frase em inglês`.
   - Corpo em pt-BR. A primeira linha é `Closes #N` quando o PR cumpre todos os critérios, e `Refs #N` quando algum ficou pendente, para o merge não fechar a issue antes da hora. Depois vêm `## Por que`, `## O que muda`, `## Como revisar` e `## Verificação`. A verificação diz que o teste novo falha sem a mudança e traz a contagem do `npm test`.
   - Pronto quando o PR estiver aberto e o CI tiver passado.

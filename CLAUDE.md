@AGENTS.md

<!--
Para mantenedores: o AGENTS.md, importado acima, é o arquivo comum ao Claude Code e ao Codex. Este arquivo guarda
só o que é do Claude Code. Onde mora cada coisa:
- regra de uma área do código: .claude/rules/<tema>.md, com `paths` no frontmatter (carrega quando o Claude abre
  um arquivo da área);
- procedimento de vários passos: .claude/skills/<nome>/SKILL.md;
- o que precisa acontecer sempre: um hook em .claude/settings.json (hoje: typecheck e testes antes de `git commit`);
- preferência pessoal: CLAUDE.local.md, que fica fora do git.
Para ver o que carregou numa sessão, use /context all. Para auditar as instruções, use /doctor prompt-audit.
-->

## Claude Code

- Commit e PR saem sem linha de atribuição (`Co-Authored-By`, "Generated with Claude Code"), como o resto do histórico. O `.claude/settings.json` já desliga as duas.
- Um release publica no npm e não se desfaz. Quando pedirem uma versão nova, peça ao dono para rodar `/release`.

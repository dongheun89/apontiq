# Preparar o repositório para os agentes: `apontiq init`

Deixa o repositório pronto para o agente do dev saber quando usar o Apontiq. Roda uma vez, na raiz do repositório ou em qualquer subpasta dele.

```bash
apontiq init --dry-run      # mostra o que mudaria, sem gravar
apontiq init
apontiq init --force        # volta a skill para a versão padrão
```

```
$ apontiq init --dry-run
apontiq init --dry-run: nada foi gravado. Sem a flag, o init faria:
  criado  .apontiq.json
  criado  .claude/skills/apontiq/SKILL.md
  criado  AGENTS.md

$ apontiq init
apontiq init:
  pulado       .apontiq.json (já existe; o init nunca sobrescreve a configuração)
  criado       .claude/skills/apontiq/SKILL.md
  atualizado   AGENTS.md (só o bloco do apontiq)
```

## Arquivos

| Arquivo | O que o `init` faz |
|---|---|
| `.apontiq.json` | Cria com os padrões da [configuração](/pt-BR/guia/configuracao). Se já existe, pula: nunca sobrescreve |
| `.claude/skills/apontiq/SKILL.md` | Skill do Claude Code: rodar `apontiq preflight` antes de abrir o PR, `apontiq resolve` ao tratar o review e `apontiq reply` depois de cada correção ou recusa. Uma skill existente com outro conteúdo só é sobrescrita com `--force` |
| `AGENTS.md` | O mesmo fluxo para o Codex e outros agentes, num bloco entre `<!-- apontiq:start -->` e `<!-- apontiq:end -->`. O resto do arquivo fica como está; sem AGENTS.md, cria o arquivo só com o bloco |

A skill e o bloco saem do mesmo texto. Rodar de novo reescreve só o bloco marcado, sem duplicar nada. Se os marcadores estiverem quebrados (um sem o outro, fora de ordem ou repetidos), o comando para com erro antes de gravar qualquer arquivo.

Cada arquivo sai como `criado`, `atualizado`, `sem mudança` ou `pulado`. Os arquivos gerados são para versionar no repositório: o time inteiro passa a ter a skill e o bloco.

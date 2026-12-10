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
  pulado      .apontiq.json (já existe; o init nunca sobrescreve a configuração)
  criado      .claude/skills/apontiq/SKILL.md
  atualizado  AGENTS.md (só o bloco do apontiq)
```

## Arquivos

| Arquivo | O que o `init` faz |
|---|---|
| `.apontiq.json` | Cria com os padrões da [configuração](/pt-BR/guia/configuracao). Se já existe, pula: nunca sobrescreve |
| `.claude/skills/apontiq/SKILL.md` | Skill do Claude Code: rodar `apontiq preflight` antes de abrir o PR, `apontiq resolve` ao tratar o review e `apontiq reply` depois de cada correção ou recusa. Uma skill existente com outro conteúdo só é sobrescrita com `--force` |
| `AGENTS.md` | O mesmo fluxo para o Codex e outros agentes, num bloco entre `<!-- apontiq:start -->` e `<!-- apontiq:end -->`. O resto do arquivo fica como está; sem AGENTS.md, cria o arquivo só com o bloco |

A skill e o bloco saem do mesmo texto. Rodar de novo reescreve só o bloco marcado, sem duplicar nada. Se os marcadores estiverem quebrados (um sem o outro, fora de ordem ou repetidos), o comando para com erro antes de gravar qualquer arquivo.

Cada arquivo sai como `criado`, `atualizado`, `sem mudança` ou `pulado`. Os arquivos gerados são para versionar no repositório: o time inteiro passa a ter a skill e o bloco.

## Idioma

A saída, a skill e o bloco do AGENTS.md saem no [idioma](/pt-BR/comandos/#idioma) da CLI: pt-BR com locale `pt*`, senão inglês. O `.apontiq.json` é o mesmo nos dois idiomas, porque as chaves e os valores dele são identificadores.

Rodar o `init` de novo no outro idioma troca o bloco do AGENTS.md no lugar, então o arquivo nunca fica com dois blocos. A skill fica como está, como qualquer skill com outro conteúdo, e só muda com `--force`:

```bash
APONTIQ_LANG=en apontiq init              # a skill e o bloco em inglês
APONTIQ_LANG=pt-BR apontiq init           # troca o bloco, pula a skill
APONTIQ_LANG=pt-BR apontiq init --force   # troca a skill também
```

```
$ APONTIQ_LANG=pt-BR apontiq init
apontiq init:
  pulado      .apontiq.json (já existe; o init nunca sobrescreve a configuração)
  pulado      .claude/skills/apontiq/SKILL.md (é a versão em inglês; use --force para trocar pela versão em pt-BR)
  atualizado  AGENTS.md (só o bloco do apontiq)
```

Num time em que cada pessoa usa um locale, defina o `APONTIQ_LANG` ao rodar o `init`, para o bloco não trocar de idioma a cada pessoa que o roda.

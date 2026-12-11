# Configuração

Um `.apontiq.json` opcional na raiz do repositório muda os padrões. As flags têm precedência sobre ele.

```json
{
  "classifier": { "provider": "claude", "model": "sonnet" },
  "graveThemes": ["n-mais-1"],
  "check": { "mode": "aviso" },
  "preflight": { "window": "90d", "minLift": 2, "minSupport": 3 },
  "run": { "agent": "claude" }
}
```

| Chave | Padrão | O que faz |
|---|---|---|
| `classifier.provider` | `claude` | `claude` ou `codex` |
| `classifier.model` | `sonnet` no claude; o do próprio codex no codex | Modelo do classificador |
| `classifier.auth` | `subscription` | `subscription` (o login do Claude Code ou do Codex) ou `api-key`: o classificador usa a chave de API ou a conta de nuvem do ambiente, cobrado nela (veja [Dados e privacidade](/pt-BR/guia/privacidade#modo-api-key)) |
| `graveThemes` | `[]` | Temas que este time também trata como graves, além dos da taxonomia |
| `check.mode` | `aviso` | `aviso` ou `bloqueio`, para o check de fechamento |
| `preflight.window` | `90d` | Janela do histórico do `preflight` (a flag `--window` tem precedência) |
| `preflight.minLift` | `2` | Lift mínimo para um tema entrar no review previsto |
| `preflight.minSupport` | `3` | Mínimo de threads do tema no caminho |
| `run.agent` | `claude` | `claude` ou `codex`: o agente de um `--run` sem valor no `preflight` e no `resolve` |

O [`apontiq init`](/pt-BR/comandos/init) cria o arquivo com os padrões. Chave desconhecida, tema que não existe na [taxonomia](/pt-BR/guia/como-funciona#temas-e-graves) ou valor de tipo errado param o comando com a lista de erros. O `check.mode` não muda o que o `status --post` publica: o bloqueio vem de marcar o status como obrigatório na proteção de branch (veja [Aviso ou bloqueio](/pt-BR/comandos/status#aviso-ou-bloqueio)). A [GitHub Action](/pt-BR/github-action) lê o `.apontiq.json` da branch base do PR, nunca do código do PR.

## Variáveis de ambiente

| Variável | O que faz |
|---|---|
| `GH_TOKEN`, `GITHUB_TOKEN` | Token do GitHub. Sem eles, a CLI usa o login do `gh` (`gh auth token`) |
| `APONTIQ_LANG` | Idioma da CLI: um valor `pt*` dá pt-BR, e qualquer outro, inglês. Sem ela, decidem `LC_ALL`, `LC_MESSAGES` e `LANG` (veja [Idioma](/pt-BR/comandos/#idioma)) |
| `APONTIQ_CACHE_DIR` | Pasta do cache, no lugar de `~/.cache/apontiq` |
| `XDG_CACHE_HOME` | Base do cache quando `APONTIQ_CACHE_DIR` não está definido |
| `ANTHROPIC_API_KEY`, `CODEX_API_KEY`, `OPENAI_API_KEY`, variáveis do Bedrock, do Vertex, do Foundry, do Claude Platform on AWS e do Claude Models on Google Cloud, do perfil e da federação da Anthropic (`ANTHROPIC_PROFILE`, `ANTHROPIC_FEDERATION_RULE_ID`…) e da identidade de workload do Codex (`OPENAI_FEDERATION_RULE_ID`, `OPENAI_IDENTITY_TOKEN_FILE`) | Só com `classifier.auth: "api-key"` (ou `--classifier-auth api-key`): a credencial do classificador. Fora disso, o Apontiq as tira de toda chamada de modelo e de agente ([Dados e privacidade](/pt-BR/guia/privacidade#modo-api-key)) |

## Cache

O cache fica fora do repositório, em `~/.cache/apontiq/<dono>/<nome>`, e guarda os PRs lidos, as classificações das threads, o tema de cada Regra do time e o registro das execuções do `preflight`. Rodar de novo só busca os PRs mergeados ou atualizados depois do `scan` anterior (veja [Cache e retomada](/pt-BR/comandos/scan#cache-e-retomada)) e só classifica as threads e as regras novas, e as threads que receberam respostas depois de classificadas. Mudar a versão da taxonomia descarta o que veio da versão anterior, e `apontiq scan --reclassify` refaz tudo.

Dois processos do Apontiq no mesmo repositório (o `status` local e um `scan`, por exemplo) não apagam as classificações um do outro: cada gravação relê o arquivo e mescla por thread, ficando com a classificação mais recente. Cada PR lido pelo `scan` é um arquivo próprio, gravado de uma vez, então dois `scan`s nunca deixam um PR pela metade. Os arquivos e o que cada um guarda estão em [Dados e privacidade](/pt-BR/guia/privacidade#o-que-fica-em-cache-local).

# Comandos

```bash
apontiq <comando> [opções]
apontiq <comando> --help   # ajuda de um comando
apontiq --version
```

| Comando | Quando usar | O que faz | Fala com |
|---|---|---|---|
| [`scan`](/pt-BR/comandos/scan) | Uma vez, e de tempos em tempos | Diagnóstico de review a partir dos PRs mergeados: fechamento, Placar dos revisores, temas, review previsto por caminho, Regras do time e medição do preflight | GitHub (leitura) e classificador |
| [`init`](/pt-BR/comandos/init) | Uma vez por repositório | Cria o `.apontiq.json`, a skill do Claude Code e um bloco no AGENTS.md | Só arquivos locais |
| [`preflight`](/pt-BR/comandos/preflight) | Antes de abrir o PR | Review previsto para o diff local, com a probabilidade histórica e exemplos | Só o git local e o cache |
| [`status`](/pt-BR/comandos/status) | Com o PR aberto | Achados e fechamento do PR; `--post` publica o commit status `apontiq/fechamento` | GitHub e classificador |
| [`resolve`](/pt-BR/comandos/resolve) | Depois do review | Brief com todos os achados pendentes, para o agente do dev | GitHub e classificador |
| [`reply`](/pt-BR/comandos/reply) | Depois de cada correção ou recusa | Registra a decisão (`--sha` ou `--refuse`) na thread do achado | GitHub (escrita) |

O `preflight` e o `resolve` aceitam [`--run [claude|codex]`](/pt-BR/comandos/run), que entrega o brief ao agente do dev em vez de imprimi-lo. O agente só edita arquivos.

## Opções comuns

| Opção | Comandos | O que faz |
|---|---|---|
| `--repo <dono/nome>` | todos menos `init` | Repositório; o padrão é o remote `origin` do diretório atual |
| `--classifier <nome>` | `scan`, `status`, `resolve` | `claude` (`claude -p`) ou `codex` (`codex exec`) |
| `--model <modelo>` | `scan`, `status`, `resolve` | Modelo do classificador (`haiku`, `sonnet`, `opus`… no Claude) |
| `--classifier-auth <modo>` | `scan`, `status`, `resolve` | `subscription` (padrão) ou `api-key`, que cobra na [chave de API do ambiente](/pt-BR/guia/privacidade#modo-api-key) |
| `--no-classify` | `scan`, `status`, `resolve` | Não chama o classificador; usa só o fechamento mecânico e o cache |
| `--json` | `scan`, `preflight`, `status`, `resolve` | Saída em JSON. A do `status` e a do `resolve` têm `schemaVersion` |
| `--dry-run` | `init`, `status --post`, `reply` | Mostra o que faria, sem gravar nem publicar |

O GitHub é acessado com `GH_TOKEN`, `GITHUB_TOKEN` ou o login do `gh`. A configuração opcional fica no [`.apontiq.json`](/pt-BR/guia/configuracao).

## Idioma {#idioma}

A CLI escolhe o idioma pelo ambiente, ao iniciar: `APONTIQ_LANG` primeiro, depois `LC_ALL`, `LC_MESSAGES` e `LANG`. A primeira variável definida e não vazia decide. Um valor `pt*` (`pt_BR.UTF-8`, `pt-BR`) dá pt-BR; qualquer outro, ou nenhum, dá inglês. Com o sistema em pt-BR, nada muda.

```bash
apontiq --help                        # pt-BR com locale pt*, senão inglês
APONTIQ_LANG=pt-BR apontiq --help     # pt-BR, qualquer que seja o locale
APONTIQ_LANG=en apontiq scan --help   # inglês, mesmo num sistema em pt_BR
```

```
$ APONTIQ_LANG=pt-BR apontiq scan --bogus
apontiq: Opção desconhecida: --bogus. Veja apontiq scan --help.
$ APONTIQ_LANG=en apontiq scan --bogus
apontiq: Unknown option: --bogus. See apontiq scan --help.
$ apontiq scan --since ontem
apontiq: --since inválido: "ontem". Use 90d, 6w, 6m, 1y ou AAAA-MM-DD.
```

Seguem o idioma:

- o help geral e o `--help` de cada comando;
- os erros de leitura dos argumentos (comando ou opção desconhecidos, opção sem valor ou com valor que ela não recebe e argumento inesperado) e a validação dos valores (como `--max-prs 0` ou `--since ontem`);
- os erros que todos os comandos compartilham (`.apontiq.json` inválido, sem token do GitHub, limite da API, repositório ou PR não encontrado, HEAD destacado);
- o progresso e os erros do classificador;
- as linhas de progresso e o relatório do `scan`;
- o [`init`](/pt-BR/comandos/init#idioma), que escreve no idioma a saída, a skill e o bloco do AGENTS.md;
- os briefs do `preflight` e do `resolve`, com os erros deles e as mensagens e os próximos passos do `--run`;
- o [`reply`](/pt-BR/comandos/reply#idioma-da-resposta): a resposta que ele publica no GitHub, os avisos e os erros dele;
- o [`status`](/pt-BR/comandos/status#idioma): o relatório, as linhas de progresso que ele divide com o `resolve`, os erros e a descrição do commit status do `--post`;
- o log e a descrição do status da [GitHub Action](/pt-BR/github-action#idioma), no idioma da entrada `language`, com inglês por padrão.

Os identificadores são os mesmos nos dois idiomas: os estados e os slugs de tema no `--json`, o commit status `apontiq/fechamento` e as chaves e valores do `.apontiq.json`.

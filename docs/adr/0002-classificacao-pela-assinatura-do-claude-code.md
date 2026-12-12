# Classificação pelo Claude Code do dev, não pela Claude API

Atualizado pelo [ADR-0010](0010-chave-de-api-por-opcao.md): a assinatura continua o padrão, mas o usuário pode pedir, com `classifier.auth: "api-key"`, que o classificador use a chave de API ou a conta de nuvem do ambiente. O agente do `--run` nunca recebe chave.

O classificador chama `claude -p` com o login do próprio dev, então quem paga é a assinatura (Pro ou Max), e não créditos de API. Isso tira o custo de entrada, e o dev já tem o Claude Code instalado.

A chamada roda isolada:
- `--safe-mode` (sem CLAUDE.md, skills, hooks ou MCP do dev);
- `--tools ""`;
- cwd temporário;
- `ANTHROPIC_API_KEY` removida do ambiente, porque a chave tem precedência sobre o login e cobraria como API.

`--bare` não serve, porque ignora o login da assinatura.

## Codex

Com `--classifier codex`, o classificador chama, de um cwd temporário e com o prompt no stdin:

```sh
codex exec --sandbox read-only -c 'approval_policy="never"' \
  --skip-git-repo-check --ephemeral --ignore-user-config --ignore-rules \
  --color never --json --output-schema <arquivo> --output-last-message <arquivo> [--model <modelo>] -
```

- **`--sandbox read-only` fica**, e o `approval_policy="never"` não o afrouxa: ele só tira a pergunta. Desde o Codex 0.174.0, o `exec` segue a política configurada, cujo padrão (`on-request`) pede uma pessoa, abre o stderr com um aviso e recusa cada pedido na hora. Até a 0.173.x, o próprio `exec` forçava o `never`. Com ele, o pedido de rodar um comando fora do sandbox é recusado sem chegar a ninguém, como no `--run` (ADR-0015). Um requisito gerenciado do Codex que proíba o `never` faz o Codex usar a política permitida, com o mesmo sandbox (#223).
- **O diagnóstico de uma chamada que falha vem só do que o próprio Codex registra como erro:** as mensagens dos eventos `error` e `turn.failed` do `--json`, no stdout, ou o stderr, quando o Codex para antes do primeiro evento (sem login, argumento ou configuração inválidos). Antes do primeiro evento o modelo ainda não rodou, e com o `--json` o Codex não repete o prompt. O resto da saída é a transcrição: o prompt, com os comentários, as regras e as instruções, e as respostas do modelo, que um comentário pode conduzir. Sem o `--json`, o `exec` repete o prompt inteiro no stderr e escreve ali as respostas do modelo, sem um campo que separe o erro delas. Por isso nem a mensagem do lote nem a detecção de falha de login (`authFailure`) leem a transcrição. Sem diagnóstico, a mensagem diz que o Codex não deu mensagem de erro (#223). O formato dos eventos de erro e o `--output-last-message` são os mesmos da 0.122.0, a primeira versão que aceita todos esses argumentos, à 0.179.0-alpha.1.

## Considered Options

- **Claude API com Message Batches:** é mais barata por thread, mas exige chave e cobrança. Fica para o GitHub App, atrás da mesma interface `Classifier`.
- **Codex (`codex exec`):** é uma alternativa pela assinatura do ChatGPT, como segundo adaptador da interface.
- **Diagnóstico do Codex pela saída de texto do `exec`** (sem `--json`), recortando o stderr depois do eco do prompt ou ficando só com as linhas `ERROR:`: descartado no #223. As respostas do modelo também vão para o stderr depois do eco, então um comentário pode levar o modelo a escrever uma linha `ERROR:` que cite `codex login`, e o eco só é achado quando bate caractere por caractere com o prompt.

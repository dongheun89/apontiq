# Classificação pelo Claude Code do dev, não pela Claude API

Atualizado pelo [ADR-0010](0010-chave-de-api-por-opcao.md): a assinatura continua o padrão, mas o usuário pode pedir, com `classifier.auth: "api-key"`, que o classificador use a chave de API ou a conta de nuvem do ambiente. O agente do `--run` nunca recebe chave.

O classificador chama `claude -p` com o login do próprio dev, então quem paga é a assinatura (Pro ou Max), e não créditos de API. Isso tira o custo de entrada, e o dev já tem o Claude Code instalado.

A chamada roda isolada:
- `--safe-mode` (sem CLAUDE.md, skills, hooks ou MCP do dev);
- `--tools ""`;
- cwd temporário;
- `ANTHROPIC_API_KEY` removida do ambiente, porque a chave tem precedência sobre o login e cobraria como API.

`--bare` não serve, porque ignora o login da assinatura.

## Considered Options

- **Claude API com Message Batches:** é mais barata por thread, mas exige chave e cobrança. Fica para o GitHub App, atrás da mesma interface `Classifier`.
- **Codex (`codex exec`):** é uma alternativa pela assinatura do ChatGPT, como segundo adaptador da interface.

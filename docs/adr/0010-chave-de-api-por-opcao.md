# Chave de API no classificador, só por opção explícita

Atualiza o [ADR-0002](0002-classificacao-pela-assinatura-do-claude-code.md). A classificação pela assinatura continua o padrão, mas depende de coisas fora do controle do Apontiq: a documentação do Claude Code diz que o `--bare` vai virar o padrão do `-p`, e o modo bare nunca lê o login OAuth; a mesma documentação recomenda chave de API a quem constrói produto e, na GitHub Action, a quem guarda o segredo de um time, porque o token OAuth fica preso à assinatura de quem rodou o `claude setup-token`. No Codex, o login do ChatGPT em CI é só para automação privada de confiança, nunca para repositório público.

Por isso o usuário pode pedir que o classificador use uma credencial de API:
- `classifier.auth: "api-key"` no `.apontiq.json`, ou `--classifier-auth api-key` no `scan`, no `status` e no `resolve`. O padrão é `"subscription"`, e a flag vence o arquivo nos dois sentidos;
- nesse modo, o ambiente do classificador mantém as credenciais do próprio provedor. No Claude, o que a [precedência de autenticação](https://code.claude.com/docs/en/authentication#authentication-precedence) põe acima do login (`CLAUDE_CODE_USE_BEDROCK`, `CLAUDE_CODE_USE_VERTEX`, `CLAUDE_CODE_USE_FOUNDRY`, `ANTHROPIC_AUTH_TOKEN` e `ANTHROPIC_API_KEY`) e as credenciais, a região e o projeto que as páginas do Bedrock, do Vertex e do Foundry documentam. No Codex, `CODEX_API_KEY` e `OPENAI_API_KEY`; como o `codex exec` só lê a `CODEX_API_KEY`, a `OPENAI_API_KEY` sozinha vai para ele com esse nome. A lista fica em `API_CREDENTIALS` (`src/child-env.ts`);
- sem credencial utilizável no ambiente, o comando para antes de qualquer chamada, com a variável que falta e o caminho de volta para a assinatura;
- as flags do classificador não mudam entre os modos: `--safe-mode`, `--tools ""` e cwd temporário no Claude, as do ADR-0002 no Codex. O `--bare` continua fora, porque ignora o login da assinatura, que segue sendo o padrão.

Fora do modo `api-key`, todas essas variáveis saem do ambiente de todo filho de modelo, e não só a `ANTHROPIC_API_KEY`: um `CLAUDE_CODE_USE_BEDROCK` herdado do shell cobrava a conta da AWS sem que o usuário pedisse. O agente do `--run` (`preflight` e `resolve`) nunca recebe nenhuma delas, em nenhum modo: ele roda sem supervisão sobre texto não confiável ([ADR-0006](0006-run-so-edita.md)), e a opção vale só para o classificador. Os tokens do GitHub continuam fora de tudo.

A Action aceita o input `anthropic-api-key` ao lado do `claude-code-oauth-token`. Com a chave, roda `status --classifier-auth api-key`; só com o token, `--classifier-auth subscription`, seja o que for que o `.apontiq.json` da base diga, porque só o workflow sabe qual segredo passou. Com os dois, vale a chave, como no próprio Claude Code.

## Considered Options

- **Chave de API como padrão:** tira a dependência da assinatura, mas cobra de quem só quer experimentar e muda o que o ADR-0002 promete. Fica fora (spec #129).
- **Chamar a Claude API direto, sem o `claude`:** exigiria o SDK, uma dependência de runtime (ADR-0003).
- **Manter só a `ANTHROPIC_API_KEY` no modo `api-key`:** deixaria de fora quem usa Bedrock, Vertex ou Foundry, que é como muitas empresas liberam o Claude.
- **Detectar o modo pela chave presente no ambiente:** cobraria como API quem só tem a chave exportada para outra ferramenta. A opção explícita deixa a cobrança visível.

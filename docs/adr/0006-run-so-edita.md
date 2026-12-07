# `--run` só edita: nada que saia da máquina

O `--run claude|codex` do `preflight` e do `resolve` entrega o brief a um agente que roda sem supervisão. O brief carrega o texto dos comentários de review, e esse texto não é confiável: qualquer um que comente no PR o escreve, e bots embutem prompts de agente nos próprios comentários. Um agente desacompanhado com push ou acesso ao GitHub é o alvo ideal de prompt injection.

Por isso o `--run` executa só a fase de edição:
- `claude -p --permission-mode acceptEdits`, sem `--dangerously-skip-permissions` nem ferramentas extras além do que as configurações do próprio dev já permitem;
- `codex exec --sandbox workspace-write -`, sandbox em que a rede fica desligada;
- cwd na raiz do repositório e o brief no stdin;
- `ANTHROPIC_API_KEY`, `OPENAI_API_KEY` e `CODEX_API_KEY` removidas do ambiente, como nos classificadores ([ADR-0002](0002-classificacao-pela-assinatura-do-claude-code.md)). O login da assinatura fica.

O brief ganha uma seção final que proíbe commit, push, `apontiq reply` e resolver threads, e pede uma lista com a decisão de cada id. Depois que o agente sai, o Apontiq imprime os próximos passos do dev: revisar o `git diff`, fazer commit e push, e os `apontiq reply` de cada id.

Editar a árvore de trabalho é revisável e reversível; push e respostas no PR não são.

## Considered Options

- **Fluxo completo sem supervisão (editar, commitar, enviar e responder):** é o que o brief manual pede, mas daria a um texto de terceiros um caminho até o repositório remoto e o PR.
- **Permitir só `git commit`:** ainda é local, mas mistura a decisão do agente com o histórico antes de o dev revisar, e não poupa nenhum passo importante.
